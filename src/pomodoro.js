import {calendarClock,calendarDate} from './historyCalendar.js'

export const POMODORO_PHASES={
 focus:{label:'专注',minutes:25},
 shortBreak:{label:'短休息',minutes:5},
 longBreak:{label:'长休息',minutes:15},
}

export const POMODORO_CONFIRM_MS=5*60_000
export const POMODORO_EXTENSION_MS=15*60_000
export const POMODORO_GOAL_LIMIT=120
export const POMODORO_GOAL_OUTCOMES={
 diverged:{label:'😅 做别的去了',allowsNote:true},
 progressed:{label:'🌱 有进展，继续加油'},
 completed:{label:'🎉 完成目标！'},
 completedMore:{label:'✨ 完成目标！并且…',allowsNote:true},
}
export const POMODORO_GOAL_NOTE_LIMIT=160
export const POMODORO_STATE_LEVELS=10
export function moodEmoji(score){
 if(!Number.isFinite(score))return '😊'
 if(score<3)return '😰'
 if(score<7)return '🙂'
 return '🥳'
}
const FOCUS_ROUNDS_FOR_LONG_BREAK=4
const FOCUS_STREAK_GAP_MS=10*60_000
const MIN_ABANDONED_FOCUS_MS=3*60_000
const EARLY_ABANDON_MS=30_000

const duration=phase=>POMODORO_PHASES[phase].minutes*60_000
const cleanGoal=value=>typeof value==='string'?value.trim().slice(0,POMODORO_GOAL_LIMIT):''
const validStateLevel=level=>Number.isInteger(level)&&level>=1&&level<=POMODORO_STATE_LEVELS
const validFocusState=value=>value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.entries(value).every(([key,level])=>(key==='energy'||key==='mood')&&validStateLevel(level))
export const hasFocusState=value=>Boolean(value?.energy||value?.mood)
export function toggleFocusState(value,metric,level){
 const {[metric]:previous,...rest}=value??{}
 return previous===level?rest:{...rest,[metric]:level}
}
const freshPhase=(timer,phase)=>({...timer,phase,remainingMs:duration(phase),deadline:null,focusId:null,pendingFocus:null,lastFinished:null,extension:null,
 recordResult:null,earnedLongBreak:phase==='longBreak'&&timer.earnedLongBreak===true})
const discardFocus=({focusState:_focusState,focusStateBefore:_focusStateBefore,...timer})=>
 ({...freshPhase(timer,'focus'),focusStreak:0,goal:'',categoryId:''})
const focusWindow=timer=>timer.pendingFocus??{
 id:timer.focusId??`previous-${timer.deadline}-${timer.remainingMs}`,
 finishedAt:timer.deadline,
 startedAt:timer.extension?.startedAt??timer.deadline-timer.remainingMs,
}

function focusClockAt(timestamp){
 const date=new Date(timestamp)
 return {date:calendarDate(date),time:calendarClock(date.getHours()*60+date.getMinutes())}
}

function focusDetail({startedAt,finishedAt},status,end=finishedAt){
 const start=Number.isFinite(startedAt)?startedAt:finishedAt-duration('focus')
 return {...focusClockAt(end),start:focusClockAt(start),status}
}

function endFocusAttempt(timer,next,status,now,focusState=timer.focusState){
 const {focusState:_focusState,focusStateBefore:_focusStateBefore,...ended}={
  ...next,previousGoal:timer.goal,previousCategoryId:timer.categoryId,
 }
 const {focusStateBefore}=timer
 const window=focusWindow(timer)
 const {id,finishedAt,startedAt}=window
 const end=status==='confirmed'?now:Math.min(now,finishedAt)
 if(status==='abandoned'&&end-(startedAt??finishedAt-duration('focus'))<=MIN_ABANDONED_FOCUS_MS)return ended
 return {...ended,lastFocusAttempt:{id,...focusDetail(window,status,end),
  ...(hasFocusState(focusStateBefore)?{focusStateBefore}:{}),...(hasFocusState(focusState)?{focusState}:{})}}
}

export function isEarlyFocusAbandon(timer,at){
 if(timer.phase!=='focus'||timer.extension||timer.deadline===null&&!timer.pendingFocus)return false
 const window=focusWindow(timer)
 const startedAt=window.startedAt??window.finishedAt-duration('focus')
 return at>=startedAt&&at-startedAt<EARLY_ABANDON_MS
}

function abandonedFocus(timer,now,focusState,requestedAt){
 if(timer.extension)return finishExtension(timer,now)
 const decisionAt=Number.isFinite(requestedAt)&&requestedAt<=now?requestedAt:now
 if(isEarlyFocusAbandon(timer,decisionAt)){
  const next=discardFocus(timer)
  if(next.lastIntent?.id===focusWindow(timer).id){
   const {lastIntent:_discarded,...rest}=next
   return rest
  }
  return next
 }
 return endFocusAttempt(timer,discardFocus(timer),'abandoned',now,validFocusState(focusState)?focusState:timer.focusState)
}

const expiredFocus=timer=>timer.extension?finishExtension(timer,focusWindow(timer).finishedAt):
 endFocusAttempt(timer,{...discardFocus(timer),lastFinished:'expired'},'unconfirmed',focusWindow(timer).finishedAt)

function finishExtension(timer,now){
 const {focusState:_focusState,focusStateBefore:_focusStateBefore,...finished}=timer
 const longBreak=timer.focusStreak>=FOCUS_ROUNDS_FOR_LONG_BREAK
 return {...freshPhase(finished,longBreak?'longBreak':'shortBreak'),goal:'',categoryId:'',
  earnedLongBreak:longBreak,streakAnchorAt:now,lastFinished:'extensionEnded'}
}

function cleanGoalOutcome(value){
 if(!value||!Object.hasOwn(POMODORO_GOAL_OUTCOMES,value.status))return undefined
 const note=POMODORO_GOAL_OUTCOMES[value.status].allowsNote&&typeof value.note==='string'
  ?value.note.trim().slice(0,POMODORO_GOAL_NOTE_LIMIT):''
 return note?{status:value.status,note}:{status:value.status}
}

function confirmFocus(timer,now,result){
 const credit=timer.extension ? 0.5 : 1
 const completed=timer.completed+credit
 const focusStreak=timer.focusStreak+credit
 const longBreak=focusStreak>=FOCUS_ROUNDS_FOR_LONG_BREAK
 const phase=longBreak?'longBreak':'shortBreak'
 const confirmed=endFocusAttempt(timer,{...freshPhase(timer,phase),completed,focusStreak,earnedLongBreak:longBreak,
  completedFocusId:timer.pendingFocus.id,completedFocusAt:now,streakAnchorAt:now,goal:'',categoryId:'',lastFinished:'focus'},'confirmed',now)
 const goalOutcome=timer.goal&&(cleanGoalOutcome(result)??(timer.extension&&timer.lastFocusAttempt?.goalOutcome))
 const lastFocusAttempt={
  ...confirmed.lastFocusAttempt,
  ...(goalOutcome?{goalOutcome}:{}),
  ...(timer.extension?{units:1.5}:{}),
 }
 return {...confirmed,lastFocusAttempt}
}

function extendFocus(timer,now,goalOutcome){
 const confirmed=confirmFocus(timer,now,goalOutcome)
 return {...confirmed,phase:'focus',deadline:now+POMODORO_EXTENSION_MS,remainingMs:POMODORO_EXTENSION_MS,
  focusId:timer.pendingFocus.id,extension:{startedAt:timer.pendingFocus.startedAt??timer.pendingFocus.finishedAt-duration('focus'),confirmedAt:now},
  focusStateBefore:timer.focusStateBefore,goal:timer.goal,categoryId:timer.categoryId,earnedLongBreak:false,lastFinished:null}
}

export function initialPomodoro(){
 return freshPhase({completed:0,focusStreak:0,completedFocusId:null,goal:'',previousGoal:'',categoryId:''},'focus')
}

export const pomodoroRemaining=(timer,now)=>timer.deadline===null?timer.remainingMs:Math.max(0,timer.deadline-now)

function settlePhase(timer,now){
 if(timer.pendingFocus&&now>=timer.pendingFocus.finishedAt+POMODORO_CONFIRM_MS)return expiredFocus(timer)
 if(timer.deadline===null||timer.deadline>now)return timer
 if(timer.phase!=='focus')return {...freshPhase(timer,'focus'),lastFinished:timer.phase}
 if(now>=timer.deadline+POMODORO_CONFIRM_MS)return expiredFocus(timer)
 return {...freshPhase(timer,'focus'),extension:timer.extension??null,pendingFocus:focusWindow(timer)}
}

export function pomodoroStreakExpiresAt(timer){
 const focusInProgress=timer.phase==='focus'&&(timer.deadline!==null||timer.pendingFocus)
 const anchor=timer.streakAnchorAt??timer.completedFocusAt
 return timer.focusStreak>0&&!focusInProgress&&Number.isFinite(anchor)
  ?anchor+FOCUS_STREAK_GAP_MS
  :null
}

export function pomodoroRoundCount(timer,now){
 const expiresAt=pomodoroStreakExpiresAt(timer)
 return expiresAt!==null&&now>=expiresAt?0:timer.focusStreak
}

function expireFocusStreak(timer,now){
 const expiresAt=pomodoroStreakExpiresAt(timer)
 return expiresAt!==null&&now>=expiresAt?{...timer,focusStreak:0,earnedLongBreak:false}:timer
}

export function settlePomodoro(timer,now){
 return expireFocusStreak(settlePhase(timer,now),now)
}

export function readPomodoro(value){
 if(!value||!Object.hasOwn(POMODORO_PHASES,value.phase)||
  !Number.isSafeInteger(value.remainingMs)||value.remainingMs<=0||value.remainingMs>duration(value.phase)||
  !(value.deadline===null||Number.isSafeInteger(value.deadline)&&value.deadline>0)||
  typeof value.completed!=='number'||!Number.isSafeInteger(value.completed*2)||value.completed<0||
  !(value.lastFinished===null||value.lastFinished==='expired'||value.lastFinished==='extensionEnded'||Object.hasOwn(POMODORO_PHASES,value.lastFinished)))return initialPomodoro()
 const hasStreak=typeof value.focusStreak==='number'&&Number.isSafeInteger(value.focusStreak*2)&&value.focusStreak>=0&&value.focusStreak<=value.completed
 let timer=Object.hasOwn(value,'completedFocusId')?value:{
  ...value,
  legacyCompleted:value.completed,
  completedFocusId:null,
  focusId:value.phase==='focus'&&value.deadline!==null?`previous-${value.deadline}-${value.remainingMs}`:null,
 }
 const goal=cleanGoal(timer.goal)
 const previousGoal=cleanGoal(timer.previousGoal)
 const categoryId=typeof timer.categoryId==='string'?timer.categoryId:''
 if(timer.goal!==goal||timer.previousGoal!==previousGoal||timer.categoryId!==categoryId)timer={...timer,goal,previousGoal,categoryId}
 if(timer.focusState!==undefined&&!validFocusState(timer.focusState)){
  const {focusState:_invalidState,...sanitized}=timer
  timer=sanitized
 }
 if(timer.focusStateBefore!==undefined&&!validFocusState(timer.focusStateBefore)){
  const {focusStateBefore:_invalidState,...sanitized}=timer
  timer=sanitized
 }
 if(!hasStreak){
  timer={...timer,focusStreak:0}
  if(timer.phase==='longBreak'&&timer.deadline===null){
   return {...freshPhase(timer,'shortBreak'),lastFinished:timer.lastFinished}
  }
 }
 // Older timers cleared the streak when the fourth focus earned a long break.
 const legacyEarnedBreak=timer.phase==='longBreak'&&timer.completed>=FOCUS_ROUNDS_FOR_LONG_BREAK&&
  timer.focusStreak===0&&timer.earnedLongBreak!==false
 if(legacyEarnedBreak)timer={...timer,focusStreak:FOCUS_ROUNDS_FOR_LONG_BREAK}
 const earnedLongBreak=timer.phase==='longBreak'&&timer.focusStreak>=FOCUS_ROUNDS_FOR_LONG_BREAK&&
  (legacyEarnedBreak||timer.earnedLongBreak===true)
 if(timer.earnedLongBreak!==earnedLongBreak)timer={...timer,earnedLongBreak}
 const pending=timer.pendingFocus
 if(pending!=null&&(timer.phase!=='focus'||timer.deadline!==null||typeof pending.id!=='string'||!pending.id||
  !Number.isSafeInteger(pending.finishedAt)||pending.finishedAt<=0))return discardFocus(timer)
 if(timer.extension&&(timer.phase!=='focus'||(!pending&&timer.deadline===null)||
  !Number.isSafeInteger(timer.extension.startedAt)||!Number.isSafeInteger(timer.extension.confirmedAt)||
  timer.extension.startedAt>=timer.extension.confirmedAt||
  (pending?.finishedAt??timer.deadline)!==timer.extension.confirmedAt+POMODORO_EXTENSION_MS))return discardFocus(timer)
 if(timer.deadline===null&&timer.remainingMs<duration(timer.phase)){
  return timer.phase==='focus'?discardFocus(timer):freshPhase(timer,timer.phase)
 }
 return timer
}

export function restorePomodoro(value,now){
 return settlePomodoro(readPomodoro(value),now)
}

export function updatePomodoro(timer,action,now){
 const settled=settlePhase(timer,now)
 const current=expireFocusStreak(settled,now)
 if(action.type==='saveConfirmedFocusState'){
  const attempt=current.lastFocusAttempt
  if(attempt?.status!=='confirmed'||attempt.id!==action.focusId)return current
  const focusState=action.focusState
  const ratingChanged=validFocusState(focusState)&&
   (attempt.focusState?.energy!==focusState.energy||attempt.focusState?.mood!==focusState.mood)
  const goalOutcome=current.previousGoal?cleanGoalOutcome(action.goalOutcome):undefined
  const outcomeChanged=goalOutcome&&
   (goalOutcome.status!==attempt.goalOutcome?.status||goalOutcome.note!==attempt.goalOutcome?.note)
  if(!ratingChanged&&!outcomeChanged)return current
  return {...current,lastFocusAttempt:{
   ...attempt,
   ...(ratingChanged?{focusState,focusStateUpdatedAt:Math.max(now,(attempt.focusStateUpdatedAt??0)+1)}:{}),
   ...(outcomeChanged?{goalOutcome,goalOutcomeUpdatedAt:Math.max(now,(attempt.goalOutcomeUpdatedAt??0)+1)}:{}),
  }}
 }
 if(action.type==='setFocusState'){
  const {metric,level}=action
  if(!current.pendingFocus||
    (metric!=='energy'&&metric!=='mood')||!validStateLevel(level))return current
  return {...current,focusState:toggleFocusState(current.focusState,metric,level)}
 }
 if(current.pendingFocus){
  if(action.type==='abandon')return abandonedFocus(current,now,action.focusState,action.requestedAt)
  if(action.type==='extend'&&!current.extension)return extendFocus(current,now,action.goalOutcome)
  return action.type==='confirm'?confirmFocus(current,now,action.goalOutcome):current
 }
 if(settled!==timer)return current
 switch(action.type){
  case 'start': {
   if(current.deadline!==null)return current
   const intent=action.intent===true
   if(intent&&!cleanGoal(action.goal))return current
   const phase=intent?freshPhase(current,'focus'):current
   const focusStateBefore=phase.phase==='focus'&&validFocusState(action.focusStateBefore)&&hasFocusState(action.focusStateBefore)
    ?action.focusStateBefore:undefined
   return {
    ...phase,deadline:now+phase.remainingMs,lastFinished:null,
    focusId:phase.phase==='focus'?action.focusId:null,
    goal:phase.phase==='focus'&&action.goal!==undefined?cleanGoal(action.goal):phase.goal,
    categoryId:phase.phase==='focus'&&typeof action.categoryId==='string'?action.categoryId:phase.categoryId,
    ...(focusStateBefore?{focusStateBefore}:{}),
    ...(intent?{lastIntent:{id:action.focusId,...focusClockAt(now),startedAt:now,goal:cleanGoal(action.goal),
     ...(typeof action.categoryId==='string'&&action.categoryId?{categoryId:action.categoryId}:{}),
     ...(focusStateBefore?{focusStateBefore}:{})}}:{}),
   }
  }
  case 'setGoal': {
   if(current.extension)return current
   const goal=cleanGoal(action.goal)
   const categoryId=current.deadline===null&&typeof action.categoryId==='string'?action.categoryId:current.categoryId
   return current.phase==='focus'&&(goal!==current.goal||categoryId!==current.categoryId)?{...current,goal,categoryId}:current
  }
  case 'reusePreviousFocus': {
   if(current.extension||current.phase!=='focus'||(!current.previousGoal&&typeof current.previousCategoryId!=='string'))return current
   const goal=current.previousGoal
   const categoryId=typeof action.categoryId==='string'?action.categoryId:current.categoryId
   return goal===current.goal&&categoryId===current.categoryId?current:{...current,goal,categoryId}
  }
  case 'abandon':
   if(current.deadline===null)return current
   return current.phase==='focus'?abandonedFocus(current,now,action.focusState,action.requestedAt):freshPhase(current,current.phase)
  case 'selectPhase':
   if(current.deadline!==null||!Object.hasOwn(POMODORO_PHASES,action.phase)||action.phase===current.phase||
    (action.phase==='shortBreak'&&current.earnedLongBreak))return current
   return freshPhase(current,action.phase)
  default:
   return current
 }
}

export const POMODORO_HISTORY_PREFIX='time-recording-pomodoro-history-v1:'
const LEGACY_KEY_PREFIX=POMODORO_HISTORY_PREFIX+'previous:'
const FOCUS_KEY_PREFIX=POMODORO_HISTORY_PREFIX+'focus:'
const FOCUS_DAY_PREFIX=POMODORO_HISTORY_PREFIX+'day:'
const FOCUS_ATTEMPT_PREFIX=POMODORO_HISTORY_PREFIX+'attempt:'
const FOCUS_INTENT_PREFIX=POMODORO_HISTORY_PREFIX+'intent:'

export const POMODORO_ARCHIVE_KEY=POMODORO_HISTORY_PREFIX+'archive'

const validHistoryDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&
 Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date
const validHistoryId=id=>typeof id==='string'&&Boolean(id)&&id.length<=200
const attemptStatusRank={unconfirmed:0,abandoned:1,confirmed:2}
const validFocusClock=value=>value&&validHistoryDate(value.date)&&typeof value.time==='string'&&
 /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time)
const validIntent=detail=>validFocusClock(detail)&&Number.isSafeInteger(detail.startedAt)&&detail.startedAt>0&&
 typeof detail.goal==='string'&&Boolean(detail.goal.trim())&&detail.goal.length<=POMODORO_GOAL_LIMIT&&
 (detail.categoryId===undefined||typeof detail.categoryId==='string')&&
 (detail.goalHistory===undefined||Array.isArray(detail.goalHistory)&&detail.goalHistory.length>0&&
  detail.goalHistory.every(goal=>typeof goal==='string'&&Boolean(goal)&&goal===cleanGoal(goal))&&detail.goalHistory.at(-1)===detail.goal)&&
 (detail.focusStateBefore===undefined||validFocusState(detail.focusStateBefore))
const validAttempt=detail=>validFocusClock(detail)&&Object.hasOwn(attemptStatusRank,detail.status)&&
 (detail.start===undefined||validFocusClock(detail.start))&&(detail.focusState===undefined||validFocusState(detail.focusState))&&
 (detail.focusStateBefore===undefined||validFocusState(detail.focusStateBefore))&&
 (detail.units===undefined||detail.status==='confirmed'&&(detail.units===0.5||detail.units===1.5))&&
 (detail.goalCompleted===undefined||detail.status==='confirmed'&&typeof detail.goalCompleted==='boolean')&&
 (detail.goalOutcome===undefined||detail.status==='confirmed'&&Boolean(cleanGoalOutcome(detail.goalOutcome))&&
  (detail.goalOutcome.note===undefined||POMODORO_GOAL_OUTCOMES[detail.goalOutcome.status].allowsNote&&
   typeof detail.goalOutcome.note==='string'&&detail.goalOutcome.note.length<=POMODORO_GOAL_NOTE_LIMIT))&&
 (detail.goalOutcomeUpdatedAt===undefined||Boolean(detail.goalOutcome)&&Number.isSafeInteger(detail.goalOutcomeUpdatedAt)&&detail.goalOutcomeUpdatedAt>0)&&
 (detail.focusStateUpdatedAt===undefined||Number.isSafeInteger(detail.focusStateUpdatedAt)&&detail.focusStateUpdatedAt>0)

export function validatePomodoroHistory(history){
 if(!history||!Number.isSafeInteger(history.previous)||history.previous<0||
  !history.sessions||typeof history.sessions!=='object'||Array.isArray(history.sessions)||
  Object.entries(history.sessions).some(([id,date])=>!validHistoryId(id)||(date!==null&&!validHistoryDate(date)))||
  (history.attempts!==undefined&&(!history.attempts||typeof history.attempts!=='object'||Array.isArray(history.attempts)||
   Object.entries(history.attempts).some(([id,detail])=>!validHistoryId(id)||!validAttempt(detail))))||
  (history.intents!==undefined&&(!history.intents||typeof history.intents!=='object'||Array.isArray(history.intents)||
   Object.entries(history.intents).some(([id,detail])=>!validHistoryId(id)||!validIntent(detail))))){
  throw new Error('番茄历史格式无效。')
 }
 return history
}

export function mergePomodoroHistory(left,right){
 if(!left||!right)return left??right
 const sessions=new Map(Object.entries(left.sessions))
 for(const [id,date] of Object.entries(right.sessions)){
  const known=sessions.get(id)
  sessions.set(id,known&&date?(known<date?known:date):known??date)
 }
 const attempts=new Map(Object.entries(left.attempts??{}))
 for(const [id,detail] of Object.entries(right.attempts??{})){
  const known=attempts.get(id)
  const rank=attemptStatusRank[detail.status]
  const knownRank=attemptStatusRank[known?.status]
  if(!known||rank>knownRank||rank===knownRank&&(detail.units??1)>(known.units??1)){
   attempts.set(id,detail)
  }else if(rank===knownRank&&detail.units===known.units){
   const end=detail.date+detail.time,knownEnd=known.date+known.time
   const start=detail.start?detail.start.date+detail.start.time:''
   const knownStart=known.start?known.start.date+known.start.time:''
   if(end<knownEnd||(end===knownEnd&&start&&(!knownStart||start<knownStart)))attempts.set(id,detail)
   if(end===knownEnd){
    const preferred=attempts.get(id)
    const other=preferred===detail?known:detail
    const merged={...other,...preferred}
    if((other.focusStateUpdatedAt??0)>(preferred.focusStateUpdatedAt??0)){
     merged.focusState=other.focusState
     merged.focusStateUpdatedAt=other.focusStateUpdatedAt
    }
    if((other.goalOutcomeUpdatedAt??0)>(preferred.goalOutcomeUpdatedAt??0)){
     merged.goalOutcome=other.goalOutcome
     merged.goalOutcomeUpdatedAt=other.goalOutcomeUpdatedAt
    }
    attempts.set(id,merged)
   }
  }
 }
 const intents={...left.intents,...right.intents}
 return {previous:Math.max(left.previous,right.previous),sessions:Object.fromEntries(sessions),
  ...(attempts.size?{attempts:Object.fromEntries(attempts)}:{}),...(Object.keys(intents).length?{intents}:{})}
}

export function readPomodoroHistory(storage){
 let previous=0
 const sessions=new Map(),attempts=new Map(),intents=new Map()
 for(let index=0;index<storage.length;index++){
  const key=storage.key(index)
  if(!key?.startsWith(POMODORO_HISTORY_PREFIX))continue
  if(key.startsWith(FOCUS_INTENT_PREFIX)){
   const id=key.slice(FOCUS_INTENT_PREFIX.length)
   try{
    const detail=JSON.parse(storage.getItem(key))
    if(validHistoryId(id)&&validIntent(detail))intents.set(id,detail)
   }catch{/* Ignore an unreadable individual intention. */}
   continue
  }
  if(key.startsWith(FOCUS_ATTEMPT_PREFIX)){
   const id=key.slice(FOCUS_ATTEMPT_PREFIX.length)
   try{
    const detail=JSON.parse(storage.getItem(key))
    if(validHistoryId(id)&&validAttempt(detail))attempts.set(id,detail)
   }catch{/* Ignore an unreadable individual detail. */}
   continue
  }
  if(storage.getItem(key)!=='1')continue
  if(key.startsWith(FOCUS_KEY_PREFIX)){
   const id=key.slice(FOCUS_KEY_PREFIX.length)
   const date=storage.getItem(FOCUS_DAY_PREFIX+id)
   if(id&&id.length<=200)sessions.set(id,/^\d{4}-\d{2}-\d{2}$/.test(date)?date:null)
  }
  if(key.startsWith(LEGACY_KEY_PREFIX)){
   const count=Number(key.slice(LEGACY_KEY_PREFIX.length))
   if(Number.isSafeInteger(count))previous=Math.max(previous,count)
  }
 }
 const archive=storage.getItem(POMODORO_ARCHIVE_KEY)
 const local=previous||sessions.size||attempts.size||intents.size?{previous,sessions:Object.fromEntries(sessions),
  ...(attempts.size?{attempts:Object.fromEntries(attempts)}:{}),
  ...(intents.size?{intents:Object.fromEntries(intents)}:{})}:undefined
 return mergePomodoroHistory(archive?validatePomodoroHistory(JSON.parse(archive)):undefined,local)
}

export function listPomodoroAttempts(history,date,pending){
 const entries=Object.entries(history?.attempts??{}).filter(([,detail])=>detail.date===date)
  .map(([id,detail])=>({...detail,id}))
 if(pending&&!Object.hasOwn(history?.attempts??{},pending.id)){
  const detail=focusDetail(pending,'pending')
  if(detail.date===date)entries.push({...detail,id:pending.id})
 }
 return entries.sort((a,b)=>b.time.localeCompare(a.time)||a.id.localeCompare(b.id))
}

export function scheduledFocusHistory(session){
 const {id,startedAt,finishedAt,goal,goalHistory,categoryId,units,focusStateBefore,focusState}=session
 const detail=focusDetail(session,'confirmed',finishedAt)
 return {completedFocusId:id,completedFocusAt:finishedAt,
  lastFocusAttempt:{id,...detail,...(units===0.5?{units}:{}),
   ...(hasFocusState(focusStateBefore)?{focusStateBefore}:{}),...(hasFocusState(focusState)?{focusState}:{})},
  ...(goal?{lastIntent:{id,...focusClockAt(startedAt),startedAt,goal:cleanGoal(goal),categoryId,
   ...(goalHistory?.length>1?{goalHistory}:{}),...(hasFocusState(focusStateBefore)?{focusStateBefore}:{})}}:{})}
}

export function summarizePomodoroHistory(history){
 const byDate={}
 let total=history?.previous??0
 for(const [id,confirmedDate] of Object.entries(history?.sessions??{})){
  const detail=history.attempts?.[id]
  const units=detail?.units??1
  const date=units===1.5?detail.date:confirmedDate
  total+=units
  if(date)byDate[date]=(byDate[date]??0)+units
 }
 return {total,byDate}
}

export function summarizePomodoroRatings(history,dates){
 const samplesByDate=new Map(dates.map(date=>[date,[]]))
 for(const attempt of Object.values(history?.attempts??{})){
  if(attempt.focusStateBefore) samplesByDate.get(attempt.start?.date??attempt.date)?.push(attempt.focusStateBefore)
  if(attempt.focusState) samplesByDate.get(attempt.date)?.push(attempt.focusState)
 }
 const average=(samples,metric)=>{
  const scores=samples.map(sample=>sample[metric]).filter(validStateLevel)
  return scores.length?scores.reduce((sum,score)=>sum+score,0)/scores.length:null
 }
 const ratings=samples=>({energy:average(samples,'energy'),mood:average(samples,'mood')})
 return {
  byDate:new Map([...samplesByDate].map(([date,samples])=>[date,ratings(samples)])),
  overall:ratings([...samplesByDate.values()].flat()),
 }
}

export function summarizePomodoros(storage){
 return summarizePomodoroHistory(readPomodoroHistory(storage))
}

export function pomodoroHistoryStorageEntries(storage,history){
 const entries=[[POMODORO_ARCHIVE_KEY,history??null]]
 for(let index=0;index<storage.length;index++){
  const key=storage.key(index)
  if(key?.startsWith(POMODORO_HISTORY_PREFIX)&&key!==POMODORO_ARCHIVE_KEY)entries.push([key,null])
 }
 return entries
}

export function savePomodoroHistory(storage,timer){
 let changed=false
 const intent=timer.lastIntent
 // An intention is only archived once the round has been confirmed or has ended.
 if(intent&&validHistoryId(intent.id)&&validIntent(intent)&&
  (timer.completedFocusId===intent.id||timer.focusId!==intent.id&&timer.pendingFocus?.id!==intent.id)){
  const {id,...detail}=intent
  const key=FOCUS_INTENT_PREFIX+id,raw=JSON.stringify(detail)
  if(storage.getItem(key)!==raw){storage.setItem(key,raw);changed=true}
 }
 if(Number.isSafeInteger(timer.legacyCompleted)&&timer.legacyCompleted>0){
  // Older tabs may have inherited the same tally, so use the highest previous tally.
  const key=LEGACY_KEY_PREFIX+timer.legacyCompleted
  if(storage.getItem(key)!=='1'){
   storage.setItem(key,'1')
   changed=true
  }
 }
 if(typeof timer.completedFocusId==='string'&&timer.completedFocusId){
  // Keep the completion marker readable by older tabs. Write its date before the marker.
  const dayKey=FOCUS_DAY_PREFIX+timer.completedFocusId
  const completedAt=new Date(timer.completedFocusAt)
  if(Number.isFinite(timer.completedFocusAt)&&Number.isFinite(completedAt.getTime())&&storage.getItem(dayKey)===null){
   storage.setItem(dayKey,calendarDate(completedAt))
   changed=true
  }
  const key=FOCUS_KEY_PREFIX+timer.completedFocusId
  if(storage.getItem(key)!=='1'){
   storage.setItem(key,'1')
   changed=true
  }
 }
 const attempt=timer.lastFocusAttempt
 if(attempt&&validHistoryId(attempt.id)&&validAttempt(attempt)){
  const {id,...detail}=attempt
  const key=FOCUS_ATTEMPT_PREFIX+id,raw=JSON.stringify(detail)
  if(storage.getItem(key)!==raw){
   storage.setItem(key,raw)
   changed=true
  }
 }
 return changed
}
