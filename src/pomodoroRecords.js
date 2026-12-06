import {isUncategorized,isWorkRole} from './categories.js'
import {calendarClock} from './historyCalendar.js'
import {POMODORO_PHASES} from './pomodoro.js'
import {UNASSIGNED_PROJECT} from './projects.js'
import {absoluteInterval,DAY_MINUTES} from './recordIntervals.js'

const RECORD_PREFIX='pomodoro:'
const MINUTE_MS=60_000

export const isPomodoroRecord=record=>typeof record?.id==='string'&&record.id.startsWith(RECORD_PREFIX)

function focusIntervals(focus){
 const earliest=focus.finishedAt-POMODORO_PHASES.focus.minutes*MINUTE_MS
 const start=Number.isFinite(focus.startedAt)?Math.max(earliest,focus.startedAt):earliest
 const intervals=[]
 for(let minute=Math.floor(start/MINUTE_MS);minute<Math.floor(focus.finishedAt/MINUTE_MS);minute++){
  const localMinute=minute-new Date(minute*MINUTE_MS).getTimezoneOffset()
  const last=intervals.at(-1)
  if(last?.end===localMinute)last.end++
  else intervals.push({start:localMinute,end:localMinute+1})
 }
 return intervals
}

export function addPomodoroRecords(records,categories,focus,goal,categoryId){
 const category=categories.find(item=>item.id===categoryId)??categories.find(isUncategorized)
 const recordPrefix=`${RECORD_PREFIX}${focus.id}:`
 const intervals=focusIntervals(focus)
 const total=intervals.reduce((sum,interval)=>sum+interval.end-interval.start,0)
 // A tab can close after writing the record but before publishing the confirmation.
 const saved=records.filter(record=>isPomodoroRecord(record)&&record.id.startsWith(recordPrefix))
 if(saved.length){
  const minutes=saved.reduce((sum,record)=>{const {start,end}=absoluteInterval(record);return sum+end-start},0)
  return {records,status:minutes<total?'partial':'logged'}
 }
 const occupied=records.filter(record=>record?.date&&record.start&&record.end).map(absoluteInterval).sort((a,b)=>a.start-b.start)
 const gaps=[]
 for(const {start,end} of intervals){
  let cursor=start
  for(const busy of occupied){
   if(busy.end<=cursor)continue
   if(busy.start>=end)break
   if(cursor<busy.start)gaps.push({start:cursor,end:busy.start})
   cursor=Math.max(cursor,busy.end)
   if(cursor>=end)break
  }
  if(cursor<end)gaps.push({start:cursor,end})
 }
 if(!gaps.length)return {records,status:'covered'}
 const additions=gaps.map(({start,end},index)=>{
  const day=Math.floor(start/DAY_MINUTES)*DAY_MINUTES
  const kind=category?.kind
  return {id:recordPrefix+index,title:goal||'番茄专注',date:new Date(day*MINUTE_MS).toISOString().slice(0,10),
   start:calendarClock(start-day),end:calendarClock(end-day<=DAY_MINUTES?end-day:end-day-DAY_MINUTES),
   category:category?.name??'未分类',project:isWorkRole(kind)?UNASSIGNED_PROJECT:'',note:'',
   ...(isWorkRole(kind)?{coreMinutes:kind==='core'?end-start:0}:{}),
  }
 })
 const addedMinutes=gaps.reduce((sum,gap)=>sum+gap.end-gap.start,0)
 return {records:[...records,...additions],status:addedMinutes<total?'partial':'logged'}
}
