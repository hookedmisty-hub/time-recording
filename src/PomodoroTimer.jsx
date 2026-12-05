import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {createLucideIcon,X} from 'lucide-react'
import {summarizePomodoros,initialPomodoro,POMODORO_HISTORY_PREFIX,POMODORO_PHASES,pomodoroRemaining,restorePomodoro,savePomodoroHistory,settlePomodoro,updatePomodoro} from './pomodoro.js'

const Tomato=createLucideIcon('Tomato',[
 ['path',{d:'M8 7C5 6.8 2.5 9.4 2.5 13c0 4.4 4 7.5 9.5 7.5s9.5-3.1 9.5-7.5c0-3.6-2.5-6.2-5.5-6',key:'outline'}],
 ['path',{d:'m8 7 4 1 4-1m-7 3.5L12 8l3 2.5M12 8c0-2 .9-3.6 2.5-4.5',key:'stem'}],
])

const TIMER_KEY='time-recording-pomodoro-v1'
const HISTORY_EVENT='time-recording-pomodoro-history-change'
let cachedHistory,historyWriteFailed=false

function getHistory(){
 if(historyWriteFailed)return null
 if(cachedHistory===undefined){
  try{cachedHistory=summarizePomodoros(localStorage)}
  catch{cachedHistory=null}
 }
 return cachedHistory
}

function subscribeHistory(onChange){
 const refresh=event=>{
  if(event.type==='storage'&&event.key!==null&&!event.key.startsWith(POMODORO_HISTORY_PREFIX))return
  cachedHistory=undefined
  onChange()
 }
 window.addEventListener('storage',refresh)
 window.addEventListener(HISTORY_EVENT,refresh)
 cachedHistory=undefined
 return ()=>{
  window.removeEventListener('storage',refresh)
  window.removeEventListener(HISTORY_EVENT,refresh)
 }
}

function loadTimer(){
 try{return restorePomodoro(JSON.parse(sessionStorage.getItem(TIMER_KEY)),Date.now())}
 catch{return initialPomodoro()}
}

function countdownLabel(milliseconds){
 const seconds=Math.ceil(milliseconds/1000)
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`
}

export function PomodoroMetric({date,today}){
 const history=useSyncExternalStore(subscribeHistory,getHistory)
 const count=history?.byDate[date]??0
 return <div className="metric pomodoro-metric">
  <span><Tomato size={17} aria-hidden="true"/>{date===today?'今日番茄':'当日番茄'}</span>
  <strong aria-live="polite">{!history?'—':<><span className="pomodoro-metric-count">{count}</span> 个</>}</strong>
  <small>{history?`总共累计 ${history.total} 个`:'累计暂不可用'}</small>
 </div>
}

export default function PomodoroTimer({available}){
 const [timer,setTimer]=useState(loadTimer)
 const [now,setNow]=useState(()=>Date.now())
 const dialog=useRef(null)
 const total=useSyncExternalStore(subscribeHistory,getHistory)?.total??null
 const running=timer.deadline!==null
 const totalMs=POMODORO_PHASES[timer.phase].minutes*60_000
 const paused=!running&&timer.remainingMs<totalMs
 const remaining=Math.min(totalMs,pomodoroRemaining(timer,now))
 const clock=countdownLabel(remaining)

 useEffect(()=>{
  try{sessionStorage.setItem(TIMER_KEY,JSON.stringify(timer))}
  catch{/* The timer can still run for the current page. */}
  try{
   const changed=savePomodoroHistory(localStorage,timer)
   if(!changed&&!historyWriteFailed)return
   historyWriteFailed=false
  }catch{
   historyWriteFailed=true
  }
  cachedHistory=undefined
  window.dispatchEvent(new Event(HISTORY_EVENT))
 },[timer])

 useEffect(()=>{
  if(timer.deadline===null)return
  const refresh=()=>{
   const time=Date.now()
   setNow(time)
   if(time>=timer.deadline)setTimer(current=>settlePomodoro(current,time))
  }
  const ticker=window.setInterval(refresh,250)
  document.addEventListener('visibilitychange',refresh)
  return()=>{
   window.clearInterval(ticker)
   document.removeEventListener('visibilitychange',refresh)
  }
 },[timer.deadline])

 const dispatch=useCallback(action=>{
  const time=Date.now()
  setNow(time)
  const command=action.type==='start'?{...action,focusId:crypto.randomUUID()}:action
  setTimer(current=>updatePomodoro(current,command,time))
 },[])
 const message=timer.lastFinished==='focus'
  ? `专注完成。可以开始${POMODORO_PHASES[timer.phase].label}。`
  : timer.lastFinished?'休息结束。可以开始下一轮专注。':null

 return <>
  {(available||running||paused||timer.lastFinished)&&
   <button type="button" className="secondary pomodoro-trigger" aria-label="番茄钟" aria-haspopup="dialog"
    onClick={()=>dialog.current.showModal()}>
    <span aria-hidden="true">🍅</span>
    {(running||paused)&&<span className="pomodoro-trigger-time" aria-hidden="true">{clock}</span>}
    {timer.lastFinished&&<span className="pomodoro-trigger-time">{timer.lastFinished==='focus'?'专注完成':'休息结束'}</span>}
   </button>}
  <dialog ref={dialog} className="modal pomodoro-dialog" aria-labelledby="pomodoro-title">
   <div className="modal-header">
    <h2 id="pomodoro-title">番茄钟</h2>
    <button type="button" className="close" aria-label="关闭番茄钟" onClick={()=>dialog.current.close()}>
     <X size={18} aria-hidden="true"/>
    </button>
   </div>
   <div className="pomodoro-phases" role="group" aria-label="计时阶段">
    {Object.entries(POMODORO_PHASES).map(([phase,{label}])=>
     <button key={phase} type="button" className="secondary" aria-pressed={timer.phase===phase}
      disabled={running||paused} onClick={()=>dispatch({type:'selectPhase',phase})}>{label}</button>)}
   </div>
   <output className="pomodoro-countdown" role="timer" aria-live="off" aria-label="剩余时间">{clock}</output>
   <progress className="pomodoro-progress" aria-label="当前阶段进度" max={totalMs} value={totalMs-remaining}/>
   <p className="pomodoro-summary">
    <span>本次 {timer.completed} 轮专注</span>
    <strong aria-live="polite">{total===null?'累计番茄暂不可用':`累计 ${total} 个番茄`}</strong>
   </p>
   <div className="actions">
    <button type="button" className="secondary" disabled={!running&&!paused}
     onClick={()=>dispatch({type:'reset'})}>重置</button>
    <button type="button" className="primary" onClick={()=>dispatch({type:running?'pause':'start'})}>
     {running?'暂停':paused?'继续':'开始'}
    </button>
   </div>
   <div role="status">{message&&<p className="pomodoro-completion">{message}</p>}</div>
  </dialog>
 </>
}
