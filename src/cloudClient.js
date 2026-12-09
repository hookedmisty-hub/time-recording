import {createClient} from '@supabase/supabase-js'
export const CLOUD_URL='https://tzelzjjoupexnukkoplr.supabase.co'
export const CLOUD_KEY='sb_publishable_R-hUZb57rNVSKmBUwT5UKQ_M8L7Ch4y'
const callbackUrl=new URL(window.location.href)
const callbackHash=new URLSearchParams(callbackUrl.hash.slice(1))
export const authLinkExpired=[callbackUrl.searchParams,callbackHash].some(params=>params.get('error_code')==='otp_expired')
if(authLinkExpired){
 for(const field of ['error','error_code','error_description']){
  callbackUrl.searchParams.delete(field)
  callbackHash.delete(field)
 }
 callbackUrl.hash=callbackHash.toString()
 window.history.replaceState(window.history.state,'',callbackUrl)
}
export const cloudClient=createClient(CLOUD_URL,CLOUD_KEY)
// Recovery can finish during SDK initialization, before React subscribes.
let recoveryUserId=null
cloudClient.auth.onAuthStateChange((event,session)=>{
 if(event==='PASSWORD_RECOVERY')recoveryUserId=session?.user.id??null
 else if(session?.user.id!==recoveryUserId)recoveryUserId=null
})
export const isPasswordRecovery=session=>Boolean(recoveryUserId&&session?.user.id===recoveryUserId)
export const finishPasswordRecovery=()=>{recoveryUserId=null}
// A request uses one captured account token throughout, even if another tab signs out.
export function accountClient(token){
  return createClient(CLOUD_URL,CLOUD_KEY,{accessToken:async()=>token,auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
}
