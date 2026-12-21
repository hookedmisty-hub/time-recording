import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import CurrentFocusIntent from './CurrentFocusIntent.jsx'
import PixelTrainScene from './PixelTrainScene.jsx'
import TodoGoalPicker from './TodoGoalPicker.jsx'
import {FocusHeaderRatings} from './FocusRatings.jsx'
import {Check,Maximize,Minimize,PanelLeftOpen,RotateCcw,TrainFront} from 'lucide-react'
import {isUncategorized} from './categories.js'
import {hasFocusState,moodEmoji,POMODORO_GOAL_LIMIT,toggleFocusState} from './pomodoro.js'
import {duePomodoroCue,playPomodoroCue} from './pomodoroAudio.js'
import {advanceScheduledRide,boardScheduledRide,confirmScheduledPresence,restoreScheduledSession,saveScheduledSession,scheduledSlot,leaveScheduledRide,updateScheduledGoal,confirmScheduledGoal,scheduledGoalTrail,updateScheduledCategory,updateScheduledRating} from './scheduledPomodoro.js'

const clockLabel=time=>new Date(time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
const countdown=ms=>{
 const seconds=Math.ceil(Math.max(0,ms)/1000)
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`
}

export default function ScheduledPomodoro({visible,onStatusChange,clockContainer,controlsContainer,intentContainer,stateContainer,categories,plannedTodos,quickTodos,onExpandTodos,confirmSession,history,today,previousFocus,saveRatings}){
 const [now,setNow]=useState(Date.now)
 const [restored]=useState(()=>restoreScheduledSession(now))
 const [model,setModel]=useState(restored.model)
 const [saving,setSaving]=useState(null)
 const [message,setMessage]=useState('')
 const [fullscreen,setFullscreen]=useState(false)
 const fullscreenDialog=useRef(null)
 const fullscreenSurface=useRef(null)
 const nativeFullscreen=useRef(false)
 const [ratingFollowUp,setRatingFollowUp]=useState(restored.ratingFollowUp)
 const audio=useRef(null)
 const goalInput=useRef(null)
 const cueRun=useRef(restored.cueRun)
 const slot=scheduledSlot(now)
 const phase=slot.focus?'focus':'shortBreak'
 const remaining=countdown((slot.focus?slot.focusEnd:slot.end)-now)
 const aboard=Boolean(model.ride)
 const pending=model.pending
 const awaitingConfirmation=Boolean(pending)
 const closeFullscreen=useCallback(()=>{
  const panel=fullscreenDialog.current
  setFullscreen(false)
  const surface=fullscreenSurface.current
  if(surface&&document.fullscreenElement===surface)void document.exitFullscreen?.().catch(()=>{})
  if(panel?.open)panel.close()
 },[])
 const openFullscreen=()=>{
  const panel=fullscreenDialog.current
  if(!panel||panel.open)return
  panel.showModal()
  setFullscreen(true)
  const surface=fullscreenSurface.current
  try{void surface?.requestFullscreen?.().then(()=>{
   if(!panel.open&&document.fullscreenElement===surface)return document.exitFullscreen()
  }).catch(()=>{})}catch{/* The viewport-sized dialog is also usable without native fullscreen. */}
 }
 useEffect(()=>{
  const onFullscreenChange=()=>{
   if(fullscreenSurface.current&&document.fullscreenElement===fullscreenSurface.current)nativeFullscreen.current=true
   else if(nativeFullscreen.current){nativeFullscreen.current=false;closeFullscreen()}
  }
  document.addEventListener('fullscreenchange',onFullscreenChange)
  return ()=>document.removeEventListener('fullscreenchange',onFullscreenChange)
 },[closeFullscreen])
 useEffect(()=>{if(!visible&&fullscreen)closeFullscreen()},[visible,fullscreen,closeFullscreen])
 const statusRemaining=aboard||awaitingConfirmation?remaining:null
 useLayoutEffect(()=>{onStatusChange({aboard,pending:awaitingConfirmation,remaining:statusRemaining})},[aboard,awaitingConfirmation,statusRemaining,onStatusChange])
 useLayoutEffect(()=>{
  saveScheduledSession({model,ratingFollowUp,cueRun:cueRun.current})
 },[model,ratingFollowUp])

 useEffect(()=>{
  if(!pending||saving||!Object.hasOwn(history?.sessions??{},pending.id))return
  const recorded=history.attempts?.[pending.id]?.focusState
  if(!recorded?.energy||!recorded?.mood)setRatingFollowUp(current=>current??{id:pending.id,value:recorded??{}})
  setModel(current=>current.pending?.id===pending.id?{...current,pending:null}:current)
 },[pending,saving,history])

 useEffect(()=>{
  if(!visible&&!aboard&&!awaitingConfirmation)return
  const refresh=()=>{
   const at=Date.now()
   setNow(at)
   setModel(current=>advanceScheduledRide(current,at))
  }
  refresh()
  const id=window.setInterval(refresh,250)
  document.addEventListener('visibilitychange',refresh)
  return ()=>{window.clearInterval(id);document.removeEventListener('visibilitychange',refresh)}
 },[visible,aboard,awaitingConfirmation])
 const enableAudio=useCallback(()=>{
  try{
   audio.current??=new AudioContext()
   if(audio.current.state!=='running')void audio.current.resume().catch(()=>{})
  }catch{/* The clock works with audio unavailable. */}
 },[])
 useEffect(()=>()=>{
  if(audio.current)void audio.current.close().catch(()=>{})
  audio.current=null
 },[])
 useEffect(()=>{
  if(!aboard)return
  enableAudio()
  document.addEventListener('pointerdown',enableAudio)
  document.addEventListener('keydown',enableAudio)
  return ()=>{
   document.removeEventListener('pointerdown',enableAudio)
   document.removeEventListener('keydown',enableAudio)
  }
 },[aboard,enableAudio])
 useEffect(()=>{
  const context=audio.current
  if(!aboard){
   if(model.stopReason==='missedConfirmation'&&context?.state==='running'&&duePomodoroCue(cueRun.current,now)==='finishPlayed')playPomodoroCue(context,cueRun.current.phase,'finishPlayed')
   cueRun.current=null
   return
  }
  if(context?.state!=='running')return
  const deadline=slot.focus?slot.focusEnd:slot.end
  let run=cueRun.current
  if(run&&run.deadline!==deadline){
   if(duePomodoroCue(run,now)==='finishPlayed')playPomodoroCue(context,run.phase,'finishPlayed')
   run=null
  }
  if(!run)run={phase,deadline,startedAt:slot.focus?slot.start:slot.focusEnd}
  const restWarning=pending&&!pending.presenceConfirmed&&!slot.focus&&pending.confirmUntil-now<=60_000&&pending.confirmUntil>now&&now-(run.lastConfirmWarningAt??-Infinity)>=3000
  const cue=duePomodoroCue(run,now)??(restWarning?'confirmWarning':null)
  if(cue){
   playPomodoroCue(context,phase,cue)
   if(cue==='countdown')run.lastCountdownAt=now
   else if(cue==='confirmWarning')run.lastConfirmWarningAt=now
   else run[cue]=true
  }
  cueRun.current=run
  if(cue)saveScheduledSession({model,ratingFollowUp,cueRun:run})
 },[aboard,now,phase,slot.start,slot.focusEnd,slot.end,slot.focus,model,ratingFollowUp])
 useEffect(()=>{
  if(!aboard)return
  const previous=document.title
  document.title=`${remaining} ${slot.focus?'🍅':'🔵'} ${slot.focus?model.leg?.goal||'自动发车':'短休息'}`
  return ()=>{document.title=previous}
 },[aboard,remaining,slot.focus,model.leg?.goal])

 const board=()=>{
  enableAudio()
  const at=Date.now()
  setNow(at);setMessage('')
  setModel(current=>boardScheduledRide(current,at))
 }
 const leave=()=>{
  const at=Date.now()
  cueRun.current=null
  setNow(at);setModel(current=>leaveScheduledRide(current,at));setMessage('已下车')
 }
 const confirm=async()=>{
  const at=Date.now()
  if(!pending||saving||at<pending.availableAt||at>=pending.confirmUntil)return
  setModel(current=>confirmScheduledPresence(current,pending.id,at))
  setSaving(pending.id);setMessage('')
  try{
   await confirmSession(pending)
   if(pending.units&&(!pending.focusState?.energy||!pending.focusState?.mood))setRatingFollowUp({id:pending.id,value:pending.focusState??{}})
   setModel(current=>current.pending?.id===pending.id?{...current,pending:null}:current)
   setMessage(pending.units?`已确认 ${pending.units} 个番茄`:'已添加专注活动记录')
  }catch{setMessage('保存失败，请重试。')}
  finally{setSaving(null)}
 }
 const changeRating=(metric,level)=>{
  const at=Date.now()
  setNow(at)
  setModel(current=>updateScheduledRating(current,metric,level,at))
 }
 const finishRatings=async()=>{
  if(!ratingFollowUp||ratingFollowUp.saving)return
  const {id,value}=ratingFollowUp
  setRatingFollowUp({...ratingFollowUp,saving:true,error:false})
  try{
   await saveRatings(id,value)
   setRatingFollowUp(current=>current?.id===id?null:current)
  }catch{setRatingFollowUp(current=>current?.id===id?{...current,saving:false,error:true}:current)}
 }
 const ratingValue=pending?pending.focusState:model.leg?model.leg.focusStateBefore:model.nextFocusState
 const ratingLabel=pending?'结束时状态':model.leg?'开始时状态':'当前状态'
 const setGoal=goal=>{
  const at=Date.now()
  setNow(at)
  setModel(current=>updateScheduledGoal(current,goal,at))
 }
 const setCategory=categoryId=>{
  const at=Date.now()
  setNow(at)
  setModel(current=>updateScheduledCategory(current,categoryId,at))
 }
 const confirmGoal=()=>{
  const at=Date.now()
  setNow(at)
  setModel(current=>confirmScheduledGoal(current,at))
 }
 const goalHistory=model.leg?.goalHistory??model.nextGoalHistory
 const trail=scheduledGoalTrail(goalHistory,model.goal)
 const confirmedGoal=Boolean(model.goal.trim()&&goalHistory.at(-1)===model.goal.trim())
 const completedIntents=Object.entries(history?.intents??{}).filter(([id,intent])=>
  id.startsWith('scheduled-')&&intent.date===today&&Object.hasOwn(history?.sessions??{},id))
  .sort(([,a],[,b])=>a.startedAt-b.startedAt)
 const latestIntent=Object.entries(history?.intents??{}).filter(([id])=>Object.hasOwn(history?.sessions??{},id))
  .sort(([,a],[,b])=>b.startedAt-a.startedAt)[0]?.[1]
 const reusableFocus=model.previousFocus??latestIntent??previousFocus
 const reusePrevious=()=>{
  if(!reusableFocus)return
  const at=Date.now()
  const categoryId=categories.some(category=>category.id===reusableFocus.categoryId&&!isUncategorized(category))?reusableFocus.categoryId:''
  setNow(at)
  setModel(current=>updateScheduledCategory(updateScheduledGoal(current,reusableFocus.goal??'',at),categoryId,at))
  goalInput.current?.focus()
 }
 const nextDepartures=[slot.end,scheduledSlot(slot.end).end]
 const intentFields=<div className="focus-dashboard-fields">
     <div className="pomodoro-goal-input focus-intent-input scheduled-goal-input">
      <input ref={goalInput} id="scheduled-goal" aria-label={aboard&&!slot.focus?'下一班意图':'专注意图'} maxLength={POMODORO_GOAL_LIMIT} placeholder="写下当前意图（可选）" value={model.goal} onChange={event=>setGoal(event.target.value)}/>
      {(plannedTodos.length>0||quickTodos.length>0)&&<TodoGoalPicker plannedTodos={plannedTodos} quickTodos={quickTodos}
       label="从今日待办选择意图" onChoose={text=>{setGoal(text.slice(0,POMODORO_GOAL_LIMIT));goalInput.current?.focus()}}/>}
      <button type="button" className="focus-intent-reuse" aria-label="意图沿用上一轮" title="沿用上一轮目标和分类"
       disabled={!reusableFocus?.goal&&!reusableFocus?.categoryId} onClick={reusePrevious}><RotateCcw size={15} aria-hidden="true"/></button>
     </div>
     <button type="button" className="secondary scheduled-confirm-goal" aria-label="确认专注意图" title={confirmedGoal?'意图已确认':'确认专注意图'} disabled={!model.goal.trim()||confirmedGoal} onClick={confirmGoal}><Check size={17} aria-hidden="true"/></button>
     <select aria-label="记录分类" value={model.categoryId} onChange={event=>setCategory(event.target.value)}><option value="">未分类</option>{categories.filter(category=>!isUncategorized(category)).map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select>
    </div>
 const rideStatus=aboard?'已上车 · 自动续班':model.stopReason==='missedConfirmation'?'确认超时 · 已下车':'未上车'
 const rideButton=<button type="button" className={aboard?'secondary scheduled-leave':'primary scheduled-board'} onClick={aboard?leave:board}><TrainFront size={17} aria-hidden="true"/>{aboard?'下车':'上车'}</button>
 const confirmationPanel=pending&&<div className="scheduled-confirm" role="status"><div><strong>{pending.units?`待确认 · ${pending.units} 个番茄`:'待确认 · 专注记录'}</strong><small>{clockLabel(pending.startedAt)}–{clockLabel(pending.finishedAt)} · {clockLabel(pending.confirmUntil)} 前确认{aboard?'，否则自动下车':''}</small>{pending.goalHistory.length>0&&<div className="scheduled-goal-trail">{pending.goalHistory.join(' → ')}</div>}</div><button className="primary" type="button" disabled={Boolean(saving)||now<pending.availableAt||now>=pending.confirmUntil} onClick={confirm}>{now<pending.availableAt?'短休时确认':saving?'保存中…':'确认完成'}</button></div>
 const followUpPanel=ratingFollowUp&&<section className="scheduled-rating-followup" aria-label="补填番茄状态">
    <FocusHeaderRatings label="补填结束时状态" value={ratingFollowUp.value} onChange={ratingFollowUp.saving?undefined:(metric,level)=>setRatingFollowUp(current=>({...current,value:toggleFocusState(current.value,metric,level)}))}/>
    <div className="actions"><button type="button" className="secondary" disabled={ratingFollowUp.saving} onClick={()=>setRatingFollowUp(null)}>跳过</button><button type="button" className="primary" disabled={ratingFollowUp.saving||!hasFocusState(ratingFollowUp.value)} onClick={finishRatings}>保存</button></div>
    {ratingFollowUp.error&&<p className="form-error" role="alert">状态保存失败，请重试。</p>}
   </section>
 const track=<div className="scheduled-track" role="progressbar" aria-label="当前班次进度" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.min(30,Math.floor((now-slot.start)/60000))}>
  <div className="scheduled-track-focus"/><div className="scheduled-track-rest"/><span className="scheduled-track-marker" aria-hidden="true" style={{'--track-position':`${100*(now-slot.start)/(slot.end-slot.start)}%`}}/>
 </div>
 if(!visible)return null
 return <>
  {clockContainer&&createPortal(<div className={`scheduled-clock ${slot.focus?'is-focus':'is-rest'}`}>
   <output role="timer" aria-label="当前班次剩余时间" aria-live="off">{remaining}</output>
   <div className="scheduled-clock-meta"><span>{slot.focus?'专注':'短休息'} · {clockLabel(slot.focus?slot.start:slot.focusEnd)}–{clockLabel(slot.focus?slot.focusEnd:slot.end)}</span><time>{clockLabel(now)}</time></div>
  </div>,clockContainer)}
  {stateContainer&&createPortal(<div className="focus-dashboard-inputs">
   {!fullscreen&&<div className="focus-dashboard-intention">
    <label htmlFor="scheduled-goal">{aboard&&!slot.focus?'下一班意图':'专注意图'}</label>
    {intentFields}
    {!model.leg&&goalHistory.length>0&&<div className="scheduled-goal-trail" aria-label="意图变化">{trail.join(' → ')}</div>}
   </div>}
   <FocusHeaderRatings label={ratingLabel} value={ratingValue} onChange={model.leg&&!pending?undefined:changeRating}/>
  </div>,stateContainer)}
  {controlsContainer&&createPortal(<div className="scheduled-actions">
   <span className={`scheduled-status ${aboard?'is-aboard':''}`} role="status">{rideStatus}</span>
   <div className="scheduled-action-buttons">
    {rideButton}
    <button type="button" className="secondary pomodoro-focus-entry" onClick={openFullscreen}><Maximize size={16} aria-hidden="true"/>进入全屏</button>
   </div>
  </div>,controlsContainer)}
  {intentContainer&&createPortal(<section className="card scheduled-card" aria-labelledby="scheduled-title">
   <div className="card-title"><div className="scheduled-title">{onExpandTodos&&<button type="button" className="icon-btn focus-todo-collapse" title="展开当日待办" aria-label="展开当日待办" onClick={onExpandTodos}><PanelLeftOpen size={17}/></button>}<h2 id="scheduled-title">自动发车</h2></div><span>25 分钟专注 · 5 分钟短休</span></div>
   {aboard&&slot.focus&&model.leg&&<CurrentFocusIntent categories={categories} intent={{
    status:'专注中',goal:trail.join(' → ')||'番茄计时',categoryId:model.leg.categoryId,
    time:clockLabel(model.leg.startedAt),elapsedMinutes:Math.max(0,Math.floor((now-model.leg.startedAt)/60000)),
   }}/>}
   <div className="scheduled-current">
    <div className="scheduled-current-heading"><div><span>当前班次</span><strong>{clockLabel(slot.start)} – {clockLabel(slot.end)}</strong></div><span className={`scheduled-phase ${slot.focus?'is-focus':'is-rest'}`}>{slot.focus?'🍅 专注中':'短休息中'}</span></div>
    {!fullscreen&&<PixelTrainScene slot={slot}/>}
    {track}
    <div className="scheduled-track-labels"><span>{clockLabel(slot.start)}</span><span>{clockLabel(slot.focusEnd)}</span><span>{clockLabel(slot.end)}</span></div>
   </div>
   {!fullscreen&&confirmationPanel}
   {!fullscreen&&followUpPanel}
   {message&&<p className="scheduled-message" role="status">{message}</p>}
   {completedIntents.length>0&&<div className="scheduled-completed"><h3>今日专注意图</h3>{completedIntents.map(([id,intent])=><div key={id}><time>{intent.time}</time><span>{intent.goalHistory?.join(' → ')??intent.goal}{hasFocusState(history.attempts?.[id]?.focusState)&&<small className="scheduled-saved-ratings">{history.attempts[id].focusState.energy&&`🔋${history.attempts[id].focusState.energy} `}{history.attempts[id].focusState.mood&&`${moodEmoji(history.attempts[id].focusState.mood)}${history.attempts[id].focusState.mood}`}</small>}</span><span aria-label="已确认">🍅{history.attempts?.[id]?.units===0.5?' ½':''}</span></div>)}</div>}
   <div className="scheduled-upcoming"><h3>接下来发车</h3>{nextDepartures.map(start=><div key={start}><span className="scheduled-next-dot"/><time>{clockLabel(start)}</time><span>专注至 {clockLabel(scheduledSlot(start).focusEnd)}</span></div>)}</div>
  </section>,intentContainer)}
  <dialog ref={fullscreenDialog} className="modal pomodoro-focus-mode scheduled-fullscreen-dialog" aria-label="自动发车全屏"
   onClose={closeFullscreen} onCancel={event=>{event.preventDefault();closeFullscreen()}}>
   <div ref={fullscreenSurface} className="scheduled-fullscreen-display">{fullscreen&&<>
    <button type="button" className="icon-btn pomodoro-focus-exit" title="退出全屏" aria-label="退出全屏" autoFocus onClick={closeFullscreen}><Minimize size={21} aria-hidden="true"/></button>
    <div className="scheduled-fullscreen-tools">
     <div className="scheduled-fullscreen-status"><span className={`scheduled-status ${aboard?'is-aboard':''}`}>{rideStatus}</span>{rideButton}<div className="scheduled-fullscreen-intention">{intentFields}</div></div>
     <div className="scheduled-fullscreen-ratings">{ratingFollowUp&&!pending?followUpPanel:<FocusHeaderRatings label={ratingLabel} value={ratingValue} onChange={model.leg&&!pending?undefined:changeRating}/>}</div>
    </div>
    <div className="scheduled-fullscreen-main">
     <div className="scheduled-fullscreen-heading">
      <span>{clockLabel(slot.start)} – {clockLabel(slot.end)}</span>
      {slot.focus?<p className="scheduled-fullscreen-goal">{trail.join(' → ')||'专注'}</p>:
       <output className="scheduled-fullscreen-rest" role="timer" aria-label="休息剩余时间" aria-live="off">{remaining}</output>}
     </div>
     <div className="scheduled-fullscreen-scene"><PixelTrainScene slot={slot}/>{track}</div>
     {confirmationPanel}
     {message&&<p className="scheduled-message" role="status">{message}</p>}
    </div>
   </>}</div>
  </dialog>
 </>
}
