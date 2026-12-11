import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {BookOpen,BriefcaseBusiness,Check,ClipboardList,createLucideIcon,Maximize,Minimize,RotateCcw,X} from 'lucide-react'
import {hasFocusState,readPomodoroHistory,summarizePomodoroHistory,listPomodoroAttempts,POMODORO_CONFIRM_MS,POMODORO_GOAL_LIMIT,POMODORO_STATE_LEVELS,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining,pomodoroRoundCount,pomodoroStreakExpiresAt,toggleFocusState} from './pomodoro.js'
import {duePomodoroCue,POMODORO_SOUND_GRACE_MS,POMODORO_WARNING_BEATS_MS} from './pomodoroAudio.js'
import {createPomodoroStore,POMODORO_HISTORY_EVENT} from './pomodoroStore.js'
import {isUncategorized,workCategory} from './categories.js'

const Tomato=createLucideIcon('Tomato',[
 ['path',{d:'M8 7C5 6.8 2.5 9.4 2.5 13c0 4.4 4 7.5 9.5 7.5s9.5-3.1 9.5-7.5c0-3.6-2.5-6.2-5.5-6',key:'outline'}],
 ['path',{d:'m8 7 4 1 4-1m-7 3.5L12 8l3 2.5M12 8c0-2 .9-3.6 2.5-4.5',key:'stem'}],
])

const PULSE_DURATION_MS=220
const REST_END_DISPLAY_MS=330
const SINGLE_BEAT=[0]
const TAB_GOAL_STEP_MS=850
const tabGoalSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter():null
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

function isBackdropEvent(event){
 if(event.target!==event.currentTarget)return false
 const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect()
 return event.clientX<left||event.clientX>=right||event.clientY<top||event.clientY>=bottom
}

function useBackdropDismiss(){
 const startedOnBackdrop=useRef(false)
 return {
  onPointerDown:event=>{startedOnBackdrop.current=event.button===0&&isBackdropEvent(event)},
  onPointerCancel:()=>{startedOnBackdrop.current=false},
  onClick:event=>{
   const shouldClose=startedOnBackdrop.current&&isBackdropEvent(event)
   startedOnBackdrop.current=false
   if(shouldClose)event.currentTarget.close()
  },
 }
}

export function usePomodoroHistory(){
 return useSyncExternalStore(subscribeHistory,getHistory)
}

const attemptLabels={confirmed:'已确认',pending:'待确认',unconfirmed:'未确认',abandoned:'已放弃'}
const focusStateMetrics=[
 {key:'energy',label:'身心电量',icon:'🔋',descriptions:[
  '极度疲惫，无法处理信息',
  '身体沉重，极度困倦',
  '身体乏力，注意力涣散',
  '略显沉重，思维迟缓',
  '轻微疲惫，注意力一般',
  '身体正常，思维清晰',
  '状态良好，容易专注',
  '精力充足，思维活跃',
  '身体轻快，思维敏捷',
  '活力满满，头脑敏锐',
 ]},
 {key:'mood',label:'愉悦值',icon:'😊',descriptions:[
  '感到明显的不愉快',
  '感到一些不愉快',
  '没有愉悦感',
  '刚能觉察一丝愉悦',
  '有一点愉悦感',
  '有一些愉悦感',
  '愉悦感比较明显',
  '愉悦感很明显',
  '愉悦感强烈',
  '愉悦感非常强烈',
 ]},
]

function FocusState({value,onChange,label:heading}){
 return <section className="pomodoro-state" aria-label={heading}>
  <h3>{heading}</h3>
  {focusStateMetrics.map(({key,label,icon,descriptions})=><div className={`pomodoro-state-row is-${key}`} key={key}>
   <span aria-hidden="true">{icon}</span>
   <div className="pomodoro-state-levels" role="group" aria-label={label}>
    {descriptions.map((description,index)=>{
     const level=index+1
     const selected=value?.[key]===level
     return <button key={level} type="button" aria-label={`${label} ${level} / ${POMODORO_STATE_LEVELS}，${description}`}
      title={`${level} ${description}`} disabled={!onChange}
      aria-pressed={selected} data-filled={level<=(value?.[key]??0)}
      onClick={()=>onChange(key,level)}/>
    })}
   </div>
   <span className="pomodoro-state-value">
    {value?.[key]?<><strong>{value[key]}</strong>{' '}{descriptions[value[key]-1]}</>:label}
   </span>
  </div>)}
 </section>
}

function FocusStateSummary({value,label,compact=false}){
 if(!value?.energy&&!value?.mood){
  return compact?<span role="group" aria-label={`${label}未填写`} title={`${label}未填写`}>—</span>:null
 }
 return <span className="pomodoro-history-rating" role="group" aria-label={label} title={compact?label:undefined}>
  {!compact&&<span>{label}</span>}
  {focusStateMetrics.filter(({key})=>value[key]).map(({key,icon,label:metric})=>
   <span key={key} aria-label={`${metric} ${value[key]}`} role="img"><span aria-hidden="true">{icon}</span>{value[key]}</span>)}
 </span>
}

export function PomodoroMetric({date,today,history}){
 const dialog=useRef(null)
 const backdropDismiss=useBackdropDismiss()
 const [open,setOpen]=useState(false)
 const {timer}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const count=history?.byDate[date]??0
 const attempts=open?listPomodoroAttempts(history?.archive,date,timer.pendingFocus):[]
 const withoutTime=Math.max(0,count-attempts.filter(attempt=>attempt.status==='confirmed').length)

 return <>
  <button type="button" className="metric pomodoro-metric" aria-haspopup="dialog"
   onClick={()=>{dialog.current.showModal();setOpen(true)}}>
   <span><Tomato size={17} aria-hidden="true"/>{date===today?'今日番茄':'当日番茄'}</span>
   <strong aria-live="polite">{!history?'—':<><span className="pomodoro-metric-count">{count}</span> 个</>}</strong>
   <small>{history?<>总共累计 <b className="pomodoro-metric-count">{history.total}</b> 个</>:'累计暂不可用'}</small>
  </button>
  <dialog ref={dialog} {...backdropDismiss} className="modal pomodoro-dialog pomodoro-history-dialog" aria-labelledby="pomodoro-history-title"
   onClose={()=>setOpen(false)}>
   <div className="modal-header">
    <h2 id="pomodoro-history-title">番茄明细</h2>
    <button type="button" className="close" aria-label="关闭番茄明细" onClick={()=>dialog.current.close()}><X size={18} aria-hidden="true"/></button>
   </div>
   <p className="pomodoro-history-date"><time>{date}</time></p>
   {!history?<p className="pomodoro-history-empty">番茄明细暂不可用。</p>:<>
    {attempts.length>0&&<ul className="pomodoro-history-list">
     {attempts.map(attempt=><li key={attempt.id}>
      <div className="pomodoro-history-range">
       <span className="pomodoro-history-time">
        {attempt.start?<time dateTime={`${attempt.start.date}T${attempt.start.time}`}>
         {attempt.start.date!==date?`${attempt.start.date.slice(5)} `:''}{attempt.start.time}
        </time>:<span aria-label="开始时间未保存">—</span>}
        {' – '}<time dateTime={`${date}T${attempt.time}`}>{attempt.time}</time>
       </span>
       {(hasFocusState(attempt.focusStateBefore)||hasFocusState(attempt.focusState))&&<div className="pomodoro-history-state">
        <FocusStateSummary value={attempt.focusStateBefore} label="开始前" compact/>
        <span aria-hidden="true">→</span>
        <FocusStateSummary value={attempt.focusState} label={attempt.status==='abandoned'?'放弃时':'结束时'} compact/>
       </div>}
      </div>
      <span className={`pomodoro-history-status is-${attempt.status}`}>{attempt.status==='confirmed'?<span role="img" aria-label={attemptLabels.confirmed}>🍅</span>:attemptLabels[attempt.status]}</span>
     </li>)}
    </ul>}
    {withoutTime>0&&<p className="pomodoro-history-empty">另有 {withoutTime} 个已确认番茄没有保存具体时间。</p>}
    {attempts.length===0&&withoutTime===0&&<p className="pomodoro-history-empty">这一天暂无番茄明细。</p>}
   </>}
  </dialog>
 </>
}

export default function PomodoroTimer({available,categories,recordFocus}){
 const backdropDismiss=useBackdropDismiss()
 const {timer,run,revision}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const [now,setNow]=useState(()=>Date.now())
 const [audioContext,setAudioContext]=useState(null)
 const [goalDraft,setGoalDraft]=useState(null)
 const [startState,setStartState]=useState(null)
 const [abandonState,setAbandonState]=useState(null)
 const [ratingFollowUp,setRatingFollowUp]=useState(null)
 const [recordError,setRecordError]=useState(null)
 const [focusMode,setFocusMode]=useState(false)
 const wantsFullscreen=useRef(false)
 const focusModeEntry=useRef(null)
 const focusModeExit=useRef(null)
 const focusWarning=useRef(null)
 const dialogWarning=useRef(null)
 const pageWarning=useRef(null)
 const dialog=useRef(null)
 const abandonDialog=useRef(null)
 const abandonRun=useRef(null)
 const audio=useRef(null)
 const running=timer.deadline!==null
 const pending=timer.pendingFocus
 const restRun=run&&(run.phase==='shortBreak'||run.phase==='longBreak')?run:null
 const restEnding=!running&&restRun&&timer.lastFinished===restRun.phase
 const showFocusMode=focusMode&&(running||restEnding)
 const fullscreenFocus=showFocusMode&&running&&timer.phase==='focus'
 const confirmWarningAt=pending&&run?.id===pending.id?run.lastConfirmWarningAt:undefined
 const warningPlayedAt=fullscreenFocus?run?.warningPlayedAt:
  confirmWarningAt??(restRun?.finishPlayedAt??restRun?.lastCountdownAt)
 const confirmDeadline=pending?pending.finishedAt+POMODORO_CONFIRM_MS:null
 const nextDeadline=timer.deadline??confirmDeadline
 const pendingId=pending?.id
 const runId=run?.id
 const totalMs=POMODORO_PHASES[timer.phase].minutes*60_000
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)
 const steadyWarning=Number.isFinite(confirmWarningAt)||
  (running&&restRun&&remaining<=4000)||
  (fullscreenFocus&&Number.isFinite(run?.warningPlayedAt))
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
  if(focusMode&&!showFocusMode)exitFocusMode()
 },[showFocusMode,focusMode,exitFocusMode])

 useEffect(()=>{
  if(showFocusMode)focusModeExit.current?.focus()
  else if(wantsFullscreen.current===false&&dialog.current?.open)focusModeEntry.current?.focus()
 },[showFocusMode])

 const restEndAt=restEnding?(restRun.finishPlayedAt??restRun.deadline):null
 useEffect(()=>{
  if(!showFocusMode||restEndAt===null)return
  const timeout=window.setTimeout(exitFocusMode,Math.max(0,restEndAt+REST_END_DISPLAY_MS-Date.now()))
  return ()=>window.clearTimeout(timeout)
 },[showFocusMode,restEndAt,exitFocusMode])

 useEffect(()=>{
  if(!Number.isFinite(warningPlayedAt)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const overlays=showFocusMode?[focusWarning.current]:[dialogWarning.current,pageWarning.current]
  const beats=fullscreenFocus?POMODORO_WARNING_BEATS_MS:SINGLE_BEAT
  const elapsed=Math.max(0,Date.now()-warningPlayedAt)
  const flashes=overlays.flatMap(overlay=>!overlay?.animate?[]:
   beats.filter(delay=>elapsed<delay+PULSE_DURATION_MS).map(delay=>{
    const flash=overlay.animate([{opacity:showFocusMode ? .62 : .34},{opacity:0}],
     {delay,duration:PULSE_DURATION_MS,easing:'ease-out'})
    flash.currentTime=elapsed
    return flash
   }))
  return ()=>flashes.forEach(flash=>flash.cancel())
 },[showFocusMode,fullscreenFocus,warningPlayedAt])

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

 const tabGoal=useMemo(()=>tabGoalSegmenter?
  Array.from(tabGoalSegmenter.segment(timer.goal),item=>item.segment):Array.from(timer.goal),[timer.goal])
 let tabPhase=POMODORO_PHASES[timer.phase].label
 if(running&&timer.phase==='focus'&&tabGoal.length){
  const loop=[...tabGoal,' ']
  const elapsed=Math.max(0,now-(timer.deadline-timer.remainingMs))
  const offset=Math.floor(elapsed/TAB_GOAL_STEP_MS)%loop.length
  tabPhase=[...loop.slice(offset),...loop.slice(0,offset)].join('').trimEnd()
 }
 const tabStatus=running?`${clock} · ${tabPhase}`:pending?`${confirmClock} · 待确认`:null
 useEffect(()=>{
  if(!tabStatus)return
  const previous=document.title
  document.title=tabStatus
  return ()=>{document.title=previous}
 },[tabStatus])

 const dispatch=useCallback(action=>{
  setNow(Date.now())
  if(action.type==='confirm')setRecordError(null)
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  void pomodoroStore.transact({action:command,revision,runId:action.type==='setFocusState'?runId:abandonRun.current,audioContext:audio.current,recordFocus})
   .catch(()=>{if(action.type==='confirm')setRecordError(pendingId)})
 },[revision,pendingId,runId,recordFocus])
 const status=timer.lastFinished==='focus'?'专注已确认':timer.lastFinished==='expired'?'确认已超时':timer.lastFinished?'休息结束':null
 const lastAttempt=timer.lastFocusAttempt
 const editingEndState=!running&&timer.lastFinished==='focus'&&ratingFollowUp?.id===lastAttempt?.id&&
  lastAttempt?.status==='confirmed'&&(!lastAttempt.focusState?.energy||!lastAttempt.focusState?.mood||ratingFollowUp.draft)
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
 const chooseCategory=id=>setGoalDraft({...draft,revision,categoryId:id})
 const categoryPresets=[
  [workCategory(categories,'core'),BriefcaseBusiness],
  [workCategory(categories,'research'),ClipboardList],
  [categories.find(item=>item.id==='学习成长')??categories.find(item=>item.name==='学习成长'),BookOpen],
 ]

 const confirmFocus=()=>{
  setRatingFollowUp({id:pendingId})
  dispatch({type:'confirm',focusId:pendingId})
 }

 const saveEndState=async()=>{
  const {id,draft}=ratingFollowUp
  setRatingFollowUp({...ratingFollowUp,saving:true,error:false})
  try{
   await pomodoroStore.transact({action:{type:'saveConfirmedFocusState',focusId:id,focusState:draft}})
   if(pomodoroStore.historyFailed())throw new Error('番茄评分保存失败')
   setRatingFollowUp(null)
  }catch{
   setRatingFollowUp({id,draft,error:true})
  }
 }

 return <>
  <div ref={pageWarning} className={`pomodoro-screen-warning pomodoro-page-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>
  {(available||running||pending||status)&&
   <button type="button" className="secondary pomodoro-trigger" aria-label={pending?'番茄钟，待确认':'番茄钟'} aria-haspopup="dialog"
    onClick={()=>{enableAudio();dialog.current.showModal()}}>
    <span aria-hidden="true">🍅</span>
    {running&&<span className="pomodoro-trigger-time" aria-hidden="true">{clock}</span>}
    {pending&&<span className="pomodoro-trigger-time" aria-hidden="true">待确认 · {confirmClock}</span>}
    {status&&<span className="pomodoro-trigger-time">{status}</span>}
   </button>}
  <dialog ref={dialog} {...backdropDismiss} className={`modal pomodoro-dialog${showFocusMode?' pomodoro-focus-mode':''}`}
   aria-labelledby={showFocusMode?undefined:'pomodoro-title'} aria-label={showFocusMode?'专注模式':undefined}
   onClose={exitFocusMode} onCancel={event=>{if(showFocusMode){event.preventDefault();exitFocusMode()}}}>
   {showFocusMode?<div className="pomodoro-focus-display">
    <div ref={focusWarning} className={`pomodoro-focus-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>
    <button ref={focusModeExit} type="button" className="icon-btn pomodoro-focus-exit" aria-label="退出专注模式"
     title="退出专注模式" onClick={exitFocusMode}><Minimize size={18} aria-hidden="true"/></button>
    {fullscreenFocus?(goal.trim()&&<p className="pomodoro-focus-display-goal">{goal.trim()}</p>):
     <p className="pomodoro-focus-display-goal">{POMODORO_PHASES[restRun?.phase??timer.phase].label}</p>}
    <output className="pomodoro-focus-clock" role="timer" aria-live="off" aria-label="剩余时间">{restEnding?'00:00':clock}</output>
   </div>:<>
   <div ref={dialogWarning} className={`pomodoro-screen-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>
   <div className="modal-header">
    <h2 id="pomodoro-title">番茄钟</h2>
    <button type="button" className="close" aria-label="关闭番茄钟" onClick={()=>dialog.current.close()}>
     <X size={18} aria-hidden="true"/>
    </button>
   </div>
   {editingEndState?<div>
    <p className="pomodoro-confirm-note" role="status">番茄已确认。可以补填结束时的状态。</p>
    <FocusState label="结束时状态" value={ratingFollowUp.draft??lastAttempt.focusState}
     onChange={ratingFollowUp.saving?undefined:(metric,level)=>setRatingFollowUp({
      id:ratingFollowUp.id,draft:toggleFocusState(ratingFollowUp.draft??lastAttempt.focusState,metric,level),
     })}/>
    <div className="actions">
     <button type="button" className="secondary" disabled={ratingFollowUp.saving} onClick={()=>setRatingFollowUp(null)}>跳过</button>
     <button type="button" className="primary" disabled={!ratingFollowUp.draft||ratingFollowUp.saving} onClick={saveEndState}>保存评分</button>
    </div>
    {ratingFollowUp.error&&<p className="form-error" role="alert">评分保存失败，请重试。</p>}
   </div>:<>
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
     <span className="pomodoro-goal-action" title="沿用上一轮">
      <button type="button" className="secondary" aria-label="沿用上一轮" disabled={!timer.previousGoal} onClick={()=>{
       setGoalDraft({...draft,revision,text:timer.previousGoal})
       dispatch({type:'setGoal',goal:timer.previousGoal,categoryId:running?undefined:categoryId})
      }}><RotateCcw size={16} aria-hidden="true"/></button>
     </span>
     <span className="pomodoro-goal-action" title="保存">
      <button type="submit" className="secondary" aria-label="保存" disabled={!goalChanged}>
       <Check size={17} aria-hidden="true"/>
      </button>
     </span>
    </div>
    {!running&&<>
     <label htmlFor="pomodoro-focus-category">记录分类</label>
     <div className="pomodoro-category-controls">
      <select id="pomodoro-focus-category" value={categoryId} onChange={event=>chooseCategory(event.target.value)}>
       <option value="">未分类</option>
       {categories.filter(item=>!isUncategorized(item)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <div className="record-presets pomodoro-category-presets" role="group" aria-label="快捷选择分类">
       {categoryPresets.map(([category,Icon])=>category&&<button key={category.id} type="button" className="secondary"
        aria-label={category.name} title={category.name} aria-pressed={categoryId===category.id}
        onClick={()=>chooseCategory(category.id)}><Icon size={17} aria-hidden="true"/></button>)}
      </div>
     </div>
    </>}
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
   {isFocus&&<>
    <FocusState label={pending?'结束时状态':'当前状态'}
     value={pending?timer.focusState:running?timer.focusStateBefore:startState?.runId===runId?startState?.value:undefined}
     onChange={pending?(metric,level)=>dispatch({type:'setFocusState',metric,level}):running?undefined:
      (metric,level)=>setStartState(previous=>({runId,value:toggleFocusState(previous?.runId===runId?previous?.value:undefined,metric,level)}))}/>
    {pending&&<div className="pomodoro-history-state">
     <FocusStateSummary value={timer.focusStateBefore} label="开始前"/>
    </div>}
   </>}
   <div className="actions">
    {(running||pending)&&<button type="button" className="secondary" onClick={()=>{
     abandonRun.current=runId
     setAbandonState(pending?timer.focusState??{}:{})
     abandonDialog.current.showModal()
    }}>放弃</button>}
    {running&&<button ref={focusModeEntry} type="button" className="secondary pomodoro-focus-entry" onClick={enterFocusMode}>
     <Maximize size={15} aria-hidden="true"/>进入专注模式
    </button>}
    {pending&&<button type="button" className="primary" onClick={confirmFocus}>确认完成</button>}
    {!running&&!pending&&<button type="button" className="primary"
     onClick={()=>{
      enableAudio()
      dispatch({type:'start',goal:isFocus?goal:undefined,categoryId:isFocus?categoryId:undefined,
       focusStateBefore:startState?.runId===runId?startState?.value:undefined})
      setStartState(null)
     }}>{isFocus?'开始':'开始休息'}</button>}
   </div>
   {pendingId&&recordError===pendingId&&<p className="form-error" role="alert">专注记录保存失败，请重试。</p>}
   <div role="status">{message&&<p className="pomodoro-completion">{message}</p>}</div>
   </>}
   </>}
  </dialog>
  <dialog ref={abandonDialog} className="modal pomodoro-dialog" role="alertdialog"
   aria-labelledby="pomodoro-abandon-title" aria-describedby="pomodoro-abandon-description">
   <div className="modal-header"><h2 id="pomodoro-abandon-title">要放弃本轮{phaseName}吗？</h2></div>
   <p id="pomodoro-abandon-description" className="pomodoro-confirm-note">
    {phaseName==='专注'?'放弃后，本轮不会计入番茄累计，连续专注轮数会清零。':'放弃后，本轮休息会结束。'}
   </p>
   {isFocus&&<FocusState label="放弃时状态" value={abandonState}
    onChange={(metric,level)=>setAbandonState(previous=>toggleFocusState(previous,metric,level))}/>}
   <div className="actions">
    <button type="button" className="secondary" onClick={()=>abandonDialog.current.close()}>取消</button>
    <button type="button" className="primary" onClick={()=>{
     abandonDialog.current.close()
     dispatch({type:'abandon',focusState:abandonState})
    }}>确认放弃</button>
   </div>
  </dialog>
 </>
}
