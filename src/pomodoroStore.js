import {hasFocusState,initialPomodoro,POMODORO_CONFIRM_MS,readPomodoro,readPomodoroHistory,savePomodoroHistory,scheduledFocusHistory,settlePomodoro,updatePomodoro} from './pomodoro.js'
import {duePomodoroCue,playPomodoroCue} from './pomodoroAudio.js'

export const POMODORO_TIMER_KEY='time-recording-pomodoro-shared-v1'
export const POMODORO_HISTORY_EVENT='time-recording-pomodoro-history-change'
const LEGACY_KEY='time-recording-pomodoro-v1'

function availableStorage(name){
 try{return window[name]}
 catch{return null}
}

function storedValue(storage,key){
 try{return storage?.getItem(key)??null}
 catch{return null}
}

function parse(value){
 try{return JSON.parse(value)}
 catch{return null}
}

function newRun(timer,id){
 return {id,phase:timer.phase,deadline:timer.deadline,startedAt:timer.deadline-timer.remainingMs,warningPlayed:false,finishPlayed:false}
}

export function createPomodoroStore({local=availableStorage('localStorage'),session=availableStorage('sessionStorage'),
 locks=globalThis.navigator?.locks,events=globalThis.window,clock=Date.now}={}){
 const storage=locks&&local?local:session
 const empty={timer:initialPomodoro(),run:null,revision:0}
 const listeners=new Set()
 let cached=empty,cachedRaw=null,memory=null,historyFailed=false

 function getSnapshot(){
  const raw=memory??storedValue(storage,POMODORO_TIMER_KEY)
  if(raw!==cachedRaw){
   const value=parse(raw)
   cached=value?.timer?{...value,timer:readPomodoro(value.timer)}:empty
   cachedRaw=raw
  }
  return cached
 }

 function subscribe(listener){
  const onStorage=event=>{
   if(event.key===POMODORO_TIMER_KEY||event.key===null)listener()
  }
  listeners.add(listener)
  events?.addEventListener('storage',onStorage)
  return ()=>{
   events?.removeEventListener('storage',onStorage)
   listeners.delete(listener)
  }
 }

 function write(snapshot){
  const raw=JSON.stringify(snapshot)
  try{
   if(!storage)memory=raw
   else{storage.setItem(POMODORO_TIMER_KEY,raw);memory=null}
  }catch{memory=raw}
  cachedRaw=raw
  cached=snapshot
  for(const listener of listeners)listener()
 }

 function saveHistory(timer){
  if(!timer.completedFocusId&&!timer.legacyCompleted&&!timer.lastFocusAttempt&&!timer.lastIntent)return
  let changed=false
  const failed=historyFailed
  try{changed=savePomodoroHistory(local,timer);historyFailed=false}
  catch{historyFailed=true}
  if(changed||failed!==historyFailed)events?.dispatchEvent(new Event(POMODORO_HISTORY_EVENT))
 }

 function migrate(){
  const legacy=parse(storedValue(session,LEGACY_KEY))
  if(!legacy)return getSnapshot()
  let current=getSnapshot()
  if(current===empty){
   const timer=readPomodoro(legacy)
   // A previously active round already in its last minute may have played the warning.
   let run=null
   if(timer.pendingFocus){
    run={id:timer.pendingFocus.id,phase:'focus',deadline:timer.pendingFocus.finishedAt,warningPlayed:true,finishPlayed:true}
   }else if(timer.deadline!==null){
    run=newRun(timer,timer.focusId??`legacy-${timer.deadline}`)
    run.warningPlayed=duePomodoroCue(run,clock())==='warningPlayed'
   }
   if(run||timer.completed||timer.lastFinished||timer.phase!=='focus'){
    current={timer,run,revision:0}
    write(current)
   }
  }
  try{session?.removeItem(LEGACY_KEY)}catch{/* A shared timer already takes precedence. */}
  return current
 }

 function transact({action,revision,runId,audioContext,recordFocus}={}){
  const apply=()=>{
   const current=migrate()
   const now=clock()
   const applies=action&&(action.type!=='setFocusState'||current.timer.pendingFocus)&&
    ((action.type==='abandon'||action.type==='setFocusState')
    ? current.run?.id===runId&&(current.timer.deadline!==null||current.timer.pendingFocus)
    : (action.type==='confirm'||action.type==='extend')&&action.focusId
     ? current.timer.pendingFocus?.id===action.focusId&&
       (action.finishedAt===undefined||current.timer.pendingFocus.finishedAt===action.finishedAt)
     : action.type==='saveConfirmedFocusState'||current.revision===revision)
   let timer=applies?updatePomodoro(current.timer,action,now):settlePomodoro(current.timer,now)
   if(recordFocus&&timer.completed>current.timer.completed){
    const focus=settlePomodoro(current.timer,now)
    timer={...timer,recordResult:recordFocus({...focus.pendingFocus,confirmedAt:timer.completedFocusAt,
     ...(focus.extension?{extensionFrom:focus.extension.confirmedAt}:{})},focus.goal,focus.categoryId)}
   }
   let run=current.run
   if(applies&&timer!==current.timer){
    if(action.type==='start'&&timer.deadline!==null)run=newRun(timer,action.focusId)
    if(action.type==='extend'&&timer.deadline!==null)run=newRun(timer,`${timer.focusId}:extension`)
    if(action.type==='abandon')run=null
   }
   // Keep the last run after settlement so an audio-enabled tab can claim the end chime.
   const confirmDeadline=timer.pendingFocus?timer.pendingFocus.finishedAt+POMODORO_CONFIRM_MS:null
   const cue=audioContext?.state==='running'?duePomodoroCue(run,now,confirmDeadline):null
   if(cue==='countdown')run={...run,lastCountdownAt:now}
   else if(cue==='confirmWarning')run={...run,lastConfirmWarningAt:now}
   else if(cue==='warningPlayed')run={...run,warningPlayed:true,warningPlayedAt:now}
   else if(cue==='finishPlayed')run={...run,finishPlayed:true,finishPlayedAt:now}
   else if(cue)run={...run,[cue]:true}
   // Persist the round first so a later tab can repair a history write interrupted by tab closure.
   if(timer.completedFocusId!==current.timer.completedFocusId||timer.lastFocusAttempt!==current.timer.lastFocusAttempt||timer.lastIntent!==current.timer.lastIntent)saveHistory(current.timer)
   if(timer!==current.timer||run!==current.run){
    write({timer,run,revision:current.revision+Number(timer!==current.timer)})
   }
   saveHistory(timer)
   if(cue&&(!locks||!local||memory===null)){
    try{playPomodoroCue(audioContext,run.phase,cue)}catch{/* The visual timer still completes. */}
   }
  }
  return locks&&local?locks.request(POMODORO_TIMER_KEY,apply):Promise.resolve().then(apply)
 }

 function confirmScheduledFocus(session,recordFocus){
  const apply=()=>{
   // A departure has a stable ID across tabs; confirming the same train twice does not add records.
   const previous=local?readPomodoroHistory(local):undefined
   if(previous?.sessions?.[session.id]&&previous.attempts?.[session.id]?.status==='confirmed')return
   const goal=session.goalHistory?.join(' → ')||session.goal
   recordFocus({...session,confirmedAt:session.finishedAt},goal,session.categoryId)
   if(!session.units)return
   saveHistory(scheduledFocusHistory(session))
   if(historyFailed)throw new Error('番茄记录保存失败')
  }
  return locks&&local?locks.request(POMODORO_TIMER_KEY,apply):Promise.resolve().then(apply)
 }

 function saveScheduledRatings(id,focusState){
  const apply=()=>{
   const detail=local?readPomodoroHistory(local)?.attempts?.[id]:undefined
   if(detail?.status!=='confirmed'||!hasFocusState(focusState))throw new Error('番茄状态不可保存')
   saveHistory({lastFocusAttempt:{id,...detail,focusState,focusStateUpdatedAt:Math.max(clock(),(detail.focusStateUpdatedAt??0)+1)}})
   if(historyFailed)throw new Error('番茄状态保存失败')
  }
  return locks&&local?locks.request(POMODORO_TIMER_KEY,apply):Promise.resolve().then(apply)
 }

 return {getSnapshot,subscribe,transact,confirmScheduledFocus,saveScheduledRatings,historyFailed:()=>historyFailed}
}
