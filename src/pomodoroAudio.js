const WARNING_MS=60_000
const CONFIRM_WARNING_REPEAT_MS=3_000
const COUNTDOWN_BEAT_MS=1_000
const COUNTDOWN_MS=4*COUNTDOWN_BEAT_MS
export const POMODORO_SOUND_GRACE_MS=15_000

const COUNTDOWN=[{pitch:698.46,offset:0,length:0.1}]
const FOCUS_START=[{pitch:1046.5,offset:0,length:0.28}]
const CONFIRM_WARNING=[{pitch:587.33,offset:0,length:0.36}]
export const POMODORO_WARNING_BEATS_MS=[0,270,540]
const WARNING=POMODORO_WARNING_BEATS_MS.map(beat=>({pitch:880,offset:beat/1000,length:0.22}))
const FOCUS_END=[
 {pitch:523.25,offset:0,length:0.2},
 {pitch:659.25,offset:0.14,length:0.24},
 {pitch:783.99,offset:0.28,length:0.32},
]
const REST_END=[{pitch:554.37,offset:0,length:0.3}]
const REST_MINUTE_CUES=['restMinute1','restMinute2','restMinute3','restMinute4']
const CUES={countdown:COUNTDOWN,focusStartPlayed:FOCUS_START,confirmWarning:CONFIRM_WARNING,warningPlayed:WARNING,
 ...Object.fromEntries(REST_MINUTE_CUES.map((cue,index)=>[cue,
  Array.from({length:index+1},(_,beat)=>({pitch:783.99,offset:beat,length:0.11}))]))}

export function duePomodoroCue(run,now,confirmDeadline=null){
 if(!run)return null
 const remaining=run.deadline-now
 if(remaining<=0){
  if(!run.finishPlayed&&remaining>-POMODORO_SOUND_GRACE_MS)return 'finishPlayed'
  const confirmationRemaining=confirmDeadline===null?0:confirmDeadline-now
  const timeSinceWarning=now-(run.lastConfirmWarningAt??-Infinity)
  return confirmationRemaining>0&&confirmationRemaining<=WARNING_MS&&timeSinceWarning>=CONFIRM_WARNING_REPEAT_MS
   ?'confirmWarning':null
 }
 const countdownStart=run.phase==='focus'?run.startedAt:run.deadline-COUNTDOWN_MS
 const elapsed=now-countdownStart
 if(elapsed>=0&&elapsed<COUNTDOWN_MS){
  const lastElapsed=(run.lastCountdownAt??-Infinity)-countdownStart
  if(Math.floor(elapsed/COUNTDOWN_BEAT_MS)>Math.floor(lastElapsed/COUNTDOWN_BEAT_MS))return 'countdown'
 }
 if(run.phase==='focus'&&!run.focusStartPlayed&&elapsed>=COUNTDOWN_MS&&elapsed<COUNTDOWN_MS+COUNTDOWN_BEAT_MS){
  return 'focusStartPlayed'
 }
 if(run.phase==='focus')return !run.warningPlayed&&remaining<=WARNING_MS?'warningPlayed':null
 if(run.phase==='shortBreak'||run.phase==='longBreak'){
  const elapsed=5*WARNING_MS-remaining
  const minute=Math.floor(elapsed/WARNING_MS)
  // Only play the current minute's chime. A resumed tab skips older ones.
  if(minute>=1&&minute<=4&&elapsed%WARNING_MS<COUNTDOWN_BEAT_MS){
   const cue=REST_MINUTE_CUES[minute-1]
   if(!run[cue])return cue
  }
 }
 return null
}

export function playPomodoroCue(context,phase,cue){
 const notes=CUES[cue]??(phase==='focus'?FOCUS_END:REST_END)
 const audioTime=context.currentTime
 for(const {pitch,offset,length} of notes){
  const start=audioTime+offset
  const oscillator=context.createOscillator()
  const gain=context.createGain()
  oscillator.frequency.value=pitch
  gain.gain.setValueAtTime(0,start)
  gain.gain.linearRampToValueAtTime(0.16,start+0.015)
  gain.gain.exponentialRampToValueAtTime(0.001,start+length)
  oscillator.connect(gain).connect(context.destination)
  oscillator.onended=()=>{oscillator.disconnect();gain.disconnect()}
  oscillator.start(start)
  oscillator.stop(start+length)
 }
}
