import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizePomodoros,initialPomodoro,pomodoroRemaining,restorePomodoro,savePomodoroHistory,settlePomodoro,updatePomodoro} from '../src/pomodoro.js'

test('pausing preserves elapsed time and resuming keeps the correct deadline',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start'},1000)
 const paused=updatePomodoro(started,{type:'pause'},61_000)
 assert.equal(paused.deadline,null)
 assert.equal(pomodoroRemaining(paused,121_000),24*60_000)
 const resumed=updatePomodoro(paused,{type:'start'},121_000)
 assert.equal(resumed.deadline,121_000+24*60_000)
 assert.equal(updatePomodoro(resumed,{type:'reset'},181_000).remainingMs,25*60_000)
})

test('restoring an expired timer completes the focus round exactly once',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start'},1000)
 const now=started.deadline+12*60_000
 const next=restorePomodoro(JSON.parse(JSON.stringify(started)),now)
 assert.equal(next.completed,1)
 assert.equal(next.phase,'shortBreak')
 assert.equal(next.deadline,null)
 assert.equal(pomodoroRemaining(next,now),5*60_000)
 assert.equal(settlePomodoro(next,now),next)
 assert.equal(restorePomodoro(next,now).completed,1)
})

test('the fourth completed focus switches to a 15-minute break, then back to focus',()=>{
 const fourth=updatePomodoro({...initialPomodoro(),completed:3},{type:'start'},1000)
 const rest=settlePomodoro(fourth,fourth.deadline)
 assert.equal(rest.phase,'longBreak')
 assert.equal(rest.completed,4)
 const started=updatePomodoro(rest,{type:'start'},fourth.deadline)
 assert.equal(started.deadline-fourth.deadline,15*60_000)
 const finished=settlePomodoro(started,started.deadline)
 assert.equal(finished.phase,'focus')
 assert.equal(finished.completed,4)
})

test('pausing just as focus expires finishes the round and reset never increments it',()=>{
 const started=updatePomodoro(initialPomodoro(),{type:'start'},1000)
 const finished=updatePomodoro(started,{type:'pause'},started.deadline)
 assert.equal(finished.completed,1)
 assert.equal(finished.phase,'shortBreak')
 const reset=updatePomodoro(started,{type:'reset'},started.deadline-1)
 assert.equal(reset.completed,0)
 assert.equal(reset.phase,'focus')
})

function memoryStorage(){
 const entries=new Map()
 return {
  get length(){return entries.size},
  key:index=>[...entries.keys()][index]??null,
  getItem:key=>entries.get(key)??null,
  setItem:(key,value)=>entries.set(key,value),
 }
}

test('completed focus rounds accumulate across sessions and retrying does not count twice',()=>{
 const storage=memoryStorage()
 const first=updatePomodoro(initialPomodoro(),{type:'start',focusId:'focus-a'},1000)
 const finished=settlePomodoro(first,first.deadline)
 assert.equal(savePomodoroHistory(storage,finished),true)
 assert.equal(savePomodoroHistory(storage,restorePomodoro(finished,first.deadline)),false)
 const second=updatePomodoro(initialPomodoro(),{type:'start',focusId:'focus-b'},first.deadline)
 const paused=updatePomodoro(second,{type:'pause'},second.deadline-1000)
 const resumed=updatePomodoro(paused,{type:'start',focusId:'resume-id'},second.deadline+1000)
 assert.equal(resumed.focusId,'focus-b')
 assert.equal(savePomodoroHistory(storage,updatePomodoro(second,{type:'reset'},second.deadline-1)),false)
 savePomodoroHistory(storage,settlePomodoro(resumed,resumed.deadline))
 assert.equal(summarizePomodoros(storage).total,2)
})

test('an existing tab contributes its previous completions and unfinished focus is still counted only once',()=>{
 const storage=memoryStorage()
 const earlier={phase:'focus',remainingMs:25*60_000,deadline:2_000_000,completed:3,lastFinished:null}
 const restored=restorePomodoro(earlier,1_999_999)
 savePomodoroHistory(storage,restored)
 assert.equal(summarizePomodoros(storage).total,3)
 savePomodoroHistory(storage,restorePomodoro(earlier,2_000_000))
 savePomodoroHistory(storage,settlePomodoro(restored,2_000_000))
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
  new Date(2026,11,5,23,30).getTime())
 const nextDay=new Date(2026,11,6,0,10).getTime()
 savePomodoroHistory(storage,settlePomodoro(beforeMidnight,nextDay))

 const afterMidnight=updatePomodoro(initialPomodoro(),{type:'start',focusId:'after-midnight'},nextDay)
 const finished=settlePomodoro(afterMidnight,afterMidnight.deadline)
 savePomodoroHistory(storage,finished)
 assert.equal(savePomodoroHistory(storage,restorePomodoro(finished,afterMidnight.deadline)),false)
 assert.deepEqual(summarizePomodoros(storage),{total:6,byDate:{'2026-12-05':1,'2026-12-06':1}})
})
