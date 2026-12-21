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

export function scheduledViewSaved(storage){
 try{return (storage??globalThis.sessionStorage)?.getItem(SCHEDULED_VIEW_KEY)==='1'}
 catch{return false}
}

export function saveScheduledView(active,storage){
 try{
  const target=storage??globalThis.sessionStorage
  if(active)target?.setItem(SCHEDULED_VIEW_KEY,'1')
  else target?.removeItem(SCHEDULED_VIEW_KEY)
 }catch{/* The timer remains usable without session storage. */}
}

export function saveScheduledLocation(inFocus,storage){
 try{(storage??globalThis.sessionStorage)?.setItem(SCHEDULED_LOCATION_KEY,inFocus?'focus':'home')}
 catch{/* Storage may be unavailable. */}
}

export function scheduledFocusPageSaved(storage){
 const status=scheduledSessionStatus(Date.now(),storage)
 if(!scheduledViewSaved(storage)&&!status.aboard&&!status.pending)return false
 try{return (storage??globalThis.sessionStorage)?.getItem(SCHEDULED_LOCATION_KEY)!=='home'}
 catch{return false}
}

export function scheduledSessionStatus(now=Date.now(),storage){
 const {model}=restoreScheduledSession(now,storage)
 return {aboard:Boolean(model.ride),pending:Boolean(model.pending)}
}

export function restoreScheduledSession(now=Date.now(),storage){
 const empty={model:initialScheduledRide(),ratingFollowUp:null,cueRun:null}
 try{
  const saved=JSON.parse((storage??globalThis.sessionStorage)?.getItem(SCHEDULED_SESSION_KEY)??'null')
  if(!saved?.model)return empty
  const model={...empty.model,...saved.model}
  if(typeof model.goal!=='string'||!Array.isArray(model.nextGoalHistory)||
   (model.ride&&!Number.isFinite(model.ride.joinedAt))||
   (model.leg&&(!Number.isFinite(model.leg.startedAt)||!Number.isFinite(model.leg.finishedAt)||!Array.isArray(model.leg.goalHistory)))||
   (model.pending&&(!Number.isFinite(model.pending.confirmUntil)||!Array.isArray(model.pending.goalHistory))))return empty
  return {model:advanceScheduledRide(model,now),
   ratingFollowUp:saved.ratingFollowUp?{...saved.ratingFollowUp,saving:false}:null,
   cueRun:saved.cueRun??null}
 }catch{return empty}
}

export function saveScheduledSession(session,storage){
 try{(storage??globalThis.sessionStorage)?.setItem(SCHEDULED_SESSION_KEY,JSON.stringify(session))}
 catch{/* The timer remains usable without session storage. */}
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
