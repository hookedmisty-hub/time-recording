const WARNING_MS=60_000
export const POMODORO_SOUND_GRACE_MS=15_000

const WARNING=[0,0.27,0.54].map(offset=>({pitch:880,offset,length:0.22}))
const FOCUS_END=[
 {pitch:523.25,offset:0,length:0.2},
 {pitch:659.25,offset:0.14,length:0.24},
 {pitch:783.99,offset:0.28,length:0.32},
]
const REST_END=[
 {pitch:739.99,offset:0,length:0.18},
 {pitch:554.37,offset:0.24,length:0.3},
]

export function duePomodoroCue(run,now){
 if(!run)return null
 const remaining=run.deadline-now
 if(remaining<=0)return !run.finishPlayed&&remaining>-POMODORO_SOUND_GRACE_MS?'finishPlayed':null
 return run.phase==='focus'&&!run.warningPlayed&&remaining<=WARNING_MS?'warningPlayed':null
}

export function playPomodoroCue(context,phase,cue){
 const notes=cue==='warningPlayed'?WARNING:phase==='focus'?FOCUS_END:REST_END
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
