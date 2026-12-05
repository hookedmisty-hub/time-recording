const FOCUS_CUES=[
 {beforeMs:60_000,notes:[0,0.27,0.54].map(offset=>({pitch:880,offset,length:0.22}))},
 {beforeMs:0,notes:[
  {pitch:523.25,offset:0,length:0.2},
  {pitch:659.25,offset:0.14,length:0.24},
  {pitch:783.99,offset:0.28,length:0.32},
 ]},
]

export function scheduleFocusSounds(context,deadline,now){
 const nodes=[]
 const audioTime=context.currentTime
 for(const {beforeMs,notes} of FOCUS_CUES){
  const delay=(deadline-beforeMs-now)/1000
  if(delay<0)continue
  for(const {pitch,offset,length} of notes){
   const start=audioTime+delay+offset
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
   nodes.push(oscillator)
  }
 }
 return ()=>{for(const node of nodes)node.stop()}
}
