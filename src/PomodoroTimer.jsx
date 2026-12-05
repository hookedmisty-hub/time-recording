import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {createLucideIcon,X} from 'lucide-react'
import {summarizePomodoros,POMODORO_CONFIRM_MS,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining} from './pomodoro.js'
import {duePomodoroCue,POMODORO_SOUND_GRACE_MS} from './pomodoroAudio.js'
import {createPomodoroStore,POMODORO_HISTORY_EVENT} from './pomodoroStore.js'

const Tomato=createLucideIcon('Tomato',[
 ['path',{d:'M8 7C5 6.8 2.5 9.4 2.5 13c0 4.4 4 7.5 9.5 7.5s9.5-3.1 9.5-7.5c0-3.6-2.5-6.2-5.5-6',key:'outline'}],
 ['path',{d:'m8 7 4 1 4-1m-7 3.5L12 8l3 2.5M12 8c0-2 .9-3.6 2.5-4.5',key:'stem'}],
])

const pomodoroStore=createPomodoroStore()
let cachedHistory

function getHistory(){
 if(pomodoroStore.historyFailed())return null
 if(cachedHistory===undefined){
  try{cachedHistory=summarizePomodoros(localStorage)}
  catch{cachedHistory=null}
 }
 return cachedHistory
}

function subscribeHistory(onChange){
 const refresh=event=>{
  if(event.type==='storage'&&event.key!==null&&!event.key.startsWith(POMODORO_HISTORY_PREFIX))return
  cachedHistory=undefined
  onChange()
 }
 window.addEventListener('storage',refresh)
 window.addEventListener(POMODORO_HISTORY_EVENT,refresh)
 cachedHistory=undefined
 return ()=>{
  window.removeEventListener('storage',refresh)
  window.removeEventListener(POMODORO_HISTORY_EVENT,refresh)
 }
}

function countdownLabel(milliseconds){
 const seconds=Math.ceil(milliseconds/1000)
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`
}

export function PomodoroMetric({date,today}){
 const history=useSyncExternalStore(subscribeHistory,getHistory)
 const count=history?.byDate[date]??0
 return <div className="metric pomodoro-metric">
  <span><Tomato size={17} aria-hidden="true"/>{date===today?'今日番茄':'当日番茄'}</span>
  <strong aria-live="polite">{!history?'—':<><span className="pomodoro-metric-count">{count}</span> 个</>}</strong>
  <small>{history?`总共累计 ${history.total} 个`:'累计暂不可用'}</small>
 </div>
}

export default function PomodoroTimer({available}){
 const {timer,run,revision}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const [now,setNow]=useState(()=>Date.now())
 const [audioContext,setAudioContext]=useState(null)
 const dialog=useRef(null)
 const abandonDialog=useRef(null)
 const abandonRun=useRef(null)
 const audio=useRef(null)
 const total=useSyncExternalStore(subscribeHistory,getHistory)?.total??null
 const running=timer.deadline!==null
 const pending=timer.pendingFocus
 const confirmDeadline=pending?pending.finishedAt+POMODORO_CONFIRM_MS:null
 const nextDeadline=timer.deadline??confirmDeadline
 const pendingId=pending?.id
 const runId=run?.id
 const totalMs=POMODORO_PHASES[timer.phase].minutes*60_000
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)
 const confirmClock=pending?countdownLabel(Math.max(0,confirmDeadline-now)):null

 const enableAudio=useCallback(()=>{
  try{
   if(!audio.current){
    audio.current=new AudioContext()
    setAudioContext(audio.current)
   }
   if(audio.current.state!=='running')void audio.current.resume().catch(()=>{})
  }catch{/* The on-screen timer still works without audio. */}
 },[])

 useEffect(()=>()=>{
  if(audio.current)void audio.current.close().catch(()=>{})
  audio.current=null
 },[])

 useEffect(()=>{void pomodoroStore.transact().catch(()=>{})},[])

 useEffect(()=>{
  if(nextDeadline!==null&&!audioContext)window.addEventListener('click',enableAudio,{once:true})
  return ()=>window.removeEventListener('click',enableAudio)
 },[nextDeadline,audioContext,enableAudio])

 useEffect(()=>{
  const canFinishSound=audioContext&&run&&!run.finishPlayed&&Date.now()<run.deadline+POMODORO_SOUND_GRACE_MS
  if(nextDeadline===null&&!canFinishSound)return
  const refresh=()=>{
   const time=Date.now()
   setNow(time)
   if(nextDeadline===null&&time>=run.deadline+POMODORO_SOUND_GRACE_MS)window.clearInterval(ticker)
   if((nextDeadline!==null&&time>=nextDeadline)||(audioContext?.state==='running'&&duePomodoroCue(run,time))){
    void pomodoroStore.transact({audioContext}).catch(()=>{})
   }
  }
  const ticker=window.setInterval(refresh,250)
  document.addEventListener('visibilitychange',refresh)
  audioContext?.addEventListener('statechange',refresh)
  return ()=>{
   window.clearInterval(ticker)
   document.removeEventListener('visibilitychange',refresh)
   audioContext?.removeEventListener('statechange',refresh)
  }
 },[nextDeadline,run,audioContext])

 useEffect(()=>{
  if(pendingId&&!dialog.current.open)dialog.current.showModal()
  if(abandonDialog.current.open&&((!pendingId&&!running)||abandonRun.current!==runId))abandonDialog.current.close()
 },[pendingId,running,runId])

 const dispatch=useCallback(action=>{
  setNow(Date.now())
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  void pomodoroStore.transact({action:command,revision,runId:abandonRun.current,audioContext:audio.current}).catch(()=>{})
 },[revision])
 const status=timer.lastFinished==='focus'?'专注已确认':timer.lastFinished==='expired'?'确认已超时':timer.lastFinished?'休息结束':null
 const message=timer.lastFinished==='focus'
  ? `已计入 1 个番茄。可以开始${POMODORO_PHASES[timer.phase].label}。`
  : timer.lastFinished==='expired'?'确认已超时，本轮专注未计入累计。':timer.lastFinished?'休息结束。可以开始下一轮专注。':null
 const phaseName=timer.phase==='focus'?'专注':'休息'

 return <>
  {(available||running||pending||status)&&
   <button type="button" className="secondary pomodoro-trigger" aria-label={pending?'番茄钟，待确认':'番茄钟'} aria-haspopup="dialog"
    onClick={()=>{enableAudio();dialog.current.showModal()}}>
    <span aria-hidden="true">🍅</span>
    {running&&<span className="pomodoro-trigger-time" aria-hidden="true">{clock}</span>}
    {pending&&<span className="pomodoro-trigger-time" aria-hidden="true">待确认 · {confirmClock}</span>}
    {status&&<span className="pomodoro-trigger-time">{status}</span>}
   </button>}
  <dialog ref={dialog} className="modal pomodoro-dialog" aria-labelledby="pomodoro-title">
   <div className="modal-header">
    <h2 id="pomodoro-title">番茄钟</h2>
    <button type="button" className="close" aria-label="关闭番茄钟" onClick={()=>dialog.current.close()}>
     <X size={18} aria-hidden="true"/>
    </button>
   </div>
   {pending
    ? <p className="pomodoro-confirm-note" role="status">专注时间到了。请在倒计时结束前确认，才能计入累计。</p>
    : <div className="pomodoro-phases" role="group" aria-label="计时阶段">
     {Object.entries(POMODORO_PHASES).map(([phase,{label}])=>
      <button key={phase} type="button" className="secondary" aria-pressed={timer.phase===phase}
       disabled={running||phase==='longBreak'} onClick={()=>dispatch({type:'selectPhase',phase})}>{label}</button>)}
    </div>}
   <output className="pomodoro-countdown" role="timer" aria-live="off"
    aria-label={pending?'确认剩余时间':'剩余时间'}>{pending?confirmClock:clock}</output>
   {!pending&&<progress className="pomodoro-progress" aria-label="当前阶段进度" max={totalMs} value={totalMs-remaining}/>}
   <p className="pomodoro-summary">
    <span>本次 {timer.completed} 轮专注</span>
    <strong aria-live="polite">{total===null?'累计番茄暂不可用':`累计 ${total} 个番茄`}</strong>
   </p>
   <div className="actions">
    {(running||pending)&&<button type="button" className="secondary" onClick={()=>{abandonRun.current=runId;abandonDialog.current.showModal()}}>放弃</button>}
    {pending&&<button type="button" className="primary" onClick={()=>dispatch({type:'confirm'})}>确认完成</button>}
    {!running&&!pending&&<button type="button" className="primary"
     onClick={()=>{enableAudio();dispatch({type:'start'})}}>{timer.phase==='focus'?'开始':'开始休息'}</button>}
   </div>
   <div role="status">{message&&<p className="pomodoro-completion">{message}</p>}</div>
  </dialog>
  <dialog ref={abandonDialog} className="modal pomodoro-dialog" role="alertdialog"
   aria-labelledby="pomodoro-abandon-title" aria-describedby="pomodoro-abandon-description">
   <div className="modal-header"><h2 id="pomodoro-abandon-title">要放弃本轮{phaseName}吗？</h2></div>
   <p id="pomodoro-abandon-description" className="pomodoro-confirm-note">
    {phaseName==='专注'?'放弃后，本轮不会计入番茄累计，连续专注轮数会清零。':'放弃后，本轮休息会结束。'}
   </p>
   <div className="actions">
    <button type="button" className="secondary" onClick={()=>abandonDialog.current.close()}>取消</button>
    <button type="button" className="primary" onClick={()=>{abandonDialog.current.close();dispatch({type:'abandon'})}}>确认放弃</button>
   </div>
  </dialog>
 </>
}
