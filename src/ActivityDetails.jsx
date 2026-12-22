import {useId} from 'react'
import {Check,Plus} from 'lucide-react'
const taskLine=/^(\s*-\s+\[)([ xX-])(\]\s+)(.+)$/
const taskStates={
  ' ':{label:'未完成',className:'pending',next:'x'},
  x:{label:'已完成',className:'done',next:'-'},
  '-':{label:'已划线',className:'crossedOut',next:' '},
}

export default function ActivityDetails({activity,onUpdate,note,onNoteChange}){
  const noteId=useId()
  if(onNoteChange)return <div className="activity-note-editor">
    <div className="activity-note-toolbar">
      <label htmlFor={noteId}>备注</label>
      <button type="button" className="secondary activity-note-insert" disabled={note.trimEnd().length>1993}
        onClick={()=>onNoteChange(`${note.trimEnd()}${note.trimEnd()?'\n':''}- [ ] `)}
        ><Plus size={12} aria-hidden="true"/> 插入待办</button>
    </div>
    <textarea id={noteId} rows={3} maxLength={2000} value={note}
      placeholder="写备注，或用「- [ ] 待办内容」添加可勾选项" onChange={event=>onNoteChange(event.target.value)}/>
  </div>

  const lines=(activity.note??'').split('\n')
  return <div className="activity-note-text">
    {lines.map((line,index)=>{
      const task=taskLine.exec(line)
      if(!task)return <div key={index}>{line||<br/>}</div>
      const [,prefix,mark,suffix,text]=task
      const status=taskStates[mark.toLowerCase()]
      return <button key={index} type="button" className={`activity-detail-task is-${status.className}`}
        aria-label={`${text}，${status.label}`} disabled={!onUpdate} onClick={()=>onUpdate?.({note:lines.map((value,lineIndex)=>
          lineIndex===index?prefix+status.next+suffix+text:value).join('\n')})}>
        <span className="activity-task-check" aria-hidden="true">{status.className==='done'&&<Check size={12}/>}</span>
        <span>{text}</span>
      </button>
    })}
  </div>
}
