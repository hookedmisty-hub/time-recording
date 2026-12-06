const DATABASE='time-recording-mindfulness-v1'
const STORE='audio'
const TRACK='track'

async function accessTrack(mode,action){
 const database=await new Promise((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,1)
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE)
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
 })
 try{
  return await new Promise((resolve,reject)=>{
   const transaction=database.transaction(STORE,mode)
   const request=action(transaction.objectStore(STORE))
   transaction.oncomplete=()=>resolve(request.result)
   transaction.onerror=transaction.onabort=()=>reject(transaction.error)
  })
 }finally{database.close()}
}

export const loadMindfulnessAudio=()=>accessTrack('readonly',store=>store.get(TRACK))
export const saveMindfulnessAudio=file=>accessTrack('readwrite',store=>store.put(file,TRACK))
export const clearMindfulnessAudio=()=>globalThis.indexedDB&&accessTrack('readwrite',store=>store.clear())
