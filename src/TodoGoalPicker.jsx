import {useEffect,useId,useRef,useState} from 'react'
import {ChevronDown} from 'lucide-react'

export default function TodoGoalPicker({plannedTodos,quickTodos,onChoose,label='从今日待办选择'}){
 const [open,setOpen]=useState(false)
 const menuId=useId()
 const picker=useRef(null)
 const trigger=useRef(null)
 const groups=[
  {label:'计划活动',items:plannedTodos.map(item=>({id:item.id,text:item.title}))},
  {label:'快捷待办',items:quickTodos},
 ].filter(group=>group.items.length)

 useEffect(()=>{
  if(!open)return
  picker.current.querySelector('[role="menuitem"]')?.focus()
  const dismiss=event=>{if(!picker.current?.contains(event.target))setOpen(false)}
  document.addEventListener('pointerdown',dismiss)
  return ()=>document.removeEventListener('pointerdown',dismiss)
 },[open])

 const keyDown=event=>{
  if(!open)return
  if(event.key==='Escape'){
   event.preventDefault()
   event.stopPropagation()
   setOpen(false)
   trigger.current.focus()
   return
  }
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return
  event.preventDefault()
  const items=Array.from(picker.current.querySelectorAll('[role="menuitem"]'))
  const index=items.indexOf(document.activeElement)
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:
   (index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length
  items[next]?.focus()
 }

 return <div ref={picker} onKeyDown={keyDown}
  onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)}}>
  <button ref={trigger} type="button" className="pomodoro-goal-picker" aria-label={label}
   title={label} aria-haspopup="menu" aria-expanded={open}
   aria-controls={open?menuId:undefined}
   onKeyDown={event=>{if(!open&&event.key==='ArrowDown'){event.preventDefault();setOpen(true)}}}
   onClick={()=>setOpen(value=>!value)}>
   <ChevronDown size={15} aria-hidden="true"/>
  </button>
  {open&&<div id={menuId} className="pomodoro-goal-options" role="menu" aria-label="今日待办">
   {groups.map(group=><div key={group.label} className="pomodoro-goal-option-group" role="group" aria-label={group.label}>
    <div className="pomodoro-goal-option-label" aria-hidden="true">{group.label}</div>
    {group.items.map(item=><button type="button" role="menuitem" tabIndex={-1} key={item.id}
     onClick={()=>{setOpen(false);onChoose(item.text)}}>{item.text}</button>)}
   </div>)}
  </div>}
 </div>
}

