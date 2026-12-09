import {isUncategorized,isWorkRole,workCategory} from './categories.js'
import {calendarClock} from './historyCalendar.js'
import {POMODORO_PHASES} from './pomodoro.js'
import {addTimedRecords,POMODORO_RECORD_PREFIX} from './timedRecords.js'

export const POMODORO_FOCUS_TITLE_PREFIX='番茄专注'

export function addPomodoroRecords(records,categories,focus,goal,categoryId){
 const category=categories.find(item=>item.id===categoryId)??categories.find(isUncategorized)
 const earliest=focus.finishedAt-POMODORO_PHASES.focus.minutes*60_000
 const startedAt=Number.isFinite(focus.startedAt)?Math.max(earliest,focus.startedAt):earliest
 const title=goal?`${POMODORO_FOCUS_TITLE_PREFIX}：${goal}`:'番茄计时'
 return addTimedRecords(records,{id:POMODORO_RECORD_PREFIX+focus.id,title,
  category,startedAt,finishedAt:focus.confirmedAt??focus.finishedAt})
}

// Group the selected day's chronological segments without changing recorded time.
export function groupPomodoroSegments(segments){
 const groups=[]
 let occupiedUntil=0
 for(const segment of segments){
  const group=groups.at(-1)
  const previous=group?.at(-1)
  const gap=segment.segmentStart-(previous?.segmentEnd??0)
  if(previous?.id?.startsWith(POMODORO_RECORD_PREFIX)&&segment.id?.startsWith(POMODORO_RECORD_PREFIX)&&
    previous.title===segment.title&&previous.category===segment.category&&
    (previous.project||'')===(segment.project||'')&&(previous.deliverableId||'')===(segment.deliverableId||'')&&
    gap>=0&&gap<=5&&segment.segmentStart>=occupiedUntil){
   group.push(segment)
  }else{
   groups.push([segment])
  }
  occupiedUntil=Math.max(occupiedUntil,segment.segmentEnd)
 }
 return groups
}

export function mergedPomodoroGapRecords(groups,date,categories){
 const auxiliary=workCategory(categories,'research')
 return groups.flatMap(group=>group.slice(1).flatMap((next,index)=>{
  const previous=group[index]
  if(previous.segmentEnd===next.segmentStart)return []
  const isWork=isWorkRole(categories.find(item=>item.name===previous.category)?.kind)
  return [{
   id:`pomodoro-gap:${date}:${previous.segmentEnd}`,
   title:previous.title,date,start:calendarClock(previous.segmentEnd),end:calendarClock(next.segmentStart),
   category:isWork?auxiliary.name:previous.category,project:previous.project,deliverableId:previous.deliverableId,
  }]
 }))
}
