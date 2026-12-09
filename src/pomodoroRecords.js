import {isUncategorized} from './categories.js'
import {POMODORO_PHASES} from './pomodoro.js'
import {addTimedRecords,POMODORO_RECORD_PREFIX} from './timedRecords.js'

export function addPomodoroRecords(records,categories,focus,goal,categoryId){
 const category=categories.find(item=>item.id===categoryId)??categories.find(isUncategorized)
 const earliest=focus.finishedAt-POMODORO_PHASES.focus.minutes*60_000
 const startedAt=Number.isFinite(focus.startedAt)?Math.max(earliest,focus.startedAt):earliest
 const title=goal?`番茄专注：${goal}`:'番茄计时'
 return addTimedRecords(records,{id:POMODORO_RECORD_PREFIX+focus.id,title,
  category,startedAt,finishedAt:focus.finishedAt})
}
