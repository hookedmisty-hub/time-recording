import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {createLucideIcon,Maximize,Minimize,X} from 'lucide-react'
import {readPomodoroHistory,summarizePomodoroHistory,POMODORO_CONFIRM_MS,POMODORO_GOAL_LIMIT,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining,pomodoroRoundCount,pomodoroStreakExpiresAt} from './pomodoro.js'
import {duePomodoroCue,POMODORO_SOUND_GRACE_MS} from './pomodoroAudio.js'
import {createPomodoroStore,POMODORO_HISTORY_EVENT} from './pomodoroStore.js'
import {isUncategorized} from './categories.js'

const Tomato=createLucideIcon('Tomato',[
 ['path',{d:'M8 7C5 6.8 2.5 9.4 2.5 13c0 4.4 4 7.5 9.5 7.5s9.5-3.1 9.5-7.5c0-3.6-2.5-6.2-5.5-6',key:'outline'}],
 ['path',{d:'m8 7 4 1 4-1m-7 3.5L12 8l3 2.5M12 8c0-2 .9-3.6 2.5-4.5',key:'stem'}],
])

const pomodoroStore=createPomodoroStore()
let cachedHistory

function getHistory(){
 if(pomodoroStore.historyFailed())return null
 if(cachedHistory===undefined){
  try{
   const archive=readPomodoroHistory(localStorage)
   cachedHistory={...summarizePomodoroHistory(archive),archive}
  }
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

export function usePomodoroHistory(){
 return useSyncExternalStore(subscribeHistory,getHistory)
}

export function PomodoroMetric({date,today,history}){
 const count=history?.byDate[date]??0
 return <div className="metric pomodoro-metric">
  <span><Tomato size={17} aria-hidden="true"/>{date===today?'今日番茄':'当日番茄'}</span>
  <strong aria-live="polite">{!history?'—':<><span className="pomodoro-metric-count">{count}</span> 个</>}</strong>
  <small>{history?<>总共累计 <b className="pomodoro-metric-count">{history.total}</b> 个</>:'累计暂不可用'}</small>
 </div>
}

export default function PomodoroTimer({available,categories,recordFocus}){
 const {timer,run,revision}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const [now,setNow]=useState(()=>Date.now())
 const [audioContext,setAudioContext]=useState(null)
 const [goalDraft,setGoalDraft]=useState(null)
 const [recordError,setRecordError]=useState(null)
 const [focusMode,setFocusMode]=useState(false)
 const wantsFullscreen=useRef(false)
 const focusModeEntry=useRef(null)
 const focusModeExit=useRef(null)
 const dialog=useRef(null)
 const abandonDialog=useRef(null)
 const abandonRun=useRef(null)
 const audio=useRef(null)
 const running=timer.deadline!==null
 const pending=timer.pendingFocus
 const activeFocus=running&&timer.phase==='focus'
 const showFocusMode=focusMode&&activeFocus
 const confirmDeadline=pending?pending.finishedAt+POMODORO_CONFIRM_MS:null
 const nextDeadline=timer.deadline??confirmDeadline
 const pendingId=pending?.id
 const runId=run?.id
 const totalMs=POMODORO_PHASES[timer.phase].minutes*60_000
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)
 const confirmClock=pending?countdownLabel(Math.max(0,confirmDeadline-now)):null
 const streakExpiry=pomodoroStreakExpiresAt(timer)

 const exitFocusMode=useCallback(()=>{
  wantsFullscreen.current=false
  setFocusMode(false)
  if(document.fullscreenElement===dialog.current)void document.exitFullscreen().catch(()=>{})
 },[])

 const enterFocusMode=()=>{
  const panel=dialog.current
  wantsFullscreen.current=true
  setFocusMode(true)
  // The viewport-sized dialog also works when native fullscreen is unavailable.
  void panel.requestFullscreen?.().then(()=>{
   if(!wantsFullscreen.current&&document.fullscreenElement===panel)return document.exitFullscreen()
  }).catch(()=>{})
 }

 useEffect(()=>{
  let wasFullscreen=false
  const onFullscreenChange=()=>{
   const ownsFullscreen=document.fullscreenElement===dialog.current
   if(wasFullscreen&&!ownsFullscreen)exitFocusMode()
   wasFullscreen=ownsFullscreen
  }
  document.addEventListener('fullscreenchange',onFullscreenChange)
  return ()=>document.removeEventListener('fullscreenchange',onFullscreenChange)
 },[exitFocusMode])

 useEffect(()=>{
  if(focusMode&&!activeFocus)exitFocusMode()
 },[activeFocus,focusMode,exitFocusMode])

 useEffect(()=>{
  if(showFocusMode)focusModeExit.current?.focus()
  else if(wantsFullscreen.current===false&&dialog.current?.open)focusModeEntry.current?.focus()
 },[showFocusMode])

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
  if(streakExpiry===null)return
  const refresh=()=>setNow(Date.now())
  refresh()
  const timeout=window.setTimeout(refresh,Math.max(0,streakExpiry-Date.now()))
  document.addEventListener('visibilitychange',refresh)
  return ()=>{
   window.clearTimeout(timeout)
   document.removeEventListener('visibilitychange',refresh)
  }
 },[streakExpiry])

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
   if((nextDeadline!==null&&time>=nextDeadline)||(audioContext?.state==='running'&&duePomodoroCue(run,time,confirmDeadline))){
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
 },[nextDeadline,confirmDeadline,run,audioContext])

 useEffect(()=>{
  if(pendingId&&!dialog.current.open)dialog.current.showModal()
  if(abandonDialog.current.open&&((!pendingId&&!running)||abandonRun.current!==runId))abandonDialog.current.close()
 },[pendingId,running,runId])

 const tabStatus=running?`${clock} · ${POMODORO_PHASES[timer.phase].label}`:pending?`${confirmClock} · 待确认`:null
 useEffect(()=>{
  if(!tabStatus)return
  const previous=document.title
  document.title=`${tabStatus} · ${previous}`
  return ()=>{document.title=previous}
 },[tabStatus])

 const dispatch=useCallback(action=>{
  setNow(Date.now())
  if(action.type==='confirm')setRecordError(null)
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  void pomodoroStore.transact({action:command,revision,runId:abandonRun.current,audioContext:audio.current,recordFocus})
   .catch(()=>{if(action.type==='confirm')setRecordError(pendingId)})
 },[revision,pendingId,recordFocus])
 const status=timer.lastFinished==='focus'?'专注已确认':timer.lastFinished==='expired'?'确认已超时':timer.lastFinished?'休息结束':null
 const recordMessage=timer.recordResult==='logged'?'已添加专注记录。':timer.recordResult==='partial'?'已记录尚未覆盖的时段。':timer.recordResult==='covered'?'这段时间已有记录，已计入番茄。':''
 const message=timer.lastFinished==='focus'
  ? `${recordMessage}可以开始${POMODORO_PHASES[timer.phase].label}。`
  : timer.lastFinished==='expired'?'确认已超时，本轮专注未计入累计。':timer.lastFinished?'休息结束。可以开始下一轮专注。':null
 const isFocus=timer.phase==='focus'
 const phaseName=isFocus?'专注':'休息'
 const draft=goalDraft?.revision===revision?goalDraft:null
 const goal=draft?.text??timer.goal
 const selectedCategory=draft?.categoryId??timer.categoryId
 const categoryId=categories.some(item=>item.id===selectedCategory&&!isUncategorized(item))?selectedCategory:''
 const goalChanged=goal.trim()!==timer.goal||(!running&&categoryId!==timer.categoryId)

 return <>
  {(available||running||pending||status)&&
   <button type="button" className="secondary pomodoro-trigger" aria-label={pending?'番茄钟，待确认':'番茄钟'} aria-haspopup="dialog"
    onClick={()=>{enableAudio();dialog.current.showModal()}}>
    <span aria-hidden="true">🍅</span>
    {running&&<span className="pomodoro-trigger-time" aria-hidden="true">{clock}</span>}
    {pending&&<span className="pomodoro-trigger-time" aria-hidden="true">待确认 · {confirmClock}</span>}
    {status&&<span className="pomodoro-trigger-time">{status}</span>}
   </button>}
  <dialog ref={dialog} className={`modal pomodoro-dialog${showFocusMode?' pomodoro-focus-mode':''}`}
   aria-labelledby={showFocusMode?undefined:'pomodoro-title'} aria-label={showFocusMode?'专注模式':undefined}
   onClose={exitFocusMode} onCancel={event=>{if(showFocusMode){event.preventDefault();exitFocusMode()}}}>
   {showFocusMode?<div className="pomodoro-focus-display">
    <button ref={focusModeExit} type="button" className="icon-btn pomodoro-focus-exit" aria-label="退出专注模式"
     title="退出专注模式" onClick={exitFocusMode}><Minimize size={18} aria-hidden="true"/></button>
    {goal.trim()&&<p className="pomodoro-focus-display-goal">{goal.trim()}</p>}
    <output className="pomodoro-focus-clock" role="timer" aria-live="off" aria-label="剩余时间">{clock}</output>
   </div>:<>
   <div className="modal-header">
    <h2 id="pomodoro-title">番茄钟</h2>
    <button type="button" className="close" aria-label="关闭番茄钟" onClick={()=>dialog.current.close()}>
     <X size={18} aria-hidden="true"/>
    </button>
   </div>
   {pending
    ? <p className="pomodoro-confirm-note" role="status">专注时间到了。请在倒计时结束前确认，保存专注记录。</p>
    : <div className="pomodoro-phases" role="group" aria-label="计时阶段">
     {Object.entries(POMODORO_PHASES).map(([phase,{label}])=>
      <button key={phase} type="button" className="secondary" aria-pressed={timer.phase===phase}
       disabled={running||(phase==='shortBreak'&&timer.earnedLongBreak)}
       onClick={()=>dispatch({type:'selectPhase',phase})}>{label}</button>)}
    </div>}
   {isFocus&&!pending&&<form className="pomodoro-goal" onSubmit={event=>{
    event.preventDefault()
    if(goalChanged)dispatch({type:'setGoal',goal,categoryId:running?undefined:categoryId})
   }}>
    <label htmlFor="pomodoro-focus-goal">本轮专注目标</label>
    <div className="pomodoro-goal-controls">
     <input id="pomodoro-focus-goal" value={goal} maxLength={POMODORO_GOAL_LIMIT}
      placeholder="例如：写完报告提纲" onChange={event=>setGoalDraft({...draft,revision,text:event.target.value})}/>
     <button className="secondary" type="submit" disabled={!goalChanged}>保存</button>
    </div>
    {!running&&<label htmlFor="pomodoro-focus-category">记录分类
     <select id="pomodoro-focus-category" value={categoryId}
      onChange={event=>setGoalDraft({...draft,revision,categoryId:event.target.value})}>
      <option value="">未分类</option>
      {categories.filter(item=>!isUncategorized(item)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
     </select>
    </label>}
   </form>}
   {pending&&timer.goal&&<div className="pomodoro-goal pomodoro-goal-readonly">
    <span>本轮专注目标</span><p>{timer.goal}</p>
   </div>}
   <output className="pomodoro-countdown" role="timer" aria-live="off"
    aria-label={pending?'确认剩余时间':'剩余时间'}>{pending?confirmClock:clock}</output>
   {!pending&&<progress className="pomodoro-progress" aria-label="当前阶段进度" max={totalMs} value={totalMs-remaining}/>}
   <p className="pomodoro-summary">
    <strong aria-live="polite">本轮专注累计 {pomodoroRoundCount(timer,now)} 个番茄</strong>
   </p>
   <div className="actions">
    {(running||pending)&&<button type="button" className="secondary" onClick={()=>{abandonRun.current=runId;abandonDialog.current.showModal()}}>放弃</button>}
    {activeFocus&&<button ref={focusModeEntry} type="button" className="secondary pomodoro-focus-entry" onClick={enterFocusMode}>
     <Maximize size={15} aria-hidden="true"/>进入专注模式
    </button>}
    {pending&&<button type="button" className="primary" onClick={()=>dispatch({type:'confirm'})}>确认完成</button>}
    {!running&&!pending&&<button type="button" className="primary"
     onClick={()=>{enableAudio();dispatch({type:'start',goal:isFocus?goal:undefined,categoryId:isFocus?categoryId:undefined})}}>{isFocus?'开始':'开始休息'}</button>}
   </div>
   {pendingId&&recordError===pendingId&&<p className="form-error" role="alert">专注记录保存失败，请重试。</p>}
   <div role="status">{message&&<p className="pomodoro-completion">{message}</p>}</div>
   </>}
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
