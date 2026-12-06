import {isWorkRole} from './categories.js'
import {calendarClock} from './historyCalendar.js'
import {UNASSIGNED_PROJECT} from './projects.js'
import {absoluteInterval,DAY_MINUTES} from './recordIntervals.js'

const MINUTE_MS=60_000
export const POMODORO_RECORD_PREFIX='pomodoro:'
export const MINDFULNESS_RECORD_PREFIX='mindfulness:'

export const isTimedRecord=record=>typeof record?.id==='string'&&
 (record.id.startsWith(POMODORO_RECORD_PREFIX)||record.id.startsWith(MINDFULNESS_RECORD_PREFIX))

function localIntervals(startedAt,finishedAt){
 const intervals=[]
 for(let minute=Math.floor(startedAt/MINUTE_MS);minute<Math.floor(finishedAt/MINUTE_MS);minute++){
  const localMinute=minute-new Date(minute*MINUTE_MS).getTimezoneOffset()
  const last=intervals.at(-1)
  if(last?.end===localMinute)last.end++
  else intervals.push({start:localMinute,end:localMinute+1})
 }
 return intervals
}

export function addTimedRecords(records,{id,title,category,startedAt,finishedAt}){
 const recordPrefix=id+':'
 const intervals=localIntervals(startedAt,finishedAt)
 const total=intervals.reduce((sum,interval)=>sum+interval.end-interval.start,0)
 // A retry can happen after the record was saved and before the timer was cleared.
 const saved=records.filter(record=>typeof record?.id==='string'&&record.id.startsWith(recordPrefix))
 if(saved.length){
  const minutes=saved.reduce((sum,record)=>{const {start,end}=absoluteInterval(record);return sum+end-start},0)
  return {records,status:minutes<total?'partial':'logged'}
 }
 const occupied=records.filter(record=>record?.date&&record.start&&record.end).map(absoluteInterval)
 const gaps=[]
 for(const {start,end} of intervals){
  let cursor=start
  const busyIntervals=[...occupied,...gaps].sort((a,b)=>a.start-b.start)
  for(const busy of busyIntervals){
   if(busy.end<=cursor)continue
   if(busy.start>=end)break
   if(cursor<busy.start)gaps.push({start:cursor,end:busy.start})
   cursor=Math.max(cursor,busy.end)
   if(cursor>=end)break
  }
  if(cursor<end)gaps.push({start:cursor,end})
 }
 if(!gaps.length)return {records,status:'covered'}
 const additions=[]
 const kind=category?.kind
 for(const gap of gaps){
  for(let start=gap.start;start<gap.end;){
   const day=Math.floor(start/DAY_MINUTES)*DAY_MINUTES
   // A record can span midnight, up to one calendar day of clock time.
   const end=gap.end-start<DAY_MINUTES?gap.end:day+DAY_MINUTES
   additions.push({id:recordPrefix+additions.length,title,date:new Date(day*MINUTE_MS).toISOString().slice(0,10),
    start:calendarClock(start-day),end:calendarClock(end-day<=DAY_MINUTES?end-day:end-day-DAY_MINUTES),
    category:category?.name??'未分类',project:isWorkRole(kind)?UNASSIGNED_PROJECT:'',note:'',
    ...(isWorkRole(kind)?{coreMinutes:kind==='core'?end-start:0}:{}),
   })
   start=end
  }
 }
 const addedMinutes=gaps.reduce((sum,gap)=>sum+gap.end-gap.start,0)
 return {records:[...records,...additions],status:addedMinutes<total?'partial':'logged'}
}
