import {useState} from 'react'
import {PlannedTodos,summarizeDailyTodos} from './ActivityPlanner.jsx'
import {plannedTodoRows} from './activityOutline.js'
import {Check,Plus,Trash2,Pencil,ListTodo,PanelLeftClose} from 'lucide-react'
export default function TodoList({items,onChange,viewFirst=false,activityPlan,onCollapse,allowQuickAdd=false}){
 const planned=plannedTodoRows(activityPlan?.activities??[])
 const {done,total}=summarizeDailyTodos(items,planned)
 const [editingList,setEditingList]=useState(false)
 const canEdit=!viewFirst||editingList
 const canAdd=canEdit||allowQuickAdd
 const [editing,setEditing]=useState(null)
 const [text,setText]=useState(''),[error,setError]=useState('')
 const save=next=>{try{onChange(next);setError('');return true}catch{setError('待办保存失败，浏览器存储不可用。');return false}}
 const finishEdit=()=>{if(!editing)return;const value=editing.text.trim();if(!value){setError('待办内容不能为空。');setEditing(null);return}if(save(items.map(x=>x.id===editing.id?{...x,text:value}:x)))setEditing(null)}
 const add=e=>{e.preventDefault();if(items.length>=5||!text.trim())return;if(save([...items,{id:crypto.randomUUID(),text:text.trim(),done:false}]))setText('')}
 const toggle=item=>save(items.map(x=>x.id===item.id?{...x,done:!x.done}:x))
 const renderQuick=entries=>entries.length>0&&<ul className="todo-list">
  {entries.map(item=><li key={item.id}>
   <div className="todo-item-content">
    <input type="checkbox" aria-label={`完成待办：${item.text}`} checked={item.done} onChange={()=>toggle(item)}/>
    {canEdit&&editing?.id===item.id?<input className="todo-edit-input" aria-label="编辑当日待办" autoFocus maxLength={160}
     value={editing.text} onChange={e=>setEditing({...editing,text:e.target.value})} onBlur={finishEdit}
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();finishEdit()}if(e.key==='Escape'){e.preventDefault();setEditing(null)}}}/>
     :<button type="button" className={`activity-title-button${item.done?' todo-title-done':''}`}
      aria-pressed={item.done} onClick={()=>toggle(item)}>{item.text}</button>}
   </div>
   {canEdit&&<div className="todo-item-tools">
    <button type="button" className="icon-btn" aria-label={`编辑待办：${item.text}`}
     onClick={()=>setEditing({id:item.id,text:item.text})}><Pencil size={14}/></button>
    <button type="button" className="icon-btn" aria-label={`删除待办：${item.text}`}
     onMouseDown={e=>e.preventDefault()}
     onClick={()=>{if(save(items.filter(x=>x.id!==item.id))&&editing?.id===item.id)setEditing(null)}}><Trash2 size={14}/></button>
   </div>}
  </li>)}
 </ul>
 return <section className={`card todo-card${viewFirst?(editingList?' is-editing':' is-viewing'):''}`}>
  <div className="card-title">
   {onCollapse&&<button type="button" className="icon-btn focus-todo-collapse" aria-label="收起当日待办" title="收起当日待办" aria-expanded="true" aria-controls="focus-todo-panel" onClick={onCollapse}><PanelLeftClose size={17} aria-hidden="true"/></button>}
   <h2><ListTodo className="todo-heading-icon" size={17} aria-hidden="true"/>当日待办</h2>
   <span>{done} / {total} 已完成</span>
   {viewFirst&&<button type="button" className="icon-btn todo-mode-button"
    aria-label={editingList?'结束编辑待办':'编辑待办清单'}
    title={editingList?'结束编辑':'编辑待办清单'}
    onClick={()=>{setEditingList(!editingList);setEditing(null)}}>
    {editingList?<Check size={16}/>:<Pencil size={15}/>}
   </button>}
  </div>
  {planned.length>0&&<PlannedTodos activityPlan={activityPlan}/>}
  {(items.length>0||canAdd)&&<section className="todo-quick" aria-label="快捷待办">
   {planned.length>0&&<h3>快捷待办</h3>}
   {renderQuick(items)}
   {canAdd&&<form className="todo-form todo-quick-form" onSubmit={add}>
    <input aria-label="新增待办内容" maxLength={160}
     placeholder={items.length>=5?'快捷待办已满 5 条':'添加一条快捷待办'}
     value={text} onChange={e=>setText(e.target.value)} disabled={items.length>=5}/>
    <button aria-label="添加待办" className="icon-btn" type="submit" disabled={items.length>=5||!text.trim()}><Plus size={16}/></button>
   </form>}
  </section>}
  {error&&<p className="form-error" role="alert">{error}</p>}
  {!planned.length&&!items.length&&!canAdd&&<p className="todo-empty">暂无待办</p>}
 </section>
}
