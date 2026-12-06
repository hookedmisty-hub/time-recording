import TemporalInput from './TemporalInput.jsx'
import {Check,Pencil,Trash2,X} from 'lucide-react'
import {useEffect,useState} from 'react'

const timeKeys=['dueAt','milestoneAt','completedAt']

function localInput(value){
 if(!value)return ''
 const instant=new Date(value)
 const local=new Date(instant.getTime()-instant.getTimezoneOffset()*60000)
 return local.toISOString().slice(0,16)
}

function fromLocal(value){
 if(!value)return null
 const date=new Date(value)
 if(!Number.isFinite(date.getTime())||localInput(date.toISOString())!==value){
  throw new Error('该时间在本机时区无效，请选择其他时间。')
 }
 return date.toISOString()
}

export default function DeliverableEditor({project,items,records,onChange,onRemove}){
 const [now,setNow]=useState(()=>Date.now())
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer)},[])
 const [draft,setDraft]=useState(null)
 const [times,setTimes]=useState({})
 const [error,setError]=useState('')
 const [deleteItemId,setDeleteItemId]=useState(null)
 const busy=Boolean(draft)||items.some(item=>item.id===deleteItemId)
 const pending=items.filter(item=>!item.completedAt)
 const completed=items.filter(item=>item.completedAt)
 const savedItem=items.find(item=>item.id===draft?.id)
 const update=patch=>{setDraft(old=>({...old,...patch}));setError('')}
 const open=item=>{
  setDraft(item)
  setTimes(item?Object.fromEntries(timeKeys.map(key=>[key,localInput(item[key])])):{})
  setError('')
 }
 const setTimeInput=(key,value)=>{setTimes(current=>({...current,[key]:value}));setError('')}
 const requestDelete=id=>{setDeleteItemId(id);setError('')}
 const save=e=>{
  e.preventDefault()
  const name=draft.name.trim(),milestoneName=draft.milestoneName.trim()
  if(!name)return setError('请输入交付项名称。')
  const item={...draft,name,milestoneName}
  try{
   for(const key of timeKeys){
    const value=times[key]
    item[key]=value===localInput(draft[key])?draft[key]:fromLocal(value)
   }
  }catch(err){return setError(err.message)}
  if(item.milestoneAt&&!milestoneName)return setError('请填写阶段成果名称，或清除达成时间。')
  try{onChange(item)}catch{return setError('保存失败，请检查浏览器存储后重试。')}
  open(null)
 }
 const remove=id=>{
  try{onRemove(id)}catch{return setError('删除失败，请检查浏览器存储后重试。')}
  requestDelete(null)
 }
 const setTime=(key,value)=>{
  setTimeInput(key,localInput(value))
  update({[key]:value})
 }
 const timeField=(label,key,markLabel,clearLabel)=><div className="deliverable-time-field">
  <label htmlFor={draft.id+'-'+key}>{label}</label>
  <div className="deliverable-time-controls">
   <TemporalInput id={draft.id+'-'+key} type="datetime-local" value={times[key]} onChange={e=>setTimeInput(key,e.target.value)}/>
   {markLabel&&<button type="button" className="deliverable-time-action mark" aria-label={markLabel} title={markLabel+'（记为现在）'} onClick={()=>setTime(key,new Date().toISOString())}>
    <Check size={16} aria-hidden="true"/>
   </button>}
   <button type="button" className="deliverable-time-action" aria-label={clearLabel??'清除'+label} title={clearLabel??'清除'+label} onClick={()=>setTime(key,null)}>
    <X size={15} aria-hidden="true"/>
   </button>
  </div>
 </div>
 const itemRow=item=><div className="category-row deliverable-item" key={item.id}>
  <div className="deliverable-item-copy">
   <strong>{item.name}</strong>
   <p className="deliverable-item-meta">{item.dueAt&&<><span className={!item.completedAt&&Date.parse(item.dueAt)<now?'deliverable-overdue':undefined}>截止 {localInput(item.dueAt).replace('T',' ')}</span> · </>}{item.milestoneAt?`${item.milestoneName} ${localInput(item.milestoneAt).replace('T',' ')} · `:''}{item.completedAt?`完成 ${localInput(item.completedAt).replace('T',' ')}`:'进行中'} · {records.filter(r=>r.deliverableId===item.id).length} 条记录</p>
  </div>
  <div className="deliverable-item-actions">
   <button type="button" className="icon-btn" aria-label={`编辑 ${item.name}`} title="编辑交付项" disabled={busy} onClick={()=>open(item)}>
    <Pencil size={16} aria-hidden="true"/>
   </button>
   <button type="button" className="icon-btn deliverable-delete" aria-label={`删除交付项 ${item.name}`}
    aria-expanded={deleteItemId===item.id} disabled={busy&&deleteItemId!==item.id}
    onClick={()=>requestDelete(deleteItemId===item.id?null:item.id)}>
    <Trash2 size={16} aria-hidden="true"/>
   </button>
  </div>
  {deleteItemId===item.id&&<div className="deliverable-delete-prompt">
   <p className="import-help deliverable-delete-message" role="status">
    确定删除「{item.name}」？关联的时间记录和计划会保留，并解除关联。
   </p>
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="actions">
    <button type="button" className="secondary" autoFocus onClick={event=>{
     event.currentTarget.closest('.deliverable-item').querySelector('.deliverable-delete').focus()
     requestDelete(null)
    }}>取消删除</button>
    <button type="button" className="secondary deliverable-delete-confirm" onClick={()=>remove(item.id)}>确认删除</button>
   </div>
  </div>}
 </div>
 const add=()=>open({id:crypto.randomUUID(),projectId:project.id,name:'',dueAt:null,milestoneName:'',milestoneAt:null,completedAt:null})
 return <section className="card">
  <div className="card-title"><h2>{project.name}{project.archived?'（已归档）':''}</h2>
   <button className="secondary" disabled={busy} onClick={add}>＋ 新增交付项</button>
  </div>
  {draft?<form className="category-row deliverable-form" key={draft.id} onSubmit={save}>
   <div className="deliverable-fields">
   <label>交付项名称<input required maxLength={100} value={draft.name} onChange={e=>update({name:e.target.value})}/></label>
   {timeField('截止时间（DDL）','dueAt','', '清除截止时间')}
   </div>
   <div className="deliverable-progress">
    <details className="deliverable-option" open={Boolean(savedItem?.milestoneName||savedItem?.milestoneAt)}>
     <summary>阶段成果（可选）</summary>
     <div className="deliverable-option-fields">
      <div className="deliverable-fields">
       <label>阶段成果名称<input maxLength={100} placeholder="例如：初稿可读" value={draft.milestoneName} onChange={e=>update({milestoneName:e.target.value})}/></label>
       {timeField('阶段成果达成时间','milestoneAt','标记阶段成果达成','清除达成时间')}
      </div>
     </div>
    </details>
    <details className="deliverable-option" open={Boolean(savedItem?.completedAt)}>
     <summary>最终完成（可选）</summary>
     <div className="deliverable-option-fields">
      {timeField('交付项完成时间','completedAt','标记交付项完成','清除完成时间')}
      <p className="import-help">需要提交的交付项，请填写实际提交时间。</p>
     </div>
    </details>
   </div>
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="actions">
    <button type="button" className="secondary" onClick={()=>open(null)}>取消编辑</button>
    <button type="submit" className="primary">保存交付项</button>
   </div>
  </form>:null}
  {pending.length>0?<div className="category-list deliverable-list">{pending.map(itemRow)}</div>:<p className="import-help">暂无进行中的交付项。</p>}
  {completed.length>0&&<details className="archived-projects">
   <summary>已完成（{completed.length}）</summary>
   <div className="category-list deliverable-list">{completed.map(itemRow)}</div>
  </details>}
 </section>
}
