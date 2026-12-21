import {useEffect,useRef} from 'react'

const WIDTH=300
const HEIGHT=88
const NIGHT={sky:'#17283e',skyMiddle:'#1b3047',skyHorizon:'#233c50',cloud:'#30435a',cloudShade:'#253b53',
 hillFar:'#2c4356',hillNear:'#243e4b',pineSmall:'#2b4b4b',pineBig:'#253f48',trunk:'#22363a',
 grass:'#274647',grassLight:'#2d4d4c',ground:'#20373e',ballast:'#2b3e47',
 wall:'#344452',wallLight:'#3e5260',roof:'#2b3c4b',roofLight:'#697f84',eaves:'#91a9a7',windowFrame:'#73818a',window:'#eec88c',windowTrim:'#435764'}
const DAY={sky:'#9fcbe3',skyMiddle:'#b4d7e9',skyHorizon:'#d0e6e8',cloud:'#f0f3e5',cloudShade:'#d5e5e1',
 hillFar:'#8eada7',hillNear:'#779d87',pineSmall:'#467960',pineBig:'#3b6c59',trunk:'#67584a',
 grass:'#72986f',grassLight:'#97b784',ground:'#647b75',ballast:'#596b72',
 wall:'#c0aa88',wallLight:'#ddc9a2',roof:'#8e6155',roofLight:'#ac7d62',eaves:'#e3c49a',windowFrame:'#8f8270',window:'#8db5c6',windowTrim:'#53717c'}

export function trainSceneIsDaytime(timestamp){
 const hour=new Date(timestamp).getHours()
 return hour>=6&&hour<18
}

const paint=(ctx,color,x,y,w,h)=>{
 ctx.fillStyle=color
 ctx.fillRect(Math.floor(x),Math.floor(y),w,h)
}

function cloud(ctx,x,y,palette){
 paint(ctx,palette.cloud,x+5,y,16,3)
 paint(ctx,palette.cloud,x,y+3,27,4)
 paint(ctx,palette.cloudShade,x+3,y+7,20,2)
}

function pine(ctx,x,y,size,palette){
 const color=size===1?palette.pineSmall:palette.pineBig
 paint(ctx,color,x+4*size,y,2*size,3*size)
 paint(ctx,color,x+3*size,y+3*size,4*size,3*size)
 paint(ctx,color,x+2*size,y+6*size,6*size,3*size)
 paint(ctx,color,x,y+9*size,10*size,4*size)
 paint(ctx,palette.trunk,x+4*size,y+13*size,2*size,5*size)
}

function hills(ctx,shift,color,base,heights){
 heights.forEach((height,index)=>{
  const x=index*12-shift
  paint(ctx,color,x,base-height,12,height+2)
  paint(ctx,color,x+heights.length*12,base-height,12,height+2)
 })
}

function landscape(ctx,elapsed,moving,day){
 const palette=day?DAY:NIGHT
 paint(ctx,palette.sky,0,0,WIDTH,HEIGHT)
 paint(ctx,palette.skyMiddle,0,25,WIDTH,34)
 paint(ctx,palette.skyHorizon,0,44,WIDTH,21)
 if(day){
  paint(ctx,'#f6dc9e',242,9,12,16)
  paint(ctx,'#f6dc9e',238,13,20,8)
  paint(ctx,'#fff0c2',242,13,12,8)
 }else{
  const stars=[[13,10],[35,16],[58,5],[95,14],[121,8],[151,19],[178,7],[214,13],[255,5],[285,14]]
  stars.forEach(([x,y],index)=>paint(ctx,index%3?'#6b8a9d':'#a7b7bc',x,y,index%3?1:2,1))
  paint(ctx,'#eacb94',242,11,11,12)
  paint(ctx,'#eacb94',239,14,17,6)
  paint(ctx,palette.sky,247,10,10,3)
  paint(ctx,palette.sky,246,13,12,5)
  paint(ctx,palette.sky,249,18,9,3)
 }
 const cloudShift=moving?Math.floor(elapsed*1.2)%WIDTH:0
 ;[14,125,275].forEach((x,index)=>cloud(ctx,(x+WIDTH-cloudShift)%WIDTH-15,21+index*5,palette))
 const hillPattern=[8,13,19,27,31,23,15,11,15,21,24,20,15,10,13,19,25,30,24,15,9,7,12,16,9]
 const shift=moving?Math.floor(elapsed*2)%WIDTH:0
 hills(ctx,shift,palette.hillFar,61,hillPattern)
 hills(ctx,moving?Math.floor(elapsed*3.5)%WIDTH:0,palette.hillNear,66,[5,9,14,16,12,9,5,7,10,13,15,12,7,8,12,17,19,15,9,6,8,12,17,11,8])
 const treeShift=moving?Math.floor(elapsed*8)%60:0
 for(let x=-60;x<WIDTH+60;x+=60){
  pine(ctx,x+6-treeShift,43,1,palette)
  pine(ctx,x+25-treeShift,35,2,palette)
  pine(ctx,x+48-treeShift,45,1,palette)
 }
 paint(ctx,palette.grass,0,65,WIDTH,10)
 paint(ctx,palette.grassLight,0,66,WIDTH,2)
 paint(ctx,palette.ground,0,73,WIDTH,15)
}

function rails(ctx,elapsed,moving,day){
 const shift=moving?Math.floor(elapsed*29)%14:0
 for(let x=-14;x<WIDTH+14;x+=14){
  paint(ctx,'#675557',x-shift,76,8,8)
  paint(ctx,'#846b60',x-shift,76,8,2)
 }
 paint(ctx,'#82949c',0,76,WIDTH,2)
 paint(ctx,'#51646e',0,78,WIDTH,2)
 paint(ctx,'#748a91',0,83,WIDTH,2)
 paint(ctx,day?DAY.ballast:NIGHT.ballast,0,85,WIDTH,3)
}

function wheel(ctx,x,y,turn){
 paint(ctx,'#18202b',x+1,y,7,9)
 paint(ctx,'#18202b',x,y+2,9,5)
 paint(ctx,'#52616d',x+2,y+2,5,5)
 paint(ctx,'#9a9a8a',x+3,y+3,3,3)
 if(turn)paint(ctx,'#18202b',x+4,y+1,1,3)
 else paint(ctx,'#18202b',x+1,y+4,3,1)
}

function windowPane(ctx,x,y,w=9){
 paint(ctx,'#314d60',x,y,w,8)
 paint(ctx,'#54788a',x+1,y+1,w-2,5)
 paint(ctx,'#adcad0',x+1,y+1,2,1)
 paint(ctx,'#2b4050',x+w-2,y+1,1,6)
}

function coach(ctx,x,y,turn){
 paint(ctx,'#354350',x+3,y,43,3)
 paint(ctx,'#b86560',x,y+3,49,20)
 paint(ctx,'#e6b88e',x,y+4,49,2)
 for(let i=0;i<4;i++)windowPane(ctx,x+4+i*11,y+7,8)
 paint(ctx,'#8d4549',x,y+17,49,5)
 paint(ctx,'#e2a076',x+3,y+17,43,1)
 paint(ctx,'#253340',x+2,y+22,45,3)
 wheel(ctx,x+6,y+24,turn)
 wheel(ctx,x+34,y+24,turn)
 paint(ctx,'#283a46',x+48,y+20,5,4)
}

function engine(ctx,x,y,turn){
 paint(ctx,'#3b4955',x+5,y,24,3)
 paint(ctx,'#e57968',x+2,y+3,28,18)
 paint(ctx,'#e57968',x+27,y+8,13,13)
 paint(ctx,'#e57968',x+38,y+13,7,8)
 paint(ctx,'#b35350',x+2,y+18,43,5)
 paint(ctx,'#f0be92',x+2,y+4,29,2)
 windowPane(ctx,x+6,y+7,9)
 windowPane(ctx,x+19,y+6,9)
 paint(ctx,'#6b8491',x+30,y+9,5,4)
 paint(ctx,'#f7dca0',x+40,y+15,4,3)
 paint(ctx,'#26333f',x+2,y+23,41,3)
 wheel(ctx,x+5,y+24,turn)
 wheel(ctx,x+29,y+24,turn)
 paint(ctx,'#536475',x+7,y-3,13,2)
 paint(ctx,'#536475',x+15,y-6,2,4)
}

function train(ctx,x,elapsed,moving){
 const y=43+(moving?Math.floor(elapsed*4)%2:0)
 const turn=moving&&Math.floor(elapsed*8)%2===1
 coach(ctx,x,y,turn)
 coach(ctx,x+53,y,turn)
 engine(ctx,x+106,y,turn)
}

function station(ctx,elapsed,day){
 const palette=day?DAY:NIGHT
 paint(ctx,palette.wall,180,31,100,33)
 paint(ctx,palette.wallLight,183,34,94,30)
 paint(ctx,palette.roof,176,27,108,5)
 paint(ctx,palette.roofLight,180,24,100,3)
 paint(ctx,palette.eaves,176,29,108,2)
 paint(ctx,'#273842',184,32,92,2)
 paint(ctx,palette.windowFrame,188,41,21,16)
 paint(ctx,palette.window,190,43,17,12)
 paint(ctx,palette.windowTrim,197,43,2,12)
 paint(ctx,palette.windowTrim,190,48,17,1)
 paint(ctx,palette.windowFrame,219,41,21,16)
 paint(ctx,palette.window,221,43,17,12)
 paint(ctx,palette.windowTrim,228,43,2,12)
 paint(ctx,palette.windowTrim,221,48,17,1)
 paint(ctx,'#233642',249,41,18,23)
 paint(ctx,'#526c75',251,43,14,13)
 paint(ctx,'#8caaa9',257,44,1,11)
 paint(ctx,'#8d9b9a',263,58,2,2)
 paint(ctx,'#293c47',208,34,31,5)
 paint(ctx,'#cabba0',213,35,21,1)
 paint(ctx,'#7f7d72',165,65,123,5)
 paint(ctx,'#b8a98a',165,65,123,2)
 paint(ctx,'#e5ba7e',165,69,123,1)
 // A small bench and a warm station lamp.
 paint(ctx,'#a48165',280,53,14,3)
 paint(ctx,'#a48165',279,58,16,3)
 paint(ctx,'#46515a',281,61,2,4)
 paint(ctx,'#46515a',291,61,2,4)
 paint(ctx,'#475963',170,41,2,24)
 paint(ctx,'#697d83',170,40,7,2)
 paint(ctx,day?'#8c9a91':'#f1ce89',176,42,3,4)
 paint(ctx,day?'#87958c':Math.floor(elapsed*2)%2?'#d2aa75':'#f4dca1',175,46,5,1)
}

function drawPassenger(ctx,x,y,walking,step,facingLeft=false){
 if(facingLeft){ctx.save();ctx.translate(x*2+12,0);ctx.scale(-1,1)}
 // Warm-toned face, teal jacket and a small backpack.
 paint(ctx,'#2a2632',x+3,y,7,3)
 paint(ctx,'#47363b',x+2,y+2,7,5)
 paint(ctx,'#f0c09b',x+4,y+3,6,5)
 paint(ctx,'#4b3739',x+9,y+4,1,1)
 paint(ctx,'#dfa989',x+5,y+8,3,2)
 paint(ctx,'#ae685e',x,y+9,4,8)
 paint(ctx,'#5bbaa5',x+3,y+9,7,8)
 paint(ctx,'#8dd1bb',x+5,y+9,3,2)
 paint(ctx,'#4b938b',x+2,y+13,3,4)
 paint(ctx,'#eac0a0',x+9,y+13,2,4)
 paint(ctx,'#34485f',x+4,y+17,6,3)
 const left=walking&&step?x+1:x+4
 const right=walking&&!step?x+9:x+7
 paint(ctx,'#40546c',left,y+19,3,3)
 paint(ctx,'#34485f',right,y+19,3,3)
 paint(ctx,'#2c2733',left,y+22,4,2)
 paint(ctx,'#2c2733',right,y+22,4,2)
 if(facingLeft)ctx.restore()
}

function drawCat(ctx,x,y,walking,step,facingLeft=false,wagging=false){
 if(facingLeft){ctx.save();ctx.translate(x*2+19,0);ctx.scale(-1,1)}
 // Ginger tabby, cream paws and a raised tail.
 paint(ctx,'#c6844e',x+(wagging&&step?2:0),y+1,2,5)
 paint(ctx,'#e5ad68',x+1,y+5,5,2)
 paint(ctx,'#e7a963',x+4,y+5,10,6)
 paint(ctx,'#cf8a52',x+6,y+5,2,3)
 paint(ctx,'#cf8a52',x+10,y+5,2,3)
 paint(ctx,'#e7a963',x+12,y+2,7,8)
 paint(ctx,'#e7a963',x+12,y,2,4)
 paint(ctx,'#e7a963',x+17,y,2,4)
 paint(ctx,'#c68161',x+13,y+1,1,2)
 paint(ctx,'#c68161',x+17,y+1,1,2)
 paint(ctx,'#332e35',x+17,y+5,1,1)
 paint(ctx,'#f5d4ae',x+16,y+7,3,2)
 const front=walking&&step?x+14:x+12
 const back=walking&&!step?x+4:x+6
 paint(ctx,'#f5d4ae',front,y+10,2,3)
 paint(ctx,'#f5d4ae',back,y+10,2,3)
 if(facingLeft)ctx.restore()
}

function pettingPassenger(ctx,x,y,stroke){
 // A crouching pose with one hand reaching toward the cat.
 paint(ctx,'#2a2632',x+2,y,7,3)
 paint(ctx,'#47363b',x+4,y+2,6,5)
 paint(ctx,'#f0c09b',x+1,y+3,6,5)
 paint(ctx,'#4b3739',x+1,y+4,1,1)
 paint(ctx,'#dfa989',x+4,y+8,3,2)
 paint(ctx,'#ae685e',x+9,y+9,4,7)
 paint(ctx,'#5bbaa5',x+3,y+9,8,8)
 paint(ctx,'#8dd1bb',x+3,y+9,3,2)
 paint(ctx,'#4b938b',x+1,y+11,4,3)
 paint(ctx,'#eac0a0',x-4,y+12+(stroke?1:0),6,2)
 paint(ctx,'#34485f',x+4,y+16,7,3)
 paint(ctx,'#40546c',x+1,y+18,8,3)
 paint(ctx,'#34485f',x+8,y+19,3,2)
 paint(ctx,'#2c2733',x+1,y+21,4,2)
 paint(ctx,'#2c2733',x+9,y+21,4,2)
}

function pixelHeart(ctx,x,y){
 paint(ctx,'#ff9b91',x,y,2,2)
 paint(ctx,'#ff9b91',x+3,y,2,2)
 paint(ctx,'#ff7868',x,y+2,5,1)
 paint(ctx,'#ff7868',x+1,y+3,3,1)
 paint(ctx,'#ff7868',x+2,y+4,1,1)
}

function restingTogether(ctx,elapsed,moving){
 const interaction=moving?(elapsed-3.5)%7:1.5
 const petting=interaction<3.6
 const stroke=moving&&Math.floor(interaction*3)%2===1
 if(petting){
  drawCat(ctx,189+(stroke?1:0),57,false,stroke,false,true)
  pettingPassenger(ctx,208,47,stroke)
  if(interaction>.9&&interaction<2.9)pixelHeart(ctx,202,43-Math.floor((interaction-.9)*3))
 }else{
  drawPassenger(ctx,208,46,false,false,true)
  drawCat(ctx,189,57,false,stroke,false,true)
 }
}

function passengers(ctx,elapsed,moving){
 if(!moving||elapsed>=3.5){restingTogether(ctx,elapsed,moving);return}
 const personProgress=moving?Math.min(1,elapsed/3):1
 const catProgress=moving?Math.max(0,Math.min(1,(elapsed-.5)/3)):1
 const walking=moving&&personProgress<1
 const catWalking=moving&&catProgress<1
 const step=Math.floor(elapsed*5)%2===1
 drawPassenger(ctx,163+Math.floor(personProgress*45),46-(walking&&step?1:0),walking,step)
 drawCat(ctx,153+Math.floor(catProgress*36),57-(catWalking&&!step?1:0),catWalking,step)
}

function boardingPassengers(ctx,progress){
 const catProgress=Math.min(1,progress/.72)
 const personProgress=Math.min(1,Math.max(0,(progress-.12)/.86))
 const step=Math.floor(progress*20)%2===1
 if(catProgress<1)drawCat(ctx,189-Math.floor(catProgress*36),57-(step?1:0),true,step,true)
 if(personProgress<1)drawPassenger(ctx,208-Math.floor(personProgress*45),46-(step?1:0),true,step,true)
}

function drawScene(ctx,elapsed,focus,progress,moving,day,boardingProgress=null,restElapsed=elapsed,departureElapsed=6,arrivalProgress=null,travelSeconds=null){
 const departureProgress=Math.max(0,Math.min(1,departureElapsed/6))
 const departing=focus&&moving&&departureProgress<1
 const arriving=focus&&moving&&arrivalProgress!==null
 const arrivalDistance=arriving?(1-arrivalProgress)**2:1
 const travel=travelSeconds??elapsed
 const movingScenery=moving&&(focus||travelSeconds!==null)
 landscape(ctx,travel,movingScenery,day)
 if(!focus)station(ctx,elapsed,day)
 if(departing||arriving){
  // A station leaves the camera when departing and enters from the right when arriving.
  const offset=departing?-Math.floor(WIDTH*departureProgress**1.35):Math.floor(WIDTH*arrivalDistance)
  ctx.save()
  ctx.translate(offset,0)
  station(ctx,elapsed,day)
  ctx.restore()
 }
 rails(ctx,travel,movingScenery,day)
 const x=focus?14+Math.floor((20+progress*36)*(departing?departureProgress:arrivalDistance)):14
 train(ctx,x,travel,moving&&focus&&(!arriving||arrivalProgress<1))
 if(!focus){
  if(boardingProgress!==null&&moving)boardingPassengers(ctx,boardingProgress)
  else passengers(ctx,restElapsed,moving)
 }
}

export default function PixelTrainScene({slot}){
 const canvas=useRef(null)
 useEffect(()=>{
  const context=canvas.current?.getContext('2d')
  if(!context)return
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame,last=-Infinity
  const started=performance.now()
  const draw=now=>{
   if(now-last>=80){
    const elapsed=preference.matches?0:(now-started)/1000
    const timestamp=Date.now()
    const progress=Math.max(0,Math.min(1,(timestamp-slot.start)/(slot.focusEnd-slot.start)))
    const untilDeparture=slot.end-timestamp
    const boardingProgress=!slot.focus&&untilDeparture<=4000?Math.max(0,Math.min(1,1-untilDeparture/4000)):null
    const restElapsed=Math.max(0,(timestamp-slot.focusEnd)/1000)
    const departureElapsed=Math.max(0,(timestamp-slot.start)/1000)
    const focusSeconds=(slot.focusEnd-slot.start)/1000
    const focusElapsed=Math.min(focusSeconds,departureElapsed)
    const slowingElapsed=Math.max(0,focusElapsed-(focusSeconds-6))
    const arrivalProgress=slot.focus&&slowingElapsed>0?Math.min(1,slowingElapsed/6):null
    // Integrate the speed during the slowdown so the passing landscape stops smoothly.
    const previousTrips=Math.floor(slot.start/(slot.end-slot.start))
    const travelSeconds=previousTrips*(focusSeconds-3)+focusElapsed-slowingElapsed**2/12
    drawScene(context,elapsed,slot.focus,progress,!preference.matches,trainSceneIsDaytime(timestamp),boardingProgress,restElapsed,departureElapsed,arrivalProgress,travelSeconds)
    last=now
   }
   frame=requestAnimationFrame(draw)
  }
  draw(started)
  return ()=>cancelAnimationFrame(frame)
 },[slot.start,slot.focusEnd,slot.focus])
 return <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="scheduled-pixel-scene" role="img"
  aria-label={slot.focus?'像素列车行驶中':'像素列车停靠，小人与小猫在站台休息'}/>
}
