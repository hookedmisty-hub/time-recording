import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {CalendarDays,X} from 'lucide-react'
import {CALENDAR_WEEKDAYS,monthCells} from './calendar.js'
import {calendarDate} from './historyCalendar.js'

export function withStartTime(draft, start) {
 const hour = /^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$/.exec(start)?.[1]
 if (hour === undefined || start === draft.start) return {...draft, start}
 const end = `${String(Number(hour) + 1).padStart(2, '0')}:00`
 return {...draft, start, end}
}

function validDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false
 const date=new Date(value+'T12:00:00Z')
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value
}

function FieldCalendar({value,isSelectable,onSelect,onClose,container}){
 const dialog=useRef(null)
 const title=useId()
 const [month,setMonth]=useState((validDate(value)?value:calendarDate()).slice(0,7))
 useLayoutEffect(()=>{if(!dialog.current.open)dialog.current.showModal()},[])

 const move=offset=>{
  const date=new Date(month+'-01T12:00:00Z')
  date.setUTCMonth(date.getUTCMonth()+offset)
  const next=date.toISOString().slice(0,7)
  if(validDate(next+'-01'))setMonth(next)
 }

 return createPortal(<dialog className="field-calendar-dialog" ref={dialog} aria-labelledby={title} onClose={onClose}
  onClick={e=>{if(e.target===e.currentTarget)dialog.current.close()}}>
  <div className="field-calendar-content">
   <div className="modal-header"><h2 id={title}>选择日期</h2><button type="button" className="icon-btn" aria-label="关闭日期选择" onClick={()=>dialog.current.close()}><X size={17}/></button></div>
   <div className="calendar-heading">
    <button type="button" className="secondary" aria-label="上个月" onClick={()=>move(-1)}>‹</button>
    <TemporalInput type="month" aria-label="日期选择月份" value={month} onChange={e=>{if(validDate(e.target.value+'-01'))setMonth(e.target.value)}}/>
    <button type="button" className="secondary" aria-label="下个月" onClick={()=>move(1)}>›</button>
   </div>
   <div className="calendar-days">
    {CALENDAR_WEEKDAYS.map(day=><span key={day}>{day}</span>)}
    {monthCells(month).map((date,index)=><button key={validDate(date)?date:index} type="button" aria-label={date} disabled={!isSelectable(date)}
     aria-pressed={date===value}
     className={date===value?'selected-day':date.slice(0,7)!==month?'outside-month':undefined}
     onClick={()=>{onSelect(date);dialog.current.close()}}>{validDate(date)?Number(date.slice(-2)):''}</button>)}
   </div>
  </div>
 </dialog>,container)
}

function DateField({className,value='',onValueChange,min,max,disabled,readOnly,...props}){
 const input=useRef(null)
 const [container,setContainer]=useState(null)
 const [draft,setDraft]=useState({value,text:value})
 if(draft.value!==value)setDraft({value,text:value})
 const isSelectable=date=>validDate(date)&&(!min||date>=min)&&(!max||date<=max)
 const invalid=draft.text!==''&&!isSelectable(draft.text)
 useEffect(()=>{
  input.current.setCustomValidity(invalid?'请输入有效范围内的日期（YYYY-MM-DD）。':'')
 },[invalid])

 const change=text=>{
  setDraft({value,text})
  if(text===''||isSelectable(text))onValueChange(text)
 }
 return <span className={`temporal-control temporal-date${disabled?' is-disabled':''}${className?' '+className:''}`}>
  <input {...props} ref={input} type="text" autoComplete="off" maxLength={10} placeholder="YYYY-MM-DD"
   disabled={disabled} readOnly={readOnly} value={draft.text} onChange={e=>change(e.target.value)}/>
  <button type="button" className="temporal-calendar-button" aria-label={props['aria-label']?`选择${props['aria-label']}`:'打开日期日历'}
   aria-haspopup="dialog" aria-expanded={Boolean(container)} disabled={disabled||readOnly}
   onClick={e=>setContainer(e.currentTarget.closest('.app')||document.body)}><CalendarDays size={16}/></button>
  {container&&<FieldCalendar value={value} isSelectable={isSelectable} onSelect={change} onClose={()=>setContainer(null)} container={container}/>}
 </span>
}

function DateTimeField({className,value='',onChange,name,id,disabled,readOnly,required,min,max,...props}){
 const [date,time='']=value.split('T')
 const change=(nextDate,nextTime)=>onChange?.({target:{value:nextDate||nextTime?`${nextDate}T${nextTime}`:''}})
 return <span className={`temporal-datetime${className?' '+className:''}`}>
  <DateField {...props} id={id} disabled={disabled} readOnly={readOnly} required={required||Boolean(time)}
   value={date} min={min?.slice(0,10)} max={max?.slice(0,10)} onValueChange={next=>change(next,time)}/>
  <TemporalInput type="time" aria-label="时间" disabled={disabled} readOnly={readOnly} required={required||Boolean(date)}
   value={time} onChange={e=>change(date,e.target.value)}/>
  {name&&<input type="hidden" name={name} value={value} disabled={disabled}/>}
 </span>
}

// The wrapper owns padding and borders for native time and month fields.
export default function TemporalInput({className='',type,...props}){
 if(type==='date'){
  const {onChange,...field}=props
  return <DateField className={className} {...field} onValueChange={value=>onChange?.({target:{value}})}/>
 }
 if(type==='datetime-local')return <DateTimeField className={className} {...props}/>
 return <span className={`temporal-control${props.disabled?' is-disabled':''}${className?' '+className:''}`}>
  <input type={type} {...props}/>
 </span>
}
