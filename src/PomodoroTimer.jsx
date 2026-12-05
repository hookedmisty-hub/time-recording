import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {createLucideIcon,X} from 'lucide-react'
import {summarizePomodoros,initialPomodoro,POMODORO_CONFIRM_MS,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining,restorePomodoro,savePomodoroHistory,settlePomodoro,updatePomodoro} from './pomodoro.js'
import {scheduleFocusSounds} from './pomodoroAudio.js'

const Tomato=createLucideIcon('Tomato',[
 ['path',{d:'M8 7C5 6.8 2.5 9.4 2.5 13c0 4.4 4 7.5 9.5 7.5s9.5-3.1 9.5-7.5c0-3.6-2.5-6.2-5.5-6',key:'outline'}],
 ['path',{d:'m8 7 4 1 4-1m-7 3.5L12 8l3 2.5M12 8c0-2 .9-3.6 2.5-4.5',key:'stem'}],
])

const TIMER_KEY='time-recording-pomodoro-v1'
const HISTORY_EVENT='time-recording-pomodoro-history-change'
let cachedHistory,historyWriteFailed=false

function getHistory(){
 if(historyWriteFailed)return null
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
 window.addEventListener(HISTORY_EVENT,refresh)
 cachedHistory=undefined
 return ()=>{
  window.removeEventListener('storage',refresh)
  window.removeEventListener(HISTORY_EVENT,refresh)
 }
}

function loadTimer(){
 try{return restorePomodoro(JSON.parse(sessionStorage.getItem(TIMER_KEY)),Date.now())}
 catch{return initialPomodoro()}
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
 const [timer,setTimer]=useState(loadTimer)
 const [now,setNow]=useState(()=>Date.now())
 const [audioContext,setAudioContext]=useState(null)
 const dialog=useRef(null)
 const abandonDialog=useRef(null)
 const total=useSyncExternalStore(subscribeHistory,getHistory)?.total??null
 const running=timer.deadline!==null
 const pending=timer.pendingFocus
 const confirmDeadline=pending?pending.finishedAt+POMODORO_CONFIRM_MS:null
 const nextDeadline=timer.deadline??confirmDeadline
 const focusDeadline=timer.phase==='focus'?timer.deadline:null
 const totalMs=POMODORO_PHASES[timer.phase].minutes*60_000
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)
 const confirmClock=pending?countdownLabel(Math.max(0,confirmDeadline-now)):null

 function enableAudio(){
  try{
   const context=audioContext??new AudioContext()
   if(!audioContext)setAudioContext(context)
   if(context.state!=='running')void context.resume().catch(()=>{})
  }catch{/* The on-screen timer still works without audio. */}
 }

 useEffect(()=>()=>{if(audioContext)void audioContext.close().catch(()=>{})},[audioContext])

 useEffect(()=>{
  if(focusDeadline===null||!audioContext)return
  let cancelSounds
  const synchronize=()=>{
   cancelSounds?.()
   cancelSounds=audioContext.state==='running'?scheduleFocusSounds(audioContext,focusDeadline,Date.now()):null
  }
  synchronize()
  audioContext.addEventListener('statechange',synchronize)
  return ()=>{
   audioContext.removeEventListener('statechange',synchronize)
   if(Date.now()<focusDeadline||audioContext.state!=='running')cancelSounds?.()
  }
 },[audioContext,focusDeadline])

 useEffect(()=>{
  try{sessionStorage.setItem(TIMER_KEY,JSON.stringify(timer))}
  catch{/* The timer can still run for the current page. */}
  try{
   const changed=savePomodoroHistory(localStorage,timer)
   if(!changed&&!historyWriteFailed)return
   historyWriteFailed=false
  }catch{
   historyWriteFailed=true
  }
  cachedHistory=undefined
  window.dispatchEvent(new Event(HISTORY_EVENT))
 },[timer])

 useEffect(()=>{
  if(nextDeadline===null)return
  const refresh=()=>{
   const time=Date.now()
   setNow(time)
   if(time>=nextDeadline)setTimer(current=>settlePomodoro(current,time))
  }
  const ticker=window.setInterval(refresh,250)
  document.addEventListener('visibilitychange',refresh)
  return()=>{
   window.clearInterval(ticker)
   document.removeEventListener('visibilitychange',refresh)
  }
 },[nextDeadline])

 useEffect(()=>{
  if(pending&&!dialog.current.open)dialog.current.showModal()
  if(!pending&&!running&&abandonDialog.current.open)abandonDialog.current.close()
 },[pending,running])

 const dispatch=useCallback(action=>{
  const time=Date.now()
  setNow(time)
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  setTimer(current=>updatePomodoro(current,command,time))
 },[])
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
    {(running||pending)&&<button type="button" className="secondary" onClick={()=>abandonDialog.current.showModal()}>放弃</button>}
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
