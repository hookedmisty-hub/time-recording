import {validateCalendarEvents} from './historyCalendar.js'
import {validatePlans} from './plans.js'
import {validateCheckins} from './checkins.js'
import {validatePomodoroHistory} from './pomodoro.js'
export const PREFERENCES_KEY='time-recording-preferences-v1'
export const DEFAULT_SUBTITLE='把每一天，变成可以回顾的生活。'
export function validatePreferences(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.subtitle!=='string'||!value.subtitle.trim()||value.subtitle.length>160)throw new Error('自定义副标题无效，请输入 1–160 个字符。')
 const {durationCategoryIds,mergedPomodoroDates,pomodoroHistory,routine}=value
 if(mergedPomodoroDates!==undefined&&(!Array.isArray(mergedPomodoroDates)||
  mergedPomodoroDates.some(date=>typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
   !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)||
  new Set(mergedPomodoroDates).size!==mergedPomodoroDates.length)){
  throw new Error('番茄记录合并日期无效。')
 }
 if(durationCategoryIds!==undefined&&(!Array.isArray(durationCategoryIds)||
  durationCategoryIds.some(id=>typeof id!=='string'||!id.trim())||new Set(durationCategoryIds).size!==durationCategoryIds.length)){
  throw new Error('用时图分类设置无效。')
 }
 if(routine!==undefined){
  if(!routine||typeof routine!=='object'||Array.isArray(routine)||Object.keys(routine).some(k=>!['sleepCategoryIds','businessCategoryIds','sleepMode','sleepTargetHours'].includes(k)))throw new Error('作息统计设置无效。')
  for(const key of ['sleepCategoryIds','businessCategoryIds'])if(routine[key]!==undefined&&(!Array.isArray(routine[key])||routine[key].length>100||routine[key].some(id=>typeof id!=='string'||!id||id.length>200)||new Set(routine[key]).size!==routine[key].length))throw new Error('统计分类无效。')
  if(routine.sleepTargetHours!==undefined&&(typeof routine.sleepTargetHours!=='number'||!Number.isFinite(routine.sleepTargetHours)||routine.sleepTargetHours<=0||routine.sleepTargetHours>24))throw new Error('目标睡眠时长应大于 0 且不超过 24 小时。')
  if(routine.sleepMode!==undefined&&!['longest','all'].includes(routine.sleepMode))throw new Error('睡眠统计方式无效。')
 }
 return {subtitle:value.subtitle.trim(),...(pomodoroHistory!==undefined?{pomodoroHistory:validatePomodoroHistory(pomodoroHistory)}:{}),...(durationCategoryIds!==undefined?{durationCategoryIds:[...durationCategoryIds]}:{}),...(mergedPomodoroDates!==undefined?{mergedPomodoroDates:[...mergedPomodoroDates].sort()}:{}),...(value.calendarEvents!==undefined?{calendarEvents:validateCalendarEvents(value.calendarEvents)}:{}),...(value.plans!==undefined?{plans:validatePlans(value.plans)}:{}),...(value.checkins!==undefined?{checkins:validateCheckins(value.checkins)}:{}),...(routine!==undefined?{routine:structuredClone(routine)}:{})}
}
export function loadPreferences(){try{return validatePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY)))}catch{return {subtitle:DEFAULT_SUBTITLE}}}
