import {calendarMinutes} from './historyCalendar.js'

export const RECORD_KEY='time-recording-v1'
export const DAY_MINUTES=1440

// End 24:00 means midnight at the end of the start date. An earlier end continues into the next day.
export function absoluteInterval(record){
 const base=Date.parse(`${record.date}T00:00:00Z`)/60_000
 const start=calendarMinutes(record.start),end=calendarMinutes(record.end)
 return {start:base+start,end:base+end+(end<start?DAY_MINUTES:0)}
}
