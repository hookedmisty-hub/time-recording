import {useEffect,useRef,useState} from 'react'
import {loadMindfulnessAudio,saveMindfulnessAudio} from './mindfulnessAudioStorage.js'

const MINIMUM_SESSION_MS=5*60_000
const audioExtensions=/\.(aac|aif|aiff|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i
const playbackError='无法播放这个音频，请在「管理设置」中更换文件。'

export default function useMindfulnessAudio(recordMindfulness){
 const [file,setFile]=useState(null)
 const [busy,setBusy]=useState(true)
 const [session,setSession]=useState(null)
 const [now,setNow]=useState(0)
 const [message,setMessage]=useState('')
 const picker=useRef(null)
 const audio=useRef(null)
 const active=useRef(null)
 const running=session!==null&&session.finishedAt===null
 const elapsed=session?Math.max(0,Math.floor(((session.finishedAt??now)-session.startedAt)/1000)):null

 useEffect(()=>{
  let current=true
  loadMindfulnessAudio().then(saved=>{
   if(current)setFile(saved??null)
  }).catch(()=>{
   if(current)setMessage('无法读取此浏览器保存的正念音频。')
  }).finally(()=>{
   if(current)setBusy(false)
  })
  return ()=>{current=false}
 },[])

 useEffect(()=>{
  if(!running)return
  const refresh=()=>setNow(Date.now())
  const interval=window.setInterval(refresh,250)
  document.addEventListener('visibilitychange',refresh)
  return ()=>{
   window.clearInterval(interval)
   document.removeEventListener('visibilitychange',refresh)
  }
 },[running])

 useEffect(()=>{
  if(!file)return
  const url=URL.createObjectURL(file)
  const player=new Audio(url)
  const fail=()=>{if(active.current)setMessage(playbackError)}
  audio.current=player
  player.addEventListener('error',fail)
  return ()=>{
   audio.current=null
   player.removeEventListener('error',fail)
   player.pause()
   player.removeAttribute('src')
   player.load()
   URL.revokeObjectURL(url)
  }
 },[file])

 function chooseFile(){
  if(!active.current)picker.current.click()
 }

 async function saveFile(event){
  const selected=event.currentTarget.files[0]
  event.currentTarget.value=''
  if(!selected||active.current)return
  if(!selected.size||(!selected.type.startsWith('audio/')&&!audioExtensions.test(selected.name))){
   setMessage('请选择一个有效的音频文件，例如 MP3 或 WAV。')
   return
  }
  setBusy(true)
  try{
   await saveMindfulnessAudio(selected)
   setFile(selected)
   setMessage('正念音频已保存，点击 🧘 播放。')
  }catch{
   setMessage('正念音频保存失败，请检查浏览器的存储空间后重试。')
  }finally{setBusy(false)}
 }

 function updateSession(next){
  active.current=next
  setSession(next)
 }

 function finish(player,current){
  const stopped=current.finishedAt===null?{...current,finishedAt:Date.now()}:current
  player.pause()
  player.currentTime=0
  setMessage('')
  try{
   if(stopped.finishedAt-stopped.startedAt>=MINIMUM_SESSION_MS){
    const status=recordMindfulness(stopped)
    if(status==='covered')setMessage('这段时间已有活动记录。')
    if(status==='partial')setMessage('已记录尚未覆盖的正念时段。')
   }
   updateSession(null)
  }catch{
   updateSession(stopped)
   setMessage('正念记录保存失败，请再点一次 🧘 重试。')
  }
 }

 function toggle(){
  const player=audio.current
  if(!file){chooseFile();return}
  if(!player)return
  if(active.current){finish(player,active.current);return}
  setMessage('')
  const startedAt=Date.now()
  const next={id:crypto.randomUUID(),startedAt,finishedAt:null}
  setNow(startedAt)
  updateSession(next)
  void player.play().catch(error=>{
   if(active.current===next&&audio.current===player){
    updateSession(null)
    if(error.name!=='AbortError')setMessage(playbackError)
   }
  })
 }

 return {file,busy,elapsed,savePending:session!==null&&!running,message,picker,chooseFile,saveFile,toggle}
}
