import {toggleFocusState} from './pomodoro.js'

const MINUTE=60_000

// Anchor to local wall-clock minutes instead of the time the user joins.
export function scheduledSlot(now){
 const date=new Date(now)
 const start=now-((date.getMinutes()%30)*MINUTE+date.getSeconds()*1000+date.getMilliseconds())
 const focusEnd=start+25*MINUTE
 return {start,focusEnd,end:start+30*MINUTE,focus:now<focusEnd}
}

export function scheduledCredit(startedAt,finishedAt){
 const elapsed=finishedAt-startedAt
 return elapsed>=20*MINUTE?1:elapsed>=15*MINUTE?0.5:0
}

export function initialScheduledRide(){
 return {ride:null,leg:null,pending:null,goal:'',categoryId:'',nextGoalHistory:[],previousFocus:null,nextFocusState:{},stopReason:null}
}

const SCHEDULED_VIEW_KEY='time-recording-scheduled-view-v1'
const SCHEDULED_SESSION_KEY='time-recording-scheduled-session-v1'
const SCHEDULED_LOCATION_KEY='time-recording-scheduled-location-v1'

function availableStorage(name){
 try{return globalThis[name]??null}
 catch{return null}
}

function readRaw(storage,key){
 try{return storage?.getItem(key)??null}
 catch{return null}
}

export function scheduledViewSaved(storage){
 const saved=readRaw(storage??availableStorage('sessionStorage'),SCHEDULED_VIEW_KEY)
 if(saved!==null)return saved==='1'
 const status=scheduledSessionStatus(Date.now(),storage)
 return status.aboard||status.pending
}

export function saveScheduledView(active,storage){
 try{(storage??availableStorage('sessionStorage'))?.setItem(SCHEDULED_VIEW_KEY,active?'1':'0')}
 catch{/* The timer remains usable without session storage. */}
}

export function saveScheduledLocation(inFocus,storage){
 try{(storage??availableStorage('sessionStorage'))?.setItem(SCHEDULED_LOCATION_KEY,inFocus?'focus':'home')}
 catch{/* Storage may be unavailable. */}
}

export function scheduledFocusPageSaved(storage){
 const status=scheduledSessionStatus(Date.now(),storage)
 if(!scheduledViewSaved(storage)&&!status.aboard&&!status.pending)return false
 return readRaw(storage??availableStorage('sessionStorage'),SCHEDULED_LOCATION_KEY)!=='home'
}

export function scheduledSessionStatus(now=Date.now(),storage){
 const {model}=restoreScheduledSession(now,storage)
 return {aboard:Boolean(model.ride),pending:Boolean(model.pending)}
}

function decodeScheduledSession(raw){
 const empty={model:initialScheduledRide(),ratingFollowUp:null,cueRun:null}
 try{
  const saved=JSON.parse(raw??'null')
  if(!saved?.model)return empty
  const model={...empty.model,...saved.model}
  if(typeof model.goal!=='string'||!Array.isArray(model.nextGoalHistory)||
   (model.ride&&!Number.isFinite(model.ride.joinedAt))||
   (model.leg&&(!Number.isFinite(model.leg.startedAt)||!Number.isFinite(model.leg.finishedAt)||!Array.isArray(model.leg.goalHistory)))||
   (model.pending&&(!Number.isFinite(model.pending.confirmUntil)||!Array.isArray(model.pending.goalHistory))))return empty
  return {model,ratingFollowUp:saved.ratingFollowUp?{...saved.ratingFollowUp,saving:false}:null,cueRun:saved.cueRun??null}
 }catch{return empty}
}

function sessionRaw(local,legacy){
 return readRaw(local,SCHEDULED_SESSION_KEY)??readRaw(legacy,SCHEDULED_SESSION_KEY)
}

export function restoreScheduledSession(now=Date.now(),storage){
 const saved=decodeScheduledSession(storage?readRaw(storage,SCHEDULED_SESSION_KEY):
  sessionRaw(availableStorage('localStorage'),availableStorage('sessionStorage')))
 return {...saved,model:advanceScheduledRide(saved.model,now)}
}

export function createScheduledSessionStore({local=availableStorage('localStorage'),legacy=availableStorage('sessionStorage'),
 locks=globalThis.navigator?.locks,events=globalThis.window}={}){
 const storage=local??legacy
 let cachedRaw=sessionRaw(local,legacy),cached=decodeScheduledSession(cachedRaw),memory=null
 const listeners=new Set()
 function getSnapshot(){
  const raw=memory??sessionRaw(local,legacy)
  if(raw!==cachedRaw){cachedRaw=raw;cached=decodeScheduledSession(raw)}
  return cached
 }
 function subscribe(listener){
  const changed=event=>{if(event.key===SCHEDULED_SESSION_KEY||event.key===null)listener()}
  listeners.add(listener)
  events?.addEventListener('storage',changed)
  return ()=>{listeners.delete(listener);events?.removeEventListener('storage',changed)}
 }
 function transact(update){
  const apply=()=>{
   const current=getSnapshot()
   const next=update(current)
   const needsMigration=local&&readRaw(local,SCHEDULED_SESSION_KEY)===null&&readRaw(legacy,SCHEDULED_SESSION_KEY)!==null
   if(next===current&&!needsMigration)return current
   const raw=JSON.stringify(next)
   if(raw!==cachedRaw||needsMigration){
    try{
     if(storage){storage.setItem(SCHEDULED_SESSION_KEY,raw);memory=null}
     else memory=raw
    }catch{memory=raw}
    if(local&&memory===null)try{legacy?.removeItem(SCHEDULED_SESSION_KEY)}catch{/* The shared copy takes precedence. */}
    cachedRaw=raw;cached=next
    for(const listener of listeners)listener()
   }
   return next
  }
  return locks&&local?locks.request(SCHEDULED_SESSION_KEY,apply):Promise.resolve().then(apply)
 }
 return {getSnapshot,subscribe,transact}
}

export function scheduledGoalTrail(history,goal){
 const text=goal.trim()
 return text&&history.at(-1)!==text?[...history,text]:history
}

function completedLeg(leg,finishedAt,requiresPresence=false){
 const units=scheduledCredit(leg.startedAt,finishedAt)
 const goalHistory=scheduledGoalTrail(leg.goalHistory,leg.goal)
 return requiresPresence||Math.floor(finishedAt/MINUTE)>Math.floor(leg.startedAt/MINUTE)?{...leg,goal:goalHistory.at(-1)??'',goalHistory,finishedAt,units}:null
}

function preferCompletedLeg(pending,completed){
 if(!completed)return pending
 if(!pending||pending.id!==completed.id||completed.units>pending.units||
  (completed.units===pending.units&&completed.finishedAt-completed.startedAt>pending.finishedAt-pending.startedAt))return completed
 return pending
}

export function advanceScheduledRide(model,now){
 const slot=scheduledSlot(now)
 let {ride,leg,pending,nextGoalHistory,previousFocus,nextFocusState,stopReason}=model
 if(pending&&now>=pending.confirmUntil){
  if(ride&&ride.joinedAt<pending.confirmUntil&&!pending.presenceConfirmed){
   ride=null
   stopReason='missedConfirmation'
  }
  pending=null
 }
 if(leg&&now>=leg.finishedAt){
  if(now<leg.confirmUntil){
   const completed=completedLeg(leg,leg.finishedAt,Boolean(ride))
   // Reboarding within the same departure must not discard an eligible earlier interval.
   pending=preferCompletedLeg(pending,completed)
  }else if(ride&&ride.joinedAt<leg.confirmUntil){
   ride=null
   stopReason='missedConfirmation'
  }
  previousFocus=previousScheduledFocus(leg)
  leg=null
 }
 if(ride&&slot.focus&&!leg){
  const startedAt=Math.max(slot.start,ride.joinedAt)
  leg={id:`scheduled-${slot.start}`,startedAt,finishedAt:slot.focusEnd,
   availableAt:slot.focusEnd,confirmUntil:slot.end,goal:model.goal,goalHistory:nextGoalHistory,categoryId:model.categoryId,focusStateBefore:nextFocusState}
  nextGoalHistory=[]
  nextFocusState={}
 }
 return ride===model.ride&&leg===model.leg&&pending===model.pending?model:{...model,ride,leg,pending,nextGoalHistory,previousFocus,nextFocusState,stopReason}
}

export function boardScheduledRide(model,now){
 const current=advanceScheduledRide(model,now)
 return advanceScheduledRide({...current,ride:{joinedAt:now},stopReason:null},now)
}

export function confirmScheduledPresence(model,id,now){
 const current=advanceScheduledRide(model,now)
 const pending=current.pending
 if(pending?.id!==id||now<pending.availableAt||now>=pending.confirmUntil)return current
 return {...current,pending:{...pending,presenceConfirmed:true}}
}

export function updateScheduledRating(model,metric,level,now){
 const current=advanceScheduledRide(model,now)
 if(current.pending)return {...current,pending:{...current.pending,focusState:toggleFocusState(current.pending.focusState,metric,level)}}
 if(current.leg)return current
 return {...current,nextFocusState:toggleFocusState(current.nextFocusState,metric,level)}
}

export function updateScheduledGoal(model,goal,now){
 const current=advanceScheduledRide(model,now)
 return {...current,goal,leg:current.leg?{...current.leg,goal}:null}
}

export function confirmScheduledGoal(model,now){
 const current=advanceScheduledRide(model,now)
 if(current.leg)return {...current,leg:{...current.leg,goalHistory:scheduledGoalTrail(current.leg.goalHistory,current.goal)}}
 return {...current,nextGoalHistory:scheduledGoalTrail(current.nextGoalHistory,current.goal)}
}

export function updateScheduledCategory(model,categoryId,now){
 const current=advanceScheduledRide(model,now)
 return {...current,categoryId,leg:current.leg?{...current.leg,categoryId}:null}
}

function previousScheduledFocus(leg){
 return {goal:scheduledGoalTrail(leg.goalHistory,leg.goal).at(-1)??'',categoryId:leg.categoryId}
}

export function leaveScheduledRide(model,now){
 const current=advanceScheduledRide(model,now)
 const pending=current.leg?preferCompletedLeg(current.pending,completedLeg(current.leg,now)):current.pending
 const previousFocus=current.leg&&now-current.leg.startedAt>=30_000?previousScheduledFocus(current.leg):current.previousFocus
 return {...current,ride:null,leg:null,pending,previousFocus,stopReason:null}
}
