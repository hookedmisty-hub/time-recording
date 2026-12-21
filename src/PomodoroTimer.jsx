import {estimatePomodoroBudget,selectedBudgetHours} from './pomodoroBudget.js'
import {emptyBudget} from './activityPlanning.js'
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {createPortal} from 'react-dom'
import ScheduledPomodoro from './ScheduledPomodoro.jsx'
import {scheduledViewSaved,saveScheduledView,saveScheduledLocation,scheduledSessionStatus} from './scheduledPomodoro.js'
import CurrentFocusIntent from './CurrentFocusIntent.jsx'
import TodoGoalPicker from './TodoGoalPicker.jsx'
import {focusStateMetrics,FocusRatingLevels,FocusHeaderRatings} from './FocusRatings.jsx'
import {BookOpen,BriefcaseBusiness,Check,ChevronDown,ClipboardList,createLucideIcon,Maximize,Minimize,PanelLeftOpen,RotateCcw,TrainFront,X} from 'lucide-react'
import {hasFocusState,isEarlyFocusAbandon,moodEmoji,readPomodoroHistory,summarizePomodoroHistory,listPomodoroAttempts,POMODORO_CONFIRM_MS,POMODORO_GOAL_LIMIT,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining,pomodoroRoundCount,pomodoroStreakExpiresAt,toggleFocusState} from './pomodoro.js'
import {duePomodoroCue,POMODORO_SOUND_GRACE_MS,POMODORO_WARNING_BEATS_MS} from './pomodoroAudio.js'
import {createPomodoroStore,POMODORO_HISTORY_EVENT} from './pomodoroStore.js'
import {isUncategorized,workCategory} from './categories.js'
import {POMODORO_GOAL_NOTE_LIMIT,POMODORO_GOAL_OUTCOMES} from './pomodoro.js'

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

function FocusState({value,onChange,label:heading}){
 return <section className="pomodoro-state" aria-label={heading}>
  <h3>{heading}</h3>
  {focusStateMetrics.map(({key,label,icon,descriptions})=><div className={`pomodoro-state-row is-${key}`} key={key}>
   <span aria-hidden="true">{key==='mood'?moodEmoji(value?.mood):icon}</span>
   <FocusRatingLevels metric={{key,label,descriptions}} value={value?.[key]} onChange={onChange}/>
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
   <span key={key} aria-label={`${metric} ${value[key]}`} role="img"><span aria-hidden="true">{key==='mood'?moodEmoji(value.mood):icon}</span>{value[key]}</span>)}
 </span>
}

export function PomodoroMetric({date,today,history,budget=emptyBudget}){
 const dialog=useRef(null)
 const backdropDismiss=useBackdropDismiss()
 const [open,setOpen]=useState(false)
 const {timer}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const count=history?.byDate[date]??0
 const available=estimatePomodoroBudget(budget).available
 const hasEstimate=selectedBudgetHours(budget)>0
 const attempts=open?listPomodoroAttempts(history?.archive,date,timer.pendingFocus):[]
 const withoutTime=Math.max(0,count-attempts.reduce((sum,attempt)=>sum+(attempt.status==='confirmed'?(attempt.units??1):0),0))

 return <>
  <button type="button" className="metric pomodoro-metric" aria-haspopup="dialog"
   onClick={()=>{dialog.current.showModal();setOpen(true)}}>
   <span><Tomato size={17} aria-hidden="true"/>{date===today?'今日番茄':'当日番茄'}</span>
   <div className="pomodoro-metric-today" aria-live="polite">
    <strong>{!history?'—':<><span className="pomodoro-metric-count">{count}</span> 个</>}</strong>
    <small className="pomodoro-metric-budget" aria-label={hasEstimate?`计划容量 ${available} 个番茄`:undefined}>/ {hasEstimate?available:'待估计'}</small>
   </div>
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
       {history?.archive?.intents?.[attempt.id]?.goalHistory&&<div className="pomodoro-history-goal">{history.archive.intents[attempt.id].goalHistory.join(' → ')}</div>}
       {attempt.goalOutcome&&<div className="pomodoro-history-goal">
        {POMODORO_GOAL_OUTCOMES[attempt.goalOutcome.status].label}
        {attempt.goalOutcome.note&&<> · {attempt.goalOutcome.note}</>}
       </div>}
      </div>
      <span className={`pomodoro-history-status is-${attempt.status}`}>{attempt.status==='confirmed'?<>
       <span role="img" aria-label={attemptLabels.confirmed}>🍅</span>{attempt.units&&` × ${attempt.units}`}
      </>:attemptLabels[attempt.status]}</span>
     </li>)}
    </ul>}
    {withoutTime>0&&<p className="pomodoro-history-empty">另有 {withoutTime} 个已确认番茄没有保存具体时间。</p>}
    {attempts.length===0&&withoutTime===0&&<p className="pomodoro-history-empty">这一天暂无番茄明细。</p>}
   </>}
  </dialog>
 </>
}

function GoalOutcomePicker({value,onChange,disabled=false}){
 return <fieldset className="pomodoro-goal-outcome" disabled={disabled}>
  <legend>本轮目标进展</legend>
  <div className="pomodoro-goal-outcome-options">
   {Object.entries(POMODORO_GOAL_OUTCOMES).map(([status,{label}])=><label key={status}>
    <input type="radio" name="pomodoro-goal-outcome" checked={value?.status===status}
     onChange={()=>onChange({...value,status})}/>
    <span>{label}</span>
   </label>)}
  </div>
  {POMODORO_GOAL_OUTCOMES[value?.status]?.allowsNote&&<label className="pomodoro-goal-outcome-note">
   还做了什么？（可选）
   <input type="text" maxLength={POMODORO_GOAL_NOTE_LIMIT} value={value?.note??''}
    onChange={event=>onChange({...value,note:event.target.value})}/>
  </label>}
 </fieldset>
}


function FocusIntentCard({history,today,onExpandTodos,categories,activeIntent}){
 const intents=Object.entries(history?.intents??{}).filter(([id,intent])=>
  intent.date===today&&id!==activeIntent?.id&&Object.hasOwn(history?.sessions??{},id))
  .sort(([,a],[,b])=>a.startedAt-b.startedAt)
 return <section className="card focus-intent-card" aria-labelledby="focus-intent-title">
  <div className="card-title">{onExpandTodos&&<button type="button" className="icon-btn focus-todo-collapse" aria-label="展开当日待办" title="展开当日待办" aria-expanded="false" aria-controls="focus-todo-panel" onClick={onExpandTodos}><PanelLeftOpen size={17} aria-hidden="true"/></button>}<h2 id="focus-intent-title">专注意图</h2></div>
  {activeIntent&&<CurrentFocusIntent intent={activeIntent} categories={categories}/>}
  {intents.length>0?<div className="focus-intent-table">
   <div className="focus-intent-row focus-intent-head"><span>起始时间</span><span>当前意图</span><span/></div>
   {intents.map(([id,intent])=>{
    const category=categories.find(item=>item.id===intent.categoryId)??categories.find(isUncategorized)
    return <div className="focus-intent-row focus-intent-saved" key={id}>
    <time>{intent.time}</time><div className="focus-intent-text"><span className="focus-intent-category-dot" style={{backgroundColor:category?.color??'#64748b'}} role="img" aria-label={category?.name??'未分类'} title={category?.name??'未分类'}/><span>{intent.goalHistory?.join(' → ')??intent.goal}</span></div>
    <span className="focus-intent-mark" aria-label="已确认专注">🍅</span>
   </div>})}
  </div>:<p className="focus-intent-empty">今日暂无已确认的专注意图。</p>}
 </section>
}

export default function PomodoroTimer({available,showScheduledReminder,onOpenScheduled,categories,recordFocus,plannedTodos=[],quickTodos=[],inline=false,inlineContainer=null,clockContainer=null,stateContainer=null,confirmationContainer=null,intentContainer=null,intentHistory,today,onExpandTodos}){
 const backdropDismiss=useBackdropDismiss()
 const {timer,run,revision}=useSyncExternalStore(pomodoroStore.subscribe,pomodoroStore.getSnapshot)
 const [now,setNow]=useState(()=>Date.now())
 const [audioContext,setAudioContext]=useState(null)
 const [goalDraft,setGoalDraft]=useState(null)
 const goalInput=useRef(null)
 const manualGoalInput=useRef(null)
 const [manualDraft,setManualDraft]=useState(null)
 const [manualStarting,setManualStarting]=useState(false)
 const [manualStartError,setManualStartError]=useState('')
 const [goalOutcomeDraft,setGoalOutcomeDraft]=useState(null)
 const [startState,setStartState]=useState(null)
 const [abandonState,setAbandonState]=useState(null)
 const [ratingFollowUp,setRatingFollowUp]=useState(null)
 const [recordError,setRecordError]=useState(null)
 const [focusMode,setFocusMode]=useState(false)
 const [scheduledView,setScheduledView]=useState(scheduledViewSaved)
 const [scheduledStatus,setScheduledStatus]=useState(scheduledSessionStatus)
 const scheduledBusy=scheduledStatus.aboard||scheduledStatus.pending
 const wantsFullscreen=useRef(false)
 const focusModeEntry=useRef(null)
 const focusModeExit=useRef(null)
 const focusWarning=useRef(null)
 const dialogWarning=useRef(null)
 const pageWarning=useRef(null)
 const dialog=useRef(null)
 const abandonDialog=useRef(null)
 const abandonRun=useRef(null)
 const abandonRequestedAt=useRef(null)
 const audio=useRef(null)
 const running=timer.deadline!==null
 const pending=timer.pendingFocus
 const restRun=run&&(run.phase==='shortBreak'||run.phase==='longBreak')?run:null
 const restEnding=!running&&restRun&&timer.lastFinished===restRun.phase
 const showFocusMode=focusMode&&(running||restEnding)
 const fullscreenFocus=showFocusMode&&running&&timer.phase==='focus'
 const confirmWarningAt=pending&&run?.deadline===pending.finishedAt?run.lastConfirmWarningAt:undefined
 const warningPlayedAt=fullscreenFocus?run?.warningPlayedAt:
  confirmWarningAt??(restRun?.finishPlayedAt??restRun?.lastCountdownAt)
 const confirmDeadline=pending?pending.finishedAt+POMODORO_CONFIRM_MS:null
 const nextDeadline=timer.deadline??confirmDeadline
 const pendingId=pending?.id
 const confirmationKey=pending?`${pending.id}:${pending.finishedAt}`:null
 const goalOutcome=goalOutcomeDraft?.key===confirmationKey?goalOutcomeDraft.value:undefined
 const runId=run?.id
 const totalMs=timer.remainingMs
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)
 const fullscreenProgress=restEnding?1:Math.max(0,Math.min(1,1-remaining/totalMs))
 const steadyWarning=Number.isFinite(confirmWarningAt)||
  (running&&restRun&&remaining<=4000)||
  (fullscreenFocus&&Number.isFinite(run?.warningPlayedAt))
 const confirmClock=pending?countdownLabel(Math.max(0,confirmDeadline-now)):null
 const streakExpiry=pomodoroStreakExpiresAt(timer)

 const exitFocusMode=useCallback(()=>{
  wantsFullscreen.current=false
  setFocusMode(false)
  if(document.fullscreenElement===dialog.current)void document.exitFullscreen().catch(()=>{})
  if(inline&&dialog.current?.open)dialog.current.close()
 },[inline])

 const enterFocusMode=()=>{
  const panel=dialog.current
  if(inline&&!panel.open)panel.showModal()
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
  else if(wantsFullscreen.current===false&&(inline||dialog.current?.open))focusModeEntry.current?.focus()
 },[showFocusMode,inline])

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
  if(pendingId&&!inline&&!dialog.current.open)dialog.current.showModal()
  if(abandonDialog.current.open&&((!pendingId&&!running)||abandonRun.current!==runId))abandonDialog.current.close()
 },[pendingId,running,runId,inline])

 const tabGoal=useMemo(()=>tabGoalSegmenter?
  Array.from(tabGoalSegmenter.segment(timer.goal),item=>item.segment):Array.from(timer.goal),[timer.goal])
 let tabPhase=POMODORO_PHASES[timer.phase].label
 if(running&&timer.phase==='focus'&&tabGoal.length){
  const loop=[...tabGoal,' ']
  const elapsed=Math.max(0,now-(timer.deadline-timer.remainingMs))
  const offset=Math.floor(elapsed/TAB_GOAL_STEP_MS)%loop.length
  tabPhase=[...loop.slice(offset),...loop.slice(0,offset)].join('').trimEnd()
 }
 const tabStatus=running?`${clock} ${timer.phase==='focus'?'🍅':'🔵'} ${tabPhase}`:pending?`${confirmClock} 🔴 待确认`:null
 useEffect(()=>{
  if(!tabStatus)return
  const previous=document.title
  document.title=tabStatus
  return ()=>{document.title=previous}
 },[tabStatus])

 const dispatch=useCallback(action=>{
  setNow(Date.now())
  const savesRecord=action.type==='confirm'||action.type==='extend'
  if(savesRecord)setRecordError(null)
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  void pomodoroStore.transact({action:command,revision,runId:action.type==='setFocusState'?runId:abandonRun.current,audioContext:audio.current,recordFocus})
   .catch(()=>{if(savesRecord)setRecordError(pendingId)})
 },[revision,pendingId,runId,recordFocus])
 const status=timer.lastFinished==='focus'?'专注已确认':timer.lastFinished==='expired'?'确认已超时':
  timer.lastFinished==='extensionEnded'?'已保留 1 个番茄':timer.lastFinished?'休息结束':null
 const lastAttempt=timer.lastFocusAttempt
 const savedGoalOutcome=lastAttempt?.goalOutcome
 const needsRatings=!lastAttempt?.focusState?.energy||!lastAttempt?.focusState?.mood||Boolean(ratingFollowUp?.draft)
 const needsGoalOutcome=Boolean(timer.previousGoal&&(!savedGoalOutcome||ratingFollowUp?.goalOutcome||
  (POMODORO_GOAL_OUTCOMES[savedGoalOutcome.status].allowsNote&&!savedGoalOutcome.note)))
 const editingEndState=!running&&timer.lastFinished==='focus'&&ratingFollowUp?.id===lastAttempt?.id&&
  lastAttempt?.status==='confirmed'&&(needsRatings||needsGoalOutcome)
 useEffect(()=>{
  if(!scheduledBusy&&(running||pendingId))setScheduledView(false)
 },[running,pendingId,scheduledBusy])
 const canSwitchToSchedule=scheduledBusy||(!running&&!pending&&!editingEndState)
 const showSchedule=inline&&scheduledView&&canSwitchToSchedule
 useLayoutEffect(()=>{saveScheduledView(scheduledView)},[scheduledView])
 useLayoutEffect(()=>{saveScheduledLocation(inline)},[inline])
 const openScheduledView=()=>{
  setScheduledView(true)
  onOpenScheduled?.()
 }
 const focusViewTabs=inline&&<div className="focus-view-tabs" role="group" aria-label="专注模式计时方式">
  <button type="button" aria-pressed={!showSchedule} onClick={()=>setScheduledView(false)}>手动计时</button>
  <button type="button" aria-pressed={showSchedule} disabled={!canSwitchToSchedule} onClick={()=>setScheduledView(true)}>自动发车</button>
 </div>
 const recordMessage=timer.recordResult==='logged'?'已添加专注记录。':timer.recordResult==='partial'?'已记录尚未覆盖的时段。':timer.recordResult==='covered'?'这段时间已有记录，已计入番茄。':''
 const message=timer.lastFinished==='focus'
  ? `${recordMessage}可以开始${POMODORO_PHASES[timer.phase].label}。`
  : timer.lastFinished==='expired'?'确认已超时，本轮专注未计入累计。':
   timer.lastFinished==='extensionEnded'?`已保留 1 个番茄。可以开始${POMODORO_PHASES[timer.phase].label}。`:
   timer.lastFinished?'休息结束。可以开始下一轮专注。':null
 const isFocus=timer.phase==='focus'
 const phaseName=isFocus?'专注':'休息'
 const phaseLabel=timer.extension?'延长专注':POMODORO_PHASES[timer.phase].label
 const phaseStatus=editingEndState?'补填专注记录':pending?`${phaseLabel} · 等待确认`:running?`${phaseLabel}中`:`准备${phaseLabel}`
 const activeIntentId=pending?.id??timer.focusId
 const activeIntentStartedAt=timer.extension?.startedAt??pending?.startedAt??(pending?.finishedAt??timer.deadline)-timer.remainingMs
 const activeIntent=isFocus&&(running||pending)?{
  id:activeIntentId,goal:timer.goal||'番茄计时',categoryId:timer.categoryId,
  status:pending?'等待确认':timer.extension?'延长专注中':'专注中',
  elapsedMinutes:Math.max(0,Math.floor((now-activeIntentStartedAt)/60_000)),
  time:timer.lastIntent?.id&&timer.lastIntent.id===activeIntentId?timer.lastIntent.time:new Date(activeIntentStartedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}),
 }:null
 const draft=goalDraft?.revision===revision?goalDraft:null
 const goal=draft?.text??timer.goal
 const selectedCategory=draft?.categoryId??timer.categoryId
 const resolveCategory=id=>categories.some(item=>item.id===id&&!isUncategorized(item))?id:''
 const categoryId=resolveCategory(selectedCategory)
 const hasPreviousCategory=typeof timer.previousCategoryId==='string'
 const goalChanged=goal.trim()!==timer.goal||(!running&&categoryId!==timer.categoryId)
 const chooseCategory=id=>setGoalDraft({...draft,revision,categoryId:id})
 const previousFocus=isFocus&&(running||pending)?{goal:timer.goal,categoryId:timer.categoryId}:
  {goal:timer.previousGoal,categoryId:timer.previousCategoryId}
 const categoryPresets=[
  [workCategory(categories,'core'),BriefcaseBusiness],
  [workCategory(categories,'research'),ClipboardList],
  [categories.find(item=>item.id==='学习成长')??categories.find(item=>item.name==='学习成长'),BookOpen],
 ]

 const manualHasActiveFocus=isFocus&&(running||Boolean(pending)||editingEndState)
 const manualGoal=manualDraft?.goal??(manualHasActiveFocus?'':goal)
 const manualCategory=resolveCategory(manualDraft?.categoryId??(manualHasActiveFocus?'':categoryId))
 const updateManualDraft=changes=>setManualDraft({goal:manualGoal,categoryId:manualCategory,...changes})
 const manualBlocked=running||Boolean(pending)||editingEndState||scheduledBusy||manualStarting
 const startIntent=async(goal,intentCategoryId)=>{
  if(manualBlocked)return
  setManualStarting(true);setManualStartError('')
  try{
   const focusStateBefore=startState?.runId===runId?startState?.value:undefined
   enableAudio()
   const focusId=crypto.randomUUID()
   setNow(Date.now())
   await pomodoroStore.transact({action:{type:'start',intent:Boolean(goal.trim()),focusId,goal,categoryId:resolveCategory(intentCategoryId),focusStateBefore},revision,audioContext:audio.current,recordFocus})
   if(pomodoroStore.getSnapshot().timer.focusId!==focusId)throw new Error('计时状态已变化')
   setManualDraft(null);setGoalDraft(null);setStartState(null)
  }catch{setManualStartError('未能开始番茄，请检查当前计时状态后重试。')}
  finally{setManualStarting(false)}
 }
 const manualIntentFields=<div className="focus-dashboard-intention">
  <label htmlFor="manual-focus-goal">{running||pending||editingEndState||!isFocus?'下一轮意图':'专注意图'}</label>
  <form className="focus-dashboard-fields manual-intent-fields" onSubmit={event=>{
   event.preventDefault()
   if(manualGoal.trim())void startIntent(manualGoal,manualCategory)
  }}>
   <div className="pomodoro-goal-input focus-intent-input">
    <input ref={manualGoalInput} id="manual-focus-goal" placeholder="写下当前意图（可选）" maxLength={POMODORO_GOAL_LIMIT} value={manualGoal} onChange={event=>updateManualDraft({goal:event.target.value})}/>
    {(plannedTodos.length>0||quickTodos.length>0)&&<TodoGoalPicker plannedTodos={plannedTodos} quickTodos={quickTodos} label="从今日待办选择意图" onChoose={text=>{updateManualDraft({goal:text.slice(0,POMODORO_GOAL_LIMIT)});manualGoalInput.current?.focus()}}/>}
    <button type="button" className="focus-intent-reuse" aria-label="意图沿用上一轮" title="沿用上一轮目标和分类" disabled={!previousFocus?.goal&&!previousFocus?.categoryId} onClick={()=>{
     updateManualDraft({goal:previousFocus.goal??'',categoryId:resolveCategory(previousFocus.categoryId)});manualGoalInput.current?.focus()
    }}><RotateCcw size={15} aria-hidden="true"/></button>
   </div>
   <button type="submit" className="secondary focus-intent-start" aria-label="开始这个意图的番茄" title="开始番茄" disabled={manualBlocked||!manualGoal.trim()}>🍅</button>
   <select aria-label="意图记录分类" value={manualCategory} onChange={event=>updateManualDraft({categoryId:event.target.value})}>
    <option value="">未分类</option>
    {categories.filter(category=>!isUncategorized(category)).map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
   </select>
  </form>
  <div className="manual-intent-meta">
   <p className="focus-header-summary" aria-live="polite">本轮专注累计 {pomodoroRoundCount(timer,now)} 个番茄</p>
   {scheduledBusy&&<button type="button" className="scheduled-background-status" onClick={()=>setScheduledView(true)}>{scheduledStatus.pending?'自动发车待确认':'自动发车仍在进行'} · 返回</button>}
  </div>
  {manualStartError&&<p className="form-error" role="alert">{manualStartError}</p>}
 </div>

 const confirmFocus=()=>{
  setRatingFollowUp({id:pendingId})
  dispatch({type:'confirm',focusId:pendingId,finishedAt:pending.finishedAt,goalOutcome})
 }

 const saveEndState=async()=>{
  const {id,draft,goalOutcome}=ratingFollowUp
  setRatingFollowUp({...ratingFollowUp,saving:true,error:false})
  try{
   await pomodoroStore.transact({action:{type:'saveConfirmedFocusState',focusId:id,focusState:draft,goalOutcome}})
   if(pomodoroStore.historyFailed())throw new Error('番茄记录保存失败')
   setRatingFollowUp(null)
  }catch{
   setRatingFollowUp({id,draft,goalOutcome,error:true})
  }
 }

 const headerRatingValue=editingEndState?ratingFollowUp.draft??lastAttempt.focusState:pending?timer.focusState:
  running?timer.focusStateBefore:startState?.runId===runId?startState?.value:undefined
 const changeHeaderRating=editingEndState?(ratingFollowUp.saving?undefined:(metric,level)=>setRatingFollowUp(previous=>({
  ...previous,draft:toggleFocusState(previous.draft??lastAttempt.focusState,metric,level),
 }))):pending?(metric,level)=>dispatch({type:'setFocusState',metric,level}):running?undefined:
  (metric,level)=>setStartState(previous=>({runId,value:toggleFocusState(previous?.runId===runId?previous?.value:undefined,metric,level)}))
 const followupPanel=editingEndState?<div>
    <p className="pomodoro-confirm-note" role="status">番茄已确认，可以补填本轮记录。</p>
    {needsGoalOutcome&&<GoalOutcomePicker value={ratingFollowUp.goalOutcome??savedGoalOutcome} disabled={ratingFollowUp.saving}
     onChange={goalOutcome=>setRatingFollowUp(previous=>({...previous,goalOutcome}))}/>}
    {needsRatings&&!inline&&<FocusState label="结束时状态" value={ratingFollowUp.draft??lastAttempt.focusState}
     onChange={ratingFollowUp.saving?undefined:(metric,level)=>setRatingFollowUp(previous=>({
      ...previous,draft:toggleFocusState(previous.draft??lastAttempt.focusState,metric,level),
     }))}/>}
    <div className="actions">
     <button type="button" className="secondary" disabled={ratingFollowUp.saving} onClick={()=>setRatingFollowUp(null)}>跳过</button>
     <button type="button" className="primary" disabled={!(ratingFollowUp.draft||ratingFollowUp.goalOutcome)||ratingFollowUp.saving}
      onClick={saveEndState}>保存</button>
    </div>
    {ratingFollowUp.error&&<p className="form-error" role="alert">补填内容保存失败，请重试。</p>}
   </div>:null
 const phaseControls=<div className="pomodoro-phases" role="group" aria-label="计时阶段">
     {Object.entries(POMODORO_PHASES).map(([phase,{label}])=>
      <button key={phase} type="button" className="secondary" aria-pressed={timer.phase===phase}
       disabled={running||(phase==='shortBreak'&&timer.earnedLongBreak)}
       onClick={()=>dispatch({type:'selectPhase',phase})}>{label}</button>)}
    </div>
 const timerActions=<div className="actions">
    {(running||pending)&&<button type="button" className="secondary" onClick={()=>{
     abandonRun.current=runId
     abandonRequestedAt.current=Date.now()
     if(isEarlyFocusAbandon(timer,abandonRequestedAt.current)){
      dispatch({type:'abandon',requestedAt:abandonRequestedAt.current})
      return
     }
     setAbandonState(pending?timer.focusState??{}:{})
     abandonDialog.current.showModal()
    }}>{timer.extension?'放弃延长':'放弃'}</button>}
    {running&&<button ref={focusModeEntry} type="button" className="secondary pomodoro-focus-entry" onClick={enterFocusMode}>
     <Maximize size={15} aria-hidden="true"/>{inline?'进入全屏':'进入专注模式'}
    </button>}
    {pending&&!timer.extension&&<button type="button" className="secondary" onClick={()=>{
     enableAudio()
     dispatch({type:'extend',focusId:pendingId,finishedAt:pending.finishedAt,goalOutcome})
    }}>再专注 15 分钟</button>}
    {pending&&<button type="button" className="primary" onClick={confirmFocus}>确认完成</button>}
    {!running&&!pending&&<button type="button" className="primary" disabled={scheduledBusy||(inline&&manualStarting)}
     onClick={()=>{
      if(inline&&isFocus){void startIntent(manualGoal,manualCategory);return}
      enableAudio()
      dispatch({type:'start',goal:isFocus?goal:undefined,categoryId:isFocus?categoryId:undefined,
       focusStateBefore:startState?.runId===runId?startState?.value:undefined})
      setStartState(null)
     }}>{isFocus?(inline?'开始专注':'开始'):'开始休息'}</button>}
   </div>

 const timerPanel=<>
   {!inline&&<div ref={dialogWarning} className={`pomodoro-screen-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>}
   <div className="modal-header">
    <h2 id="pomodoro-title">番茄钟</h2>
    {!inline&&<button type="button" className="close" aria-label="关闭番茄钟" onClick={()=>dialog.current.close()}>
     <X size={18} aria-hidden="true"/>
    </button>}
   </div>
   {editingEndState?followupPanel:<>
   {pending
    ? <p className="pomodoro-confirm-note" role="status">{timer.extension?
      '延长专注已结束。及时确认可计为 1.5 个番茄，超时保留 1 个。':'专注时间到了。请确认完成，或再专注 15 分钟。'}</p>
    : phaseControls}
   {isFocus&&!pending&&!timer.extension&&<form className="pomodoro-goal" onSubmit={event=>{
    event.preventDefault()
    if(goalChanged)dispatch({type:'setGoal',goal,categoryId:running?undefined:categoryId})
   }}>
    <label htmlFor="pomodoro-focus-goal">本轮专注目标</label>
    <div className="pomodoro-goal-controls">
     <div className="pomodoro-goal-input">
      <input ref={goalInput} id="pomodoro-focus-goal" value={goal} maxLength={POMODORO_GOAL_LIMIT}
       placeholder="例如：写完报告提纲" onChange={event=>setGoalDraft({...draft,revision,text:event.target.value})}/>
      {!running&&(plannedTodos.length>0||quickTodos.length>0)&&<TodoGoalPicker plannedTodos={plannedTodos}
       quickTodos={quickTodos} onChoose={text=>{
        setGoalDraft({...draft,revision,text:text.slice(0,POMODORO_GOAL_LIMIT)})
        goalInput.current?.focus()
       }}/>}
     </div>
     <span className="pomodoro-goal-action" title="沿用上一轮">
      <button type="button" className="secondary" aria-label="沿用上一轮" disabled={!timer.previousGoal&&!hasPreviousCategory} onClick={()=>{
       setGoalDraft(null)
       dispatch({type:'reusePreviousFocus',categoryId:hasPreviousCategory?resolveCategory(timer.previousCategoryId):running?undefined:categoryId})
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
      <div className="pomodoro-category-select">
       <select id="pomodoro-focus-category" value={categoryId} onChange={event=>chooseCategory(event.target.value)}>
        <option value="">未分类</option>
        {categories.filter(item=>!isUncategorized(item)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
       </select>
       <span className="pomodoro-category-chevron" aria-hidden="true"><ChevronDown size={15}/></span>
      </div>
      <div className="record-presets pomodoro-category-presets" role="group" aria-label="快捷选择分类">
       {categoryPresets.map(([category,Icon])=>category&&<button key={category.id} type="button" className="secondary"
        aria-label={category.name} title={category.name} aria-pressed={categoryId===category.id}
        onClick={()=>chooseCategory(category.id)}><Icon size={17} aria-hidden="true"/></button>)}
      </div>
     </div>
    </>}
   </form>}
   {(pending||timer.extension)&&timer.goal&&<div className="pomodoro-goal pomodoro-goal-readonly">
    <span>本轮专注目标</span><p>{timer.goal}</p>
   </div>}
   {running&&timer.extension&&<p className="pomodoro-confirm-note" role="status">延长专注 · 已保留 1 个番茄</p>}
   {!inline&&<output className="pomodoro-countdown" role="timer" aria-live="off"
    aria-label={pending?'确认剩余时间':'剩余时间'}>{pending?confirmClock:clock}</output>}
   {!pending&&<progress className="pomodoro-progress" aria-label="当前阶段进度" max={totalMs} value={totalMs-remaining}/>}
   <p className="pomodoro-summary">
    <strong aria-live="polite">本轮专注累计 {pomodoroRoundCount(timer,now)} 个番茄</strong>
   </p>
   {pending&&timer.goal&&<GoalOutcomePicker value={goalOutcome}
    onChange={value=>setGoalOutcomeDraft({key:confirmationKey,value})}/>}
   {isFocus&&<>
    <FocusState label={pending?'结束时状态':'当前状态'}
     value={pending?timer.focusState:running?timer.focusStateBefore:startState?.runId===runId?startState?.value:undefined}
     onChange={pending?(metric,level)=>dispatch({type:'setFocusState',metric,level}):running?undefined:
      (metric,level)=>setStartState(previous=>({runId,value:toggleFocusState(previous?.runId===runId?previous?.value:undefined,metric,level)}))}/>
    {pending&&<div className="pomodoro-history-state">
     <FocusStateSummary value={timer.focusStateBefore} label="开始前"/>
    </div>}
   </>}
   {timerActions}
   {pendingId&&recordError===pendingId&&<p className="form-error" role="alert">专注记录保存失败，请重试。</p>}
   <div role="status">{message&&<p className="pomodoro-completion">{message}</p>}</div>
   </>}
 </>

 return <>
  <div ref={pageWarning} className={`pomodoro-screen-warning pomodoro-page-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>
  {!inline&&(available||running||pending||status)&&
   <button type="button" className="secondary pomodoro-trigger" aria-label={pending?'番茄钟，待确认':'番茄钟'} aria-haspopup="dialog"
    onClick={()=>{enableAudio();dialog.current.showModal()}}>
    <span aria-hidden="true">🍅</span>
    {running&&<span className="pomodoro-trigger-time" aria-hidden="true">{clock}</span>}
    {pending&&<span className="pomodoro-trigger-time" aria-hidden="true">待确认 · {confirmClock}</span>}
    {status&&<span className="pomodoro-trigger-time">{status}</span>}
   </button>}
  {inline&&clockContainer&&createPortal(focusViewTabs,clockContainer)}
  {showScheduledReminder&&scheduledBusy&&<button type="button" className="secondary scheduled-home-reminder" onClick={openScheduledView} title="返回自动发车">
   <TrainFront size={17} aria-hidden="true"/><span>{scheduledStatus.pending?'自动发车 · 待确认':'自动发车 · 已上车'}</span>{scheduledStatus.remaining&&<strong>{scheduledStatus.remaining}</strong>}
  </button>}
  <ScheduledPomodoro visible={showSchedule} onStatusChange={setScheduledStatus} clockContainer={clockContainer} controlsContainer={inlineContainer} intentContainer={intentContainer} stateContainer={stateContainer}
   categories={categories} plannedTodos={plannedTodos} quickTodos={quickTodos} onExpandTodos={onExpandTodos} history={intentHistory} today={today} previousFocus={previousFocus}
   confirmSession={session=>pomodoroStore.confirmScheduledFocus(session,recordFocus)}
   saveRatings={(id,value)=>pomodoroStore.saveScheduledRatings(id,value)}/>
  {inline&&!showSchedule&&clockContainer&&createPortal(<>
   <output className="pomodoro-countdown" role="timer" aria-live="off"
    aria-label={pending?'确认剩余时间':'剩余时间'}>{pending?confirmClock:clock}</output>
   <p className="subtitle focus-phase-label" role="status">{phaseStatus}</p>
   {!pending&&<progress className="pomodoro-progress focus-header-progress" aria-label="当前阶段进度" max={totalMs} value={totalMs-remaining}/>}
  </>,clockContainer)}
  {inline&&!showSchedule&&stateContainer&&createPortal(<div className="focus-dashboard-inputs">
   {manualIntentFields}
   {(!running||isFocus)&&(!editingEndState||needsRatings)&&<FocusHeaderRatings label={pending||editingEndState?'结束时状态':running?'开始时状态':'当前状态'} value={headerRatingValue} onChange={changeHeaderRating}/>}
  </div>,stateContainer)}
  {inline&&!showSchedule&&inlineContainer&&createPortal(<div className="focus-header-actions">
   {!editingEndState&&<>
    {!running&&!pending&&phaseControls}
    {timerActions}
   </>}

  </div>,inlineContainer)}
  {inline&&!showSchedule&&confirmationContainer&&(pending||editingEndState)&&createPortal(<section className="card focus-confirmation-card" aria-label="专注确认">
   {editingEndState?followupPanel:<>
    <div className="card-title"><h2>本轮专注回顾</h2>{timer.goal&&<span>{timer.goal}</span>}</div>
    <div className="focus-confirmation-fields">
     {timer.goal&&<GoalOutcomePicker value={goalOutcome} onChange={value=>setGoalOutcomeDraft({key:confirmationKey,value})}/>}
     <div className="pomodoro-history-state"><FocusStateSummary value={timer.focusStateBefore} label="开始前"/></div>
    </div>
    {recordError===pendingId&&<p className="form-error" role="alert">专注记录保存失败，请重试。</p>}
   </>}
  </section>,confirmationContainer)}
  {inline&&!showSchedule&&intentContainer&&createPortal(<FocusIntentCard history={intentHistory} today={today} onExpandTodos={onExpandTodos} categories={categories} activeIntent={activeIntent}/>,intentContainer)}
  <dialog ref={dialog} {...backdropDismiss} className={`modal pomodoro-dialog${showFocusMode?' pomodoro-focus-mode':''}`}
   aria-labelledby={showFocusMode?undefined:'pomodoro-title'} aria-label={showFocusMode?'全屏专注':undefined}
   onClose={exitFocusMode} onCancel={event=>{if(showFocusMode){event.preventDefault();exitFocusMode()}}}>
   {showFocusMode?<div className="pomodoro-focus-display">
    <div ref={focusWarning} className={`pomodoro-focus-warning${steadyWarning?' is-warning':''}`} aria-hidden="true"/>
    <button ref={focusModeExit} type="button" className="icon-btn pomodoro-focus-exit" aria-label="退出专注模式"
     title="退出专注模式" onClick={exitFocusMode}><Minimize size={18} aria-hidden="true"/></button>
    <div className={`pomodoro-clockface${fullscreenFocus?'':' is-rest'}`} style={{'--clock-progress':`${fullscreenProgress*100}%`}}
     role="progressbar" aria-label="当前阶段进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(fullscreenProgress*100)}/>
    {fullscreenFocus?<p className="pomodoro-focus-display-goal">{goal.trim()||'专注'}</p>:
     <output className="pomodoro-focus-display-rest-clock" role="timer" aria-live="off" aria-label="休息剩余时间">{restEnding?'00:00':clock}</output>}
   </div>:<>
   {!inline&&timerPanel}
   </>}
  </dialog>
  <dialog ref={abandonDialog} className="modal pomodoro-dialog" role="alertdialog"
   aria-labelledby="pomodoro-abandon-title" aria-describedby="pomodoro-abandon-description">
   <div className="modal-header"><h2 id="pomodoro-abandon-title">{timer.extension?'要放弃延长专注吗？':`要放弃本轮${phaseName}吗？`}</h2></div>
   <p id="pomodoro-abandon-description" className="pomodoro-confirm-note">
    {timer.extension?'放弃延长后，会保留第一次确认的 1 个番茄。':phaseName==='专注'?'放弃后，本轮不会计入番茄累计，连续专注轮数会清零。':'放弃后，本轮休息会结束。'}
   </p>
   {isFocus&&!timer.extension&&<FocusState label="放弃时状态" value={abandonState}
    onChange={(metric,level)=>setAbandonState(previous=>toggleFocusState(previous,metric,level))}/>}
   <div className="actions">
    <button type="button" className="secondary" onClick={()=>abandonDialog.current.close()}>取消</button>
    <button type="button" className="primary" onClick={()=>{
     abandonDialog.current.close()
     dispatch({type:'abandon',focusState:abandonState,requestedAt:abandonRequestedAt.current})
    }}>确认放弃</button>
   </div>
  </dialog>
 </>
}
