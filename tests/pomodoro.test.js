import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizePomodoros,initialPomodoro,POMODORO_CONFIRM_MS,POMODORO_GOAL_LIMIT,pomodoroRemaining,restorePomodoro,savePomodoroHistory,settlePomodoro,updatePomodoro} from '../src/pomodoro.js'
import {duePomodoroCue,playPomodoroCue} from '../src/pomodoroAudio.js'
import {createPomodoroStore,POMODORO_TIMER_KEY} from '../src/pomodoroStore.js'
import {DEFAULT_CATEGORIES} from '../src/categories.js'
import {addPomodoroRecords} from '../src/pomodoroRecords.js'

test('an active timer keeps its deadline until abandoned',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start',focusId:'active'},1000)
 assert.equal(restorePomodoro(started,61_000),started)
 assert.equal(updatePomodoro(started,{type:'start',focusId:'duplicate'},61_000),started)
 assert.equal(pomodoroRemaining(started,61_000),24*60_000)
 const reset=updatePomodoro(started,{type:'abandon'},61_000)
 assert.equal(reset.deadline,null)
 assert.equal(pomodoroRemaining(reset,61_000),25*60_000)
 assert.equal(reset.completed,0)
})

test('restoring a paused session from an older version resets only the unfinished round',()=>{
 const paused={...initialPomodoro(),completed:2,completedFocusId:'already-counted',remainingMs:60_000,focusId:'unfinished'}
 const restored=restorePomodoro(paused,1000)
 assert.equal(restored.deadline,null)
 assert.equal(restored.focusId,null)
 assert.equal(restored.completed,2)
 assert.equal(restored.completedFocusId,'already-counted')
 assert.equal(pomodoroRemaining(restored,1000),25*60_000)
 const started=updatePomodoro(restored,{type:'start',focusId:'next-focus'},1000)
 assert.equal(started.deadline,1000+25*60_000)
 assert.equal(started.focusId,'next-focus')
})

test('an ended focus awaits explicit confirmation and can be restored during the five-minute window',()=>{
 const storage=memoryStorage()
 const started=updatePomodoro(initialPomodoro(),{type:'start',focusId:'restore-focus'},1000)
 const now=started.deadline+60_000
 const pending=restorePomodoro(JSON.parse(JSON.stringify(started)),now)
 assert.equal(pending.completed,0)
 assert.equal(pending.deadline,null)
 assert.deepEqual(pending.pendingFocus,{id:'restore-focus',finishedAt:started.deadline,startedAt:1000})
 assert.equal(savePomodoroHistory(storage,pending),false)
 assert.equal(updatePomodoro(pending,{type:'start'},now),pending)
 const restored=restorePomodoro(JSON.parse(JSON.stringify(pending)),now)
 const confirmed=updatePomodoro(restored,{type:'confirm'},started.deadline+POMODORO_CONFIRM_MS-1)
 assert.equal(confirmed.completed,1)
 assert.equal(confirmed.phase,'shortBreak')
 assert.equal(confirmed.deadline,null)
 assert.equal(pomodoroRemaining(confirmed,now),5*60_000)
 assert.equal(confirmed.pendingFocus,null)
 assert.equal(updatePomodoro(confirmed,{type:'confirm'},now),confirmed)
 assert.equal(savePomodoroHistory(storage,confirmed),true)
 assert.equal(summarizePomodoros(storage).total,1)
})

test('a focus expires at five minutes even after reload or backgrounding',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start',focusId:'expired'},1000)
 const cutoff=started.deadline+POMODORO_CONFIRM_MS
 const pending=settlePomodoro(started,started.deadline)
 assert.equal(settlePomodoro(pending,cutoff-1),pending)
 for(const timer of [started,pending]){
  const expired=updatePomodoro(timer,{type:'confirm'},cutoff)
  assert.equal(expired.lastFinished,'expired')
  assert.equal(expired.pendingFocus,null)
  assert.equal(expired.completed,0)
  assert.equal(savePomodoroHistory(memoryStorage(),expired),false)
  assert.deepEqual(restorePomodoro(JSON.parse(JSON.stringify(timer)),cutoff+1),expired)
  assert.equal(updatePomodoro(expired,{type:'start',focusId:'new'},cutoff+1).focusId,'new')
 }
})

test('four consecutive confirmed rounds earn a 15-minute break even after refreshing between rounds',()=>{
 let timer=initialPomodoro()
 let now=1000
 assert.equal(updatePomodoro(timer,{type:'selectPhase',phase:'longBreak'},now),timer)
 for(let round=1;round<=4;round++){
  const focus=updatePomodoro(timer,{type:'start',focusId:`focus-${round}`},now)
  const pending=settlePomodoro(focus,focus.deadline)
  const rest=updatePomodoro(pending,{type:'confirm'},focus.deadline)
  assert.equal(rest.completed,round)
  assert.equal(rest.deadline,null)
  assert.equal(rest.focusStreak,round%4)
  assert.equal(rest.phase,round===4?'longBreak':'shortBreak')
  const started=updatePomodoro(rest,{type:'start'},focus.deadline)
  assert.equal(started.deadline-focus.deadline,(round===4?15:5)*60_000)
  now=started.deadline
  timer=restorePomodoro(JSON.parse(JSON.stringify(started)),now)
  assert.equal(timer.phase,'focus')
  assert.equal(timer.completed,round)
  assert.equal(timer.focusStreak,round%4)
 }
})

test('a gap of ten minutes resets the long-break streak from the end of focus, even after a late confirmation',()=>{
 const storage=memoryStorage()
 let timer=initialPomodoro()
 let now=1000
 for(let round=1;round<=3;round++){
  const focus=updatePomodoro(timer,{type:'start',focusId:`gap-${round}`},now)
  now=focus.deadline+4*60_000
  const rest=updatePomodoro(focus,{type:'confirm'},now)
  savePomodoroHistory(storage,rest)
  timer=updatePomodoro(rest,{type:'selectPhase',phase:'focus'},now)
 }
 const cutoff=timer.completedFocusAt+10*60_000
 const persisted=JSON.parse(JSON.stringify(timer))
 assert.equal(restorePomodoro(persisted,cutoff-1).focusStreak,3)
 assert.equal(restorePomodoro(persisted,cutoff).focusStreak,0)
 for(const [time,streak,phase] of [[cutoff-1,3,'longBreak'],[cutoff,0,'shortBreak'],[cutoff+1,0,'shortBreak']]){
  const focus=updatePomodoro(persisted,{type:'start',focusId:'gap-next'},time)
  assert.equal(focus.deadline,time+25*60_000)
  assert.equal(focus.completed,3)
  assert.equal(focus.focusStreak,streak)
  const confirmed=updatePomodoro(focus,{type:'confirm'},focus.deadline)
  assert.equal(confirmed.phase,phase)
  assert.equal(confirmed.completed,4)
 }
 assert.equal(summarizePomodoros(storage).total,3)
})

test('abandoning focus or missing its confirmation restarts the streak without losing the total',()=>{
 const timer={...initialPomodoro(),completed:3,focusStreak:3}
 const focus=updatePomodoro(timer,{type:'start',focusId:'interrupted'},1000)
 const pending=settlePomodoro(focus,focus.deadline)
 const confirmDeadline=focus.deadline+POMODORO_CONFIRM_MS
 const interruptions=[
  updatePomodoro(focus,{type:'abandon'},focus.deadline-1),
  updatePomodoro(pending,{type:'abandon'},focus.deadline),
  restorePomodoro(JSON.parse(JSON.stringify(pending)),confirmDeadline),
 ]
 for(const interrupted of interruptions){
  assert.equal(interrupted.completed,3)
  assert.equal(interrupted.focusStreak,0)
  const next=updatePomodoro(interrupted,{type:'start',focusId:'next'},confirmDeadline)
  const rest=updatePomodoro(settlePomodoro(next,next.deadline),{type:'confirm'},next.deadline)
  assert.equal(rest.completed,4)
  assert.equal(rest.focusStreak,1)
  assert.equal(rest.phase,'shortBreak')
 }
})

test('abandoning during focus or during confirmation never counts the round',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start'},1000)
 for(const now of [started.deadline-1,started.deadline,started.deadline+1]){
  const abandoned=updatePomodoro(started,{type:'abandon'},now)
  assert.equal(abandoned.completed,0)
  assert.equal(abandoned.deadline,null)
  assert.equal(abandoned.pendingFocus,null)
  assert.equal(abandoned.phase,'focus')
 }
})

function memoryStorage(){
 const entries=new Map()
 return {
  get length(){return entries.size},
  key:index=>[...entries.keys()][index]??null,
  getItem:key=>entries.get(key)??null,
  setItem:(key,value)=>entries.set(key,value),
  removeItem:key=>entries.delete(key),
 }
}

test('completed focus rounds accumulate across sessions and retrying does not count twice',()=>{
 const storage=memoryStorage()
 const first=updatePomodoro(initialPomodoro(),{type:'start',focusId:'focus-a'},1000)
 const finished=updatePomodoro(settlePomodoro(first,first.deadline),{type:'confirm'},first.deadline)
 assert.equal(savePomodoroHistory(storage,finished),true)
 assert.equal(savePomodoroHistory(storage,restorePomodoro(finished,first.deadline)),false)
 const second=updatePomodoro(initialPomodoro(),{type:'start',focusId:'focus-b'},first.deadline)
 const reset=updatePomodoro(second,{type:'abandon'},second.deadline-1)
 assert.equal(savePomodoroHistory(storage,reset),false)
 const restarted=updatePomodoro(reset,{type:'start',focusId:'focus-c'},second.deadline+1000)
 savePomodoroHistory(storage,updatePomodoro(settlePomodoro(restarted,restarted.deadline),{type:'confirm'},restarted.deadline))
 assert.equal(summarizePomodoros(storage).total,2)
})

test('an existing tab contributes its previous completions and unfinished focus is still counted only once',()=>{
 const storage=memoryStorage()
 const earlier={phase:'focus',remainingMs:25*60_000,deadline:2_000_000,completed:3,lastFinished:null}
 const restored=restorePomodoro(earlier,1_999_999)
 assert.equal(restored.focusStreak,0)
 savePomodoroHistory(storage,restored)
 assert.equal(summarizePomodoros(storage).total,3)
 const pending=restorePomodoro(earlier,2_000_000)
 assert.equal(savePomodoroHistory(storage,pending),false)
 const confirmed=updatePomodoro(pending,{type:'confirm'},2_000_000)
 assert.equal(confirmed.phase,'shortBreak')
 savePomodoroHistory(storage,confirmed)
 savePomodoroHistory(storage,updatePomodoro(settlePomodoro(restored,2_000_000),{type:'confirm'},2_000_000))
 assert.equal(summarizePomodoros(storage).total,4)
})

test('completed breaks never add a tomato',()=>{
 const storage=memoryStorage()
 const rest=updatePomodoro(initialPomodoro(),{type:'selectPhase',phase:'shortBreak'},1000)
 const started=updatePomodoro(rest,{type:'start',focusId:'break'},1000)
 assert.equal(savePomodoroHistory(storage,settlePomodoro(started,started.deadline)),false)
 assert.equal(summarizePomodoros(storage).total,0)
})

test('daily totals use the scheduled local completion date and retain undated history in the lifetime total',()=>{
 const storage=memoryStorage()
 savePomodoroHistory(storage,{legacyCompleted:3,completedFocusId:'older-undated'})
 const beforeMidnight=updatePomodoro(initialPomodoro(),{type:'start',focusId:'before-midnight'},
  new Date(2026,11,5,23,33).getTime())
 const nextDay=new Date(2026,11,6,0,1).getTime()
 savePomodoroHistory(storage,updatePomodoro(settlePomodoro(beforeMidnight,nextDay),{type:'confirm'},nextDay))

 const afterMidnight=updatePomodoro(initialPomodoro(),{type:'start',focusId:'after-midnight'},nextDay)
 const finished=updatePomodoro(settlePomodoro(afterMidnight,afterMidnight.deadline),{type:'confirm'},afterMidnight.deadline)
 savePomodoroHistory(storage,finished)
 assert.equal(savePomodoroHistory(storage,restorePomodoro(finished,afterMidnight.deadline)),false)
 assert.deepEqual(summarizePomodoros(storage),{total:6,byDate:{'2026-12-05':1,'2026-12-06':1}})
})

function audioFixture(){
 const notes=[]
 const context={
  currentTime:10,
  state:'running',
  createOscillator(){
   const oscillator={frequency:{},starts:[],stops:[],connect(node){return node},
    start(time){this.starts.push(time)},stop(time){this.stops.push(time)}}
   notes.push(oscillator)
   return oscillator
  },
  createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}},
 }
 return {context,notes}
}

test('warning, focus finish and rest finish have distinct rhythms',()=>{
 const {context,notes}=audioFixture()
 const run={phase:'focus',deadline:125_000}
 assert.equal(duePomodoroCue(run,64_999),null)
 assert.equal(duePomodoroCue(run,65_000),'warningPlayed')
 assert.equal(duePomodoroCue({...run,warningPlayed:true},65_001),null)
 assert.equal(duePomodoroCue(run,125_000),'finishPlayed')
 assert.equal(duePomodoroCue({...run,finishPlayed:true},125_001),null)
 assert.equal(duePomodoroCue(run,140_000),null)
 playPomodoroCue(context,'focus','warningPlayed')
 playPomodoroCue(context,'focus','finishPlayed')
 assert.deepEqual(notes.map(note=>note.starts[0]),[10,10.27,10.54,10,10.14,10.28])
 assert.deepEqual(notes.map(note=>note.frequency.value),[880,880,880,523.25,659.25,783.99])

 for(const phase of ['shortBreak','longBreak']){
  const rest=audioFixture()
  assert.equal(duePomodoroCue({phase,deadline:125_000},65_000),null)
  assert.equal(duePomodoroCue({phase,deadline:125_000},125_000),'finishPlayed')
  playPomodoroCue(rest.context,phase,'finishPlayed')
  assert.deepEqual(rest.notes.map(note=>note.starts[0]),[10,10.24])
  assert.deepEqual(rest.notes.map(note=>note.frequency.value),[739.99,554.37])
 }
})

function sharedFixture(){
 const local=memoryStorage()
 let time=1000,queue=Promise.resolve()
 const locks={request(name,callback){
  assert.equal(name,POMODORO_TIMER_KEY)
  const next=queue.then(callback)
  queue=next.catch(()=>{})
  return next
 }}
 return {local,at:value=>{time=value},tab:(session=memoryStorage())=>createPomodoroStore({local,session,locks,clock:()=>time})}
}

function sharedAction(tab,action){
 return tab.transact({action,revision:tab.getSnapshot().revision,runId:tab.getSnapshot().run?.id})
}

test('tabs share one deadline, one warning and finish sound, and one confirmation across reloads',async()=>{
 const {local,at,tab}=sharedFixture()
 const first=tab(),second=tab()
 const a=audioFixture(),b=audioFixture()
 await Promise.all([sharedAction(first,{type:'start',focusId:'first'}),sharedAction(second,{type:'start',focusId:'racing'})])
 const running=first.getSnapshot().timer
 assert.equal(running.focusId,'first')
 assert.equal(second.getSnapshot().timer.deadline,running.deadline)
 assert.equal(tab().getSnapshot().timer.deadline,running.deadline)

 at(running.deadline-60_000)
 await Promise.all([first.transact({audioContext:a.context}),second.transact({audioContext:b.context})])
 assert.deepEqual(a.notes.map(note=>note.frequency.value),[880,880,880])
 assert.equal(b.notes.length,0)

 at(running.deadline)
 // A tab without audio can end the phase before another tab plays the sound.
 await first.transact()
 const reloaded=tab()
 await Promise.all([second.transact({audioContext:b.context}),reloaded.transact({audioContext:a.context})])
 assert.deepEqual(b.notes.map(note=>note.frequency.value),[523.25,659.25,783.99])
 assert.equal(a.notes.length,3)
 assert.equal(reloaded.getSnapshot().timer.pendingFocus.id,'first')
 assert.equal(summarizePomodoros(local).total,0)

 await Promise.all([sharedAction(second,{type:'confirm'}),sharedAction(reloaded,{type:'confirm'})])
 assert.equal(first.getSnapshot().timer.completed,1)
 assert.equal(first.getSnapshot().timer.phase,'shortBreak')
 assert.equal(summarizePomodoros(local).total,1)
})

test('an abandoned shared round cannot ring or abandon a newer round from a stale prompt',async()=>{
 const {at,tab}=sharedFixture()
 const first=tab(),second=tab()
 const {context,notes}=audioFixture()
 await sharedAction(first,{type:'start',focusId:'old'})
 const old=second.getSnapshot()
 await sharedAction(second,{type:'abandon'})
 at(old.timer.deadline)
 await first.transact({audioContext:context})
 assert.equal(notes.length,0)
 await sharedAction(first,{type:'start',focusId:'new'})
 await second.transact({action:{type:'abandon'},revision:old.revision,runId:old.run.id})
 assert.equal(second.getSnapshot().timer.focusId,'new')
})

test('an existing timer migrates from session storage after a new tab has opened',async()=>{
 const {tab}=sharedFixture()
 const olderSession=memoryStorage()
 const old=updatePomodoro(initialPomodoro(),{type:'start',focusId:'previous'},1000)
 olderSession.setItem('time-recording-pomodoro-v1',JSON.stringify(old))
 const fresh=tab()
 await fresh.transact()
 await tab(olderSession).transact()
 assert.equal(olderSession.getItem('time-recording-pomodoro-v1'),null)
 assert.equal(fresh.getSnapshot().timer.deadline,old.deadline)
 assert.equal(fresh.getSnapshot().run.id,'previous')
})


test('a focus goal follows the current round across tabs and remains visible for confirmation',async()=>{
 const {at,tab}=sharedFixture()
 const first=tab(),second=tab()
 await sharedAction(first,{type:'setGoal',goal:'  写完报告提纲  '})
 assert.equal(second.getSnapshot().timer.goal,'写完报告提纲')
 await sharedAction(first,{type:'start',focusId:'goal-run'})
 const started=second.getSnapshot().timer
 assert.equal(started.goal,'写完报告提纲')
 await sharedAction(second,{type:'setGoal',goal:'整理参考资料'})
 assert.equal(first.getSnapshot().timer.deadline,started.deadline)
 assert.equal(tab().getSnapshot().timer.goal,'整理参考资料')
 at(started.deadline)
 await first.transact()
 assert.equal(second.getSnapshot().timer.goal,'整理参考资料')
 await sharedAction(second,{type:'setGoal',goal:'已结束的轮次'})
 assert.equal(second.getSnapshot().timer.goal,'整理参考资料')
 await sharedAction(second,{type:'confirm'})
 assert.equal(first.getSnapshot().timer.goal,'')
 assert.equal(first.getSnapshot().timer.completed,1)
})

test('starting can save an edited goal, which is cleared if the round is abandoned or expires',()=>{
 const goal='写'.repeat(POMODORO_GOAL_LIMIT+1)
 const started=updatePomodoro(initialPomodoro(),{type:'start',focusId:'edited',goal},1000)
 assert.equal(started.goal,goal.slice(0,POMODORO_GOAL_LIMIT))
 assert.equal(updatePomodoro(started,{type:'abandon'},1001).goal,'')
 assert.equal(settlePomodoro(started,started.deadline+POMODORO_CONFIRM_MS).goal,'')
 const {goal:_goal,...legacy}=started
 assert.equal(restorePomodoro(legacy,1001).goal,'')
})


test('confirming in two tabs logs the original time range once with the selected category',async()=>{
 const {local,at,tab}=sharedFixture()
 const first=tab(),second=tab()
 const startedAt=new Date(2026,11,6,23,48,32).getTime()
 at(startedAt)
 await sharedAction(first,{type:'start',focusId:'with-category',goal:'写完提纲',categoryId:'核心科研'})
 const deadline=first.getSnapshot().timer.deadline
 at(deadline+120_000)
 await first.transact()
 let records=[],calls=0
 const recordFocus=(focus,goal,categoryId)=>{
  calls++
  const result=addPomodoroRecords(records,DEFAULT_CATEGORIES,focus,goal,categoryId)
  records=result.records
  return result.status
 }
 const options={action:{type:'confirm'},revision:first.getSnapshot().revision,recordFocus}
 await Promise.all([first.transact(options),second.transact(options)])
 assert.equal(calls,1)
 assert.equal(summarizePomodoros(local).total,1)
 assert.equal(second.getSnapshot().timer.recordResult,'logged')
 assert.deepEqual(records,[{id:'pomodoro:with-category:0',title:'写完提纲',date:'2026-12-06',start:'23:48',end:'00:13',
  category:'核心工作',project:'未分类',note:'',coreMinutes:25}])
})

test('unselected categories use uncategorized and overlapping time is kept in existing records',()=>{
 const focus={id:'with-overlap',startedAt:new Date(2026,11,6,9).getTime(),finishedAt:new Date(2026,11,6,9,25).getTime()}
 const old={id:'existing',title:'已有记录',date:'2026-12-06',start:'09:05',end:'09:20',category:'生活事务'}
 const result=addPomodoroRecords([old],DEFAULT_CATEGORIES,focus,'','')
 assert.equal(result.status,'partial')
 assert.equal(result.records[0],old)
 assert.deepEqual(result.records.slice(1).map(({title,start,end,category})=>({title,start,end,category})),[
  {title:'番茄专注',start:'09:00',end:'09:05',category:'未分类'},
  {title:'番茄专注',start:'09:20',end:'09:25',category:'未分类'},
 ])
 assert.equal(addPomodoroRecords(result.records,DEFAULT_CATEGORIES,focus,'','').records,result.records)
 const covered=[{...old,start:'08:50',end:'09:40'}]
 assert.deepEqual(addPomodoroRecords(covered,DEFAULT_CATEGORIES,focus,'',''),{records:covered,status:'covered'})
})

test('confirmation can be retried after a record write fails',async()=>{
 const {local,at,tab}=sharedFixture()
 const first=tab()
 await sharedAction(first,{type:'start',focusId:'retry'})
 at(first.getSnapshot().timer.deadline)
 await first.transact()
 const action={type:'confirm'},revision=first.getSnapshot().revision
 await assert.rejects(first.transact({action,revision,recordFocus(){throw new Error('storage unavailable')}}),/storage unavailable/)
 assert.equal(first.getSnapshot().timer.pendingFocus.id,'retry')
 assert.equal(summarizePomodoros(local).total,0)
 await first.transact({action,revision,recordFocus:()=> 'logged'})
 assert.equal(summarizePomodoros(local).total,1)
})

test('an unconfirmed round repeats the reminder every three seconds across tabs until expiry',async()=>{
 const {at,tab}=sharedFixture()
 const first=tab(),second=tab()
 const one=audioFixture(),two=audioFixture()
 await sharedAction(first,{type:'start',focusId:'unconfirmed'})
 const deadline=first.getSnapshot().timer.deadline
 at(deadline)
 await first.transact({audioContext:one.context})
 const reminder=deadline+POMODORO_CONFIRM_MS-60_000
 at(reminder-1)
 await second.transact({audioContext:two.context})
 assert.equal(two.notes.length,0)
 at(reminder)
 await Promise.all([second.transact({audioContext:two.context}),first.transact({audioContext:one.context})])
 assert.deepEqual(two.notes.map(note=>note.frequency.value),[587.33])
 assert.equal(one.notes.length,3)
 at(reminder+2999)
 await first.transact({audioContext:one.context})
 assert.equal(one.notes.length,3)
 at(reminder+3000)
 const reopened=tab()
 await Promise.all([reopened.transact({audioContext:one.context}),second.transact({audioContext:two.context})])
 assert.deepEqual(one.notes.map(note=>note.frequency.value),[523.25,659.25,783.99,587.33])
 assert.equal(two.notes.length,1)
 at(deadline+POMODORO_CONFIRM_MS)
 await second.transact({audioContext:two.context})
 assert.equal(second.getSnapshot().timer.lastFinished,'expired')
 assert.equal(two.notes.length,1)
})

test('confirming before the last minute prevents the reminder',async()=>{
 const {at,tab}=sharedFixture()
 const first=tab()
 const audio=audioFixture()
 await sharedAction(first,{type:'start',focusId:'confirmed'})
 const deadline=first.getSnapshot().timer.deadline
 at(deadline)
 await first.transact({audioContext:audio.context})
 await sharedAction(first,{type:'confirm'})
 at(deadline+POMODORO_CONFIRM_MS-60_000)
 await first.transact({audioContext:audio.context})
 assert.equal(audio.notes.length,3)
})


test('confirming after the beeps start stops subsequent reminders',async()=>{
 const {at,tab}=sharedFixture()
 const first=tab(),second=tab()
 const audio=audioFixture()
 await sharedAction(first,{type:'start',focusId:'confirmed-after-warning'})
 const deadline=first.getSnapshot().timer.deadline
 at(deadline)
 await first.transact({audioContext:audio.context})
 const reminder=deadline+POMODORO_CONFIRM_MS-60_000
 at(reminder)
 await first.transact({audioContext:audio.context})
 at(reminder+1000)
 await sharedAction(second,{type:'confirm'})
 at(reminder+3000)
 await first.transact({audioContext:audio.context})
 assert.deepEqual(audio.notes.map(note=>note.frequency.value),[523.25,659.25,783.99,587.33])
})
