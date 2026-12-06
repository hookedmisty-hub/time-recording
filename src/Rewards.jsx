import TemporalInput from './TemporalInput.jsx'
import {useEffect,useMemo,useRef,useState} from 'react'
import RewardWizard from './RewardWizard.jsx'
import {workCategory} from './categories.js'
import {calculateRewards,hasRewardRules,money as formatMoney,rewardRule,WEEKLY_MINUTES,shiftDay,updateRestDays,couponCost,annualCouponAvailable,makeRedemption,REWARD_KEY} from './rewards.js'
const pretty=m=>`${Math.floor(m/60)}小时${m%60?`${m%60}分`:''}`
export function RewardRules({categories,state,today,onClose}){
 const rule=rewardRule(state,today),money=cents=>formatMoney(cents,rule.currency)
 const core=workCategory(categories,'core').name
 const auxiliary=workCategory(categories,'research').name
 const dialog=useRef(null)
 useEffect(()=>{dialog.current.showModal()},[])
 return <dialog ref={dialog} className="modal reward-rules" aria-labelledby="reward-rules-title" onClose={onClose}>
  <div className="modal-header"><h2 id="reward-rules-title">心愿奖励规则</h2><form method="dialog"><button className="close" aria-label="关闭规则">✕</button></form></div>
  {!hasRewardRules(state)?<p className="import-help">尚未制定奖励规则。请在心愿奖励页面点击「设置奖励规则」开始。</p>:<ul>
   <li><strong>奖励额度</strong>从 {state.startDate} 起累计。「{auxiliary}」每小时 {money(rule.rate)}，「{core}」每小时 {money(rule.rate*(1+rule.coreBonus/100))}，包含 {rule.coreBonus}% 加成。每日金额四舍五入到小数点后两位。</li>
   <li><strong>目标与连续加成</strong>目标按两类实际时长合计。每日目标最低 5 小时，未设置时按 5 小时计算。第 1 天达标无连续加成，第 2 天起每天增加 {rule.streakStep}%，最高 {rule.streakMax}%，乘在当天总奖励上。过去未达标的一天会中断连续天数。每周 {WEEKLY_MINUTES/60} 小时目标用于查看进度。</li>
   <li><strong>休息日</strong>每周（周一至周日）可设一天休息日，休息日到来前可以改期或取消。休息日达标照常计入连续天数，未达标也不会中断。工作时长照常计入奖励。</li>
   <li><strong>兑换</strong>所有心愿共享余额。确认兑换会扣除相应额度并保存兑换记录。这是购买资格记录，不会下单或付款。</li>
   <li><strong>年度大件奖励券</strong>{rule.couponMinimum?`每个自然年一次，适用于标价至少 ${money(rule.couponMinimum)} 的心愿。使用后所需额度为标价的 ${rule.couponPercent}%，确认兑换时消耗，当年未使用不结转。`:'当前未开启。'}</li>
   <li><strong>记录调整</strong>修改记录或目标会重算尚未结算的奖励。已结算额度会保留，重叠时段只计算一次。若累计奖励低于已兑换额度，可用余额显示为零。</li>
  </ul>}
 </dialog>
}
export default function Rewards({records,categories,goals,state,onSave,today,onBackup}){
 const summary=useMemo(()=>calculateRewards(records,categories,goals,state,today),[records,categories,goals,state,today])
 const rule=rewardRule(state,today),money=cents=>formatMoney(cents,rule.currency)
 const currencyLabel=rule.currency==='CNY'?'人民币':'美元'
 const [showWizard,setShowWizard]=useState(false)
 const [useCoupon,setUseCoupon]=useState(false)
 const couponAvailable=annualCouponAvailable(state,today)
 const [form,setForm]=useState({name:'',price:'',url:''}),[editing,setEditing]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirm,setConfirm]=useState(null),[restDate,setRestDate]=useState(shiftDay(today,1))
 const persist=(next,message)=>{try{const latest=JSON.parse(localStorage.getItem(REWARD_KEY)||'null');if(latest&&JSON.stringify(latest)!==JSON.stringify(state))throw new Error('奖励数据已在其他页面改变，请刷新后再操作。');onSave(next);setError('');setMessage(message);return true}catch(err){setConfirm(null);setError(err.message==='奖励数据已在其他页面改变，请刷新后再操作。'?err.message:'保存失败，浏览器存储不可用。');return false}}
 const saveWish=e=>{e.preventDefault();const cents=Math.round(Number(form.price)*100);if(!form.name.trim()||!Number.isSafeInteger(cents)||cents<=0||cents>100000000)return setError('请填写物品名称和有效的价格。');let url=form.url.trim();if(url){try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol))throw new Error()}catch{return setError('物品链接需以 https:// 或 http:// 开头。')}}const item={id:editing||crypto.randomUUID(),name:form.name.trim(),cents,url};if(persist({...state,wishlist:editing?state.wishlist.map(w=>w.id===editing?item:w):[...state.wishlist,item]},'心愿已保存。')){setEditing(null);setForm({name:'',price:'',url:''})}}
 const redeem=()=>{try{const item=state.wishlist.find(w=>w.id===confirm?.id);if(summary.overdrawn)throw new Error('请核对历史记录。');const redemption=makeRedemption(item,state,today,useCoupon,summary.balance,crypto.randomUUID());if(persist({...state,wishlist:state.wishlist.filter(w=>w.id!==item.id),redemptions:[...state.redemptions,redemption]},`已兑换，扣除 ${money(redemption.cents)}。`))setConfirm(null)}catch(err){setConfirm(null);setError(err.message)}}
 const toggleRest=()=>{
  try{
   const restDays=updateRestDays(state.restDays,restDate,today)
   persist({...state,restDays},state.restDays.includes(restDate)?'已取消休息日。':'休息日已保存。')
  }catch(err){setError(err.message)}
 }
 if(!hasRewardRules(state))return <section className="card reward-intro">
  <div className="card-title"><h2>心愿奖励</h2><button className="secondary" onClick={onBackup}>备份全部数据</button></div>
  <p className="import-help">先制定奖励规则。保存后，从当天的重点工作开始累计奖励。</p>
  <button className="primary" onClick={()=>setShowWizard(true)}>设置奖励规则</button>
  {error&&<p className="form-error" role="alert">{error}</p>}
  {showWizard&&<RewardWizard categories={categories} state={state} summary={summary} today={today} onClose={()=>setShowWizard(false)} onSave={next=>{if(persist(next,'奖励规则已保存。'))setShowWizard(false)}}/>}
 </section>
 return <><section className="card reward-intro"><div className="card-title"><h2>心愿奖励 · 心愿清单</h2><div className="backup-actions"><button className="secondary" onClick={()=>setShowWizard(true)}>设置奖励规则</button><button className="secondary" onClick={onBackup}>备份全部数据</button></div></div>{state.pending&&state.pending.date>today&&<p className="import-help">新规则将于 {state.pending.date} 生效，今天仍按当前规则累计。</p>}<div className="metrics"><div className="metric"><span>可用奖励额度</span><strong>{money(summary.balance)}</strong><small>累计 {money(summary.earned)} · 已兑换 {money(summary.spent)}</small></div><div className="metric"><span>连续达标</span><strong>{summary.streak} 天</strong><small>今日加成 {summary.todayBonus}% · 未达标仍有基础额度</small></div><div className="metric"><span>本周重点工作 · 周一至今天</span><strong>{pretty(summary.weekMinutes)}</strong><small>目标 35 小时 · 还差 {pretty(Math.max(0,WEEKLY_MINUTES-summary.weekMinutes))}</small><progress aria-label="每周35小时工作进度" max={WEEKLY_MINUTES} value={Math.min(summary.weekMinutes,WEEKLY_MINUTES)}/></div></div>{summary.overdrawn>0&&<p className="form-error">记录修改后，已兑换额度超出当前累计 {money(summary.overdrawn)}。可用余额暂为零，请核对历史记录；兑换记录不会自动删除。</p>}</section>
 <section className="card reward-section"><h2>年度大件奖励券</h2><p>{rule.couponMinimum?`${today.slice(0,4)} 年剩余 ${couponAvailable?1:0} 次。`:'当前未开启。'}</p></section><section className="card reward-section"><h2>{editing?'编辑心愿':'添加心愿'}</h2><form className="wish-form" onSubmit={saveWish}><label>物品名称<input aria-label="心愿物品名称" maxLength={100} required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>价格（{currencyLabel}）<input aria-label={`心愿物品价格（${currencyLabel}）`} type="number" min="0.01" max="1000000" step="0.01" required value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label><label>物品链接（可选）<input aria-label="心愿物品链接" type="url" value={form.url} onChange={e=>setForm({...form,url:e.target.value})}/></label><div className="backup-actions"><button className="primary" type="submit">{editing?'保存心愿':'添加心愿'}</button>{editing&&<button className="secondary" type="button" onClick={()=>{setEditing(null);setForm({name:'',price:'',url:''})}}>取消编辑</button>}</div></form>{error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="import-message" role="status">{message}</p>}</section>
 <section className="reward-wishes">{state.wishlist.length?state.wishlist.map(item=><article className="card" key={item.id}><div className="card-title"><h2>{item.name}</h2><strong>{money(item.cents)}</strong></div>{item.url&&<a href={item.url} target="_blank" rel="noreferrer">查看物品</a>}<p>{summary.balance>=item.cents?'普通兑换已解锁':`普通兑换还差 ${money(item.cents-summary.balance)}`}</p><progress aria-label={`${item.name} 解锁进度`} max={item.cents} value={Math.min(item.cents,summary.balance)}/><p className="import-help">共享余额 {money(summary.balance)} / {money(item.cents)}</p><div className="backup-actions">{rule.couponMinimum>0&&item.cents>=rule.couponMinimum&&<><p>年度券门槛：<strong>{money(couponCost(item.cents,rule.couponPercent))}</strong> · {couponAvailable?(summary.balance>=couponCost(item.cents,rule.couponPercent)?'年度券兑换已解锁':`还差 ${money(couponCost(item.cents,rule.couponPercent)-summary.balance)}`):'本年度券已用完'}</p><button className="primary" disabled={!couponAvailable||summary.balance<couponCost(item.cents,rule.couponPercent)||summary.overdrawn>0} onClick={()=>{setUseCoupon(true);setConfirm(item)}}>使用年度券兑换</button></>}<button className="primary" disabled={summary.balance<item.cents||summary.overdrawn>0} onClick={()=>{setUseCoupon(false);setConfirm(item)}}>普通兑换</button><button className="secondary" onClick={()=>{setEditing(item.id);setForm({name:item.name,price:String(item.cents/100),url:item.url})}}>编辑心愿</button><button className="secondary" onClick={()=>{if(persist({...state,wishlist:state.wishlist.filter(w=>w.id!==item.id)},'已移除心愿，余额保留。')&&editing===item.id){setEditing(null);setForm({name:'',price:'',url:''})}}}>移除心愿</button></div></article>):<div className="card empty">添加想奖励自己的物品，多个心愿共享同一笔余额。</div>}</section>
 <section className="card reward-section"><h2>预设休息日</h2><div className="rest-controls"><label>日期<TemporalInput aria-label="休息日日期" type="date" min={shiftDay(today,1)} value={restDate} onChange={e=>setRestDate(e.target.value)}/></label><button className="secondary" onClick={toggleRest}>{state.restDays.includes(restDate)?'取消该休息日':'设为休息日'}</button></div><p className="import-help">每周限一天。选择同一周的另一个日期可改期。<br/>已设：{state.restDays.length?state.restDays.join('、'):'暂无'}</p></section>
 <section className="card reward-section"><h2>每日奖励明细 · 最近 30 天</h2><div className="project-table-wrap"><table className="project-table"><thead><tr><th>日期</th><th>工作时长</th><th>{workCategory(categories,'core').name}</th><th>每日目标</th><th>状态</th><th>连续加成</th><th>获得额度</th></tr></thead><tbody>{summary.days.slice(-30).reverse().map(d=><tr key={d.date}><th>{d.date}</th><td>{pretty(d.minutes)}</td><td>{pretty(Math.round(d.coreMinutes))}</td><td>{d.target?pretty(d.target):'未设置'}</td><td>{d.restDay?(d.met?'休息日 · 达标':'休息日'):d.met?'达标':d.date===today?'进行中':'未达标'}</td><td>{d.bonus}%</td><td>{money(d.cents)}</td></tr>)}</tbody></table></div></section>
 <section className="card reward-section"><h2>兑换记录</h2>{state.redemptions.length?state.redemptions.slice().reverse().map(item=><div className="redemption" key={item.id}><span>{item.date} · {item.name}{item.annualCouponYear?` · ${item.annualCouponYear}年度券`:''}</span><strong>−{money(item.cents)}</strong></div>):<p className="import-help">暂无兑换记录。兑换只扣奖励额度，不会进行真实购买。</p>}</section>
 {showWizard&&<RewardWizard categories={categories} state={state} summary={summary} today={today} onSave={next=>persist(next,'奖励规则已保存。')} onClose={()=>setShowWizard(false)}/>}
 {confirm&&<div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="redeem-title"><h2 id="redeem-title">确认兑换奖励</h2><p>兑换「{confirm.name}」将扣除 {money(useCoupon?couponCost(confirm.cents,rule.couponPercent):confirm.cents)}，预计剩余 {money(Math.max(0,summary.balance-(useCoupon?couponCost(confirm.cents,rule.couponPercent):confirm.cents)))}。</p><p className="import-help">{useCoupon?'本次消耗本年度唯一一次奖励券；取消不消耗。':''}物品会移到兑换记录，不会实际付款。</p><div className="actions"><button className="secondary" onClick={()=>setConfirm(null)}>取消</button><button className="primary" onClick={redeem}>确认兑换</button></div></section></div>}</>
}
