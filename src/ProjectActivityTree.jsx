import {useEffect,useRef,useState} from 'react'
import {flushSync} from 'react-dom'
import ActivityDetails from './ActivityDetails.jsx'
import {ArrowDown,ArrowRight,ArrowUp,Check,ChevronDown,ChevronRight,GripVertical,IndentDecrease,IndentIncrease,Info,MoreHorizontal,Plus,Trash2,X} from 'lucide-react'
import {canScheduleProjectTask,projectStages,projectTreeRows,projectTreeTasks,withProjectTree,moveProjectTreeTask,reorderProjectTreeTask} from './incrementalActivities.js'

const labels={planned:'待安排',backlog:'待续',scheduled:'已安排',done:'已完成'}

function addTreeTasks(project,parentId,roundIndex,text){
  const tasks=projectTreeTasks(project)
  const parents=[]
  for(const line of text.split(/\r?\n/).filter(line=>line.trim())){
    const bullet=line.match(/^(\s*)[-*+]\s+(.+)$/)
    const depth=bullet?Math.floor(bullet[1].replace(/\t/g,'  ').length/2)+1:0
    const title=(bullet?bullet[2]:line).trim()
    if(depth>parents.length||title.length>160)throw new Error('请检查活动层级和名称。每层缩进两个空格，名称最多 160 字。')
    const parent=depth?parents[depth-1]:parentId
    const id=crypto.randomUUID()
    const position=Math.max(-1,...tasks.filter(task=>task.parentId===parent).map(task=>task.position))+1
    tasks.push({id,title,parentId:parent,roundIndex,position})
    parents[depth]=id
    parents.length=depth+1
  }
  return withProjectTree(project,tasks)
}

export function ProjectTreeFilters({project,filters,onChange}) {
  const {hiddenRounds,hideDone}=filters
  return <div className="project-tree-filters" role="group" aria-label="显示轮次">
    {project.mode!=='regular'&&<><span className="project-filter-label">显示</span>
      {projectStages(project).map((stage,index)=><button key={stage.stage} type="button" className={`project-round-filter round-${index}`}
        aria-pressed={!hiddenRounds.includes(index)} aria-label={`${hiddenRounds.includes(index)?'显示':'隐藏'}${stage.title}`}
        title={`${hiddenRounds.includes(index)?'显示':'隐藏'}${stage.title}`}
        onClick={()=>onChange(old=>({...old,hiddenRounds:old.hiddenRounds.includes(index)?old.hiddenRounds.filter(value=>value!==index):[...old.hiddenRounds,index]}))}>
        {index+1}
      </button>)}
    </>}
    <label className="project-tree-hide-done"><input type="checkbox" checked={hideDone} onChange={event=>onChange(old=>({...old,hideDone:event.target.checked}))}/>隐藏已完成</label>
  </div>
}

export default function ProjectActivityTree({project,progress,activeRound=0,onChange,selected=[],onSelect,onSchedule,scheduleDate,history=false,filters,onFiltersChange,onToggleDone,onDetailsChange}){
  const [localFilters,setLocalFilters]=useState({hiddenRounds:[],hideDone:false})
  const {hiddenRounds,hideDone}=filters??localFilters
  const setFilters=onFiltersChange??setLocalFilters
  const [collapsed,setCollapsed]=useState([])
  const [editor,setEditor]=useState(null)
  const [draft,setDraft]=useState('')
  const [noteDraft,setNoteDraft]=useState('')
  const [roundDraft,setRoundDraft]=useState(0)
  const [detailId,setDetailId]=useState(null)
  const renameForm=useRef(null)
  const renameDetails=useRef(null)
  const detailDialog=useRef(null)
  const [menu,setMenu]=useState(null)
  const [draggingId,setDraggingId]=useState(null)
  const [dropTarget,setDropTarget]=useState(null)
  const [error,setError]=useState('')
  const rows=projectTreeRows(project)
  const byId=new Map(rows.map(row=>[row.id,row]))
  const detailTask=byId.get(detailId)
  const saveDetails=onChange??onDetailsChange
  const updateTask=(id,patch,save=onChange)=>save(withProjectTree(project,projectTreeTasks(project).map(task=>task.id===id?{...task,...patch}:task)))
  const ancestors=row=>{
    const parents=[]
    let parent=byId.get(row.parentId)
    while(parent){parents.push(parent);parent=byId.get(parent.parentId)}
    return parents
  }
  const matching=new Set(rows.filter(row=>{
    const task=progress.tasks.get(row.id)
    return !hiddenRounds.includes(row.roundIndex)&&(!hideDone||!task.done)&&(!history||task.history.length>0)
  }).map(row=>row.id))
  const visible=new Set(matching)
  for(const row of rows)if(matching.has(row.id))for(const parent of ancestors(row))visible.add(parent.id)
  const shown=rows.filter(row=>visible.has(row.id)&&!ancestors(row).some(parent=>collapsed.includes(parent.id)))
  const lastVisibleChild=new Map(shown.map(row=>[row.parentId,row.id]))
  const openEditor=(kind,id=null,title='')=>{
    setEditor({kind,id});setDraft(title);setNoteDraft(kind==='rename'?(byId.get(id)?.note??''):'');setRoundDraft(byId.get(id)?.roundIndex??activeRound);setMenu(null);setError('')
    if(kind==='add'&&id)setCollapsed(old=>old.filter(value=>value!==id))
  }
  const closeEditor=()=>{setEditor(null);setDraft('');setNoteDraft('');setError('')}
  const saveEditor=event=>{
    event?.preventDefault()
    if(!editor||!draft.trim()&&editor.kind!=='rename')return false
    try{
      const round=editor.kind==='rename'?roundDraft:activeRound
      const next=editor.kind==='rename'?withProjectTree(project,projectTreeTasks(project).map(task=>task.id===editor.id?{...task,title:draft.trim()||task.title,note:noteDraft.trim(),roundIndex:round}:task)):
        addTreeTasks(project,editor.id,activeRound,draft)
      if(onChange(next)){
        setFilters(old=>({...old,hiddenRounds:old.hiddenRounds.filter(index=>index!==round)}))
        closeEditor()
        return true
      }
    }catch(failure){setError(failure.message)}
    return false
  }
  useEffect(()=>{
    if(editor?.kind!=='rename')return
    const outsideClick=event=>{
      if(renameForm.current?.contains(event.target)||renameDetails.current?.contains(event.target))return
      let saved=false
      flushSync(()=>{saved=saveEditor()})
      if(!saved){event.preventDefault();event.stopPropagation()}
    }
    document.addEventListener('click',outsideClick,true)
    return ()=>document.removeEventListener('click',outsideClick,true)
  })
  const deleteBranch=row=>{
    const ids=new Set(rows.filter(item=>item.id===row.id||ancestors(item).some(parent=>parent.id===row.id)).map(item=>item.id))
    if([...ids].some(id=>{const info=progress.tasks.get(id);return info.active.length||info.history.length}))return
    if(ids.size>1&&!window.confirm(`删除「${row.title}」及其 ${ids.size-1} 个子活动？`))return
    if(onChange(withProjectTree(project,projectTreeTasks(project).filter(task=>!ids.has(task.id)))))setMenu(null)
  }
  const move=(row,action)=>{if(onChange(moveProjectTreeTask(project,row.id,action)))setMenu(null)}
  const stopDrag=()=>{setDraggingId(null);setDropTarget(null)}
  const pointerDropTarget=(event,row)=>{
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-tree-row]')
    const targetRow=byId.get(target?.dataset.treeRow)
    if(!targetRow||targetRow.id===row.id||targetRow.parentId!==row.parentId)return null
    const rect=target.getBoundingClientRect()
    return {id:targetRow.id,after:event.clientY>=rect.top+rect.height/2}
  }
  const startDrag=(event,row)=>{
    if(event.button!==0||editor||!event.isPrimary)return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDraggingId(row.id)
    setMenu(null)
  }
  const dragOver=(event,row)=>{
    if(!event.currentTarget.hasPointerCapture(event.pointerId))return
    const target=pointerDropTarget(event,row)
    setDropTarget(old=>old?.id===target?.id&&old?.after===target?.after?old:target)
  }
  const drop=(event,row)=>{
    if(!event.currentTarget.hasPointerCapture(event.pointerId))return
    const target=pointerDropTarget(event,row)
    if(target){
      const next=reorderProjectTreeTask(project,row.id,target.id,target.after)
      if(next!==project)onChange(next)
    }
    stopDrag()
  }
  const editForm=kind=><form ref={kind==='rename'?renameForm:undefined} className="project-tree-edit" onSubmit={saveEditor}>
    {kind==='bulk'?<textarea autoFocus rows={5} value={draft} aria-label="批量添加项目活动" placeholder={'写好 Sec 1\n- 梳理写作逻辑\n- 写出 def/lem statement\n  - lemma 1.1, 1.2'} onChange={event=>setDraft(event.target.value)}/>:
      <input autoFocus aria-label={kind==='rename'?'编辑活动名称':'新活动名称'} placeholder="输入活动名称" maxLength={160} value={draft} onChange={event=>setDraft(event.target.value)}/>}
    <button type="submit" className="icon-btn" aria-label="保存活动" title="保存" disabled={kind!=='rename'&&!draft.trim()}><Check size={17}/></button>
    <button type="button" className="icon-btn" aria-label="取消编辑" title="取消" onClick={closeEditor}><X size={16}/></button>
  </form>
  return <section className="project-tree" aria-label={history?'项目历史活动树':'项目整体活动树'}>
    {!filters&&<div className="project-tree-toolbar"><ProjectTreeFilters project={project} filters={localFilters} onChange={setLocalFilters}/></div>}
    {onChange&&<div className="project-tree-add-root"><button type="button" className="secondary" onClick={()=>openEditor('add')}><Plus size={15}/> 新增活动</button>
      <button type="button" className="guide-link" onClick={()=>openEditor('bulk')}>批量添加</button></div>}
    {editor&&(editor.kind==='add'||editor.kind==='bulk')&&!editor.id&&editForm(editor.kind)}
    {shown.length?<ul className="project-tree-rows">
      {shown.map(row=>{
        const task=progress.tasks.get(row.id)
        const statusLabel=!task.done&&task.completedChildren>0&&task.status==='planned'?
          `进行中 ${task.completedChildren}/${task.childCount}`:
          task.status==='backlog'&&!task.history.length?'待整理':
          task.status==='planned'&&task.history.some(entry=>!entry.done)?'待续':labels[task.status]
        const context=!matching.has(row.id)
        const open=!collapsed.includes(row.id)
        const available=onSelect&&!context&&canScheduleProjectTask(task,scheduleDate)
        const siblings=rows.filter(item=>item.parentId===row.parentId)
        const index=siblings.findIndex(item=>item.id===row.id)
        const branch=rows.filter(item=>item.id===row.id||ancestors(item).some(parent=>parent.id===row.id))
        const removable=branch.every(item=>{const info=progress.tasks.get(item.id);return !info.active.length&&!info.history.length})
        return <li key={row.id} className={`project-tree-item round-${row.roundIndex}${row.depth===0?' project-tree-root':''}${row.hasChildren?' project-tree-branch':''}${context?' is-context':''} ${task.done?'is-done':''}`} style={{'--tree-depth':Math.min(row.depth,12)}}>
          <div className={`project-tree-row${draggingId===row.id?' is-dragging':''}${dropTarget?.id===row.id?dropTarget.after?' drop-after':' drop-before':''}`}
            data-tree-row={row.id}>
            {row.depth>0&&<span className="project-tree-guides" aria-hidden="true">
              {[...ancestors(row).reverse(),row].slice(1).map((node,index)=>{
                const current=node.id===row.id
                const last=lastVisibleChild.get(node.parentId)===node.id
                return current||!last?<span key={node.id} className={`project-tree-guide${current?' is-elbow':''}${current&&last?' is-last':''}`}
                  style={{'--guide-level':index}}/>:null
              })}
            </span>}
            {row.hasChildren?<button type="button" className="icon-btn project-tree-expand" aria-label={`${open?'折叠':'展开'} ${row.title}`} aria-expanded={open}
              onClick={()=>setCollapsed(old=>open?[...old,row.id]:old.filter(id=>id!==row.id))}>{open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>:<span className="project-tree-expand"/>}
            <span className="project-tree-selection">{available?<><input type="checkbox" aria-label={'选择 '+row.title} checked={selected.includes(row.id)} onChange={event=>onSelect(row.id,event.target.checked)}/><span className="project-round-dot"/></>:
              <span className="project-tree-mark">{task.done?<Check size={14}/>:<span className="project-round-dot"/>}</span>}</span>
            {editor?.kind==='rename'&&editor.id===row.id?editForm('rename'):
              <div className="project-tree-title-group">
                {onChange?<button type="button" className="project-tree-title" onClick={()=>openEditor('rename',row.id,row.title)}>{row.title}</button>:<span className="project-tree-title">{row.title}</span>}
                {row.note?.trim()&&<button type="button" className="icon-btn activity-info-button" title="查看活动详情" aria-label={`查看详情：${row.title}`} aria-haspopup="dialog" onClick={()=>{setDetailId(row.id);detailDialog.current.showModal()}}><Info size={14} aria-hidden="true"/></button>}
              </div>}
            {!context&&<>{onToggleDone?<button type="button" className="project-tree-status project-tree-status-toggle" aria-pressed={task.done}
              aria-label={`${task.done?'恢复未完成':'标记完成'}：${row.title}`} title={task.done?'点击恢复未完成':'点击标记完成'} onClick={()=>onToggleDone(row.id,!task.done)}>{statusLabel}</button>:<span className="project-tree-status">{statusLabel}</span>}{task.pomodoros>0&&<span className="incremental-task-tomatoes">🍅 {task.pomodoros}</span>}</>}
            {available&&<button type="button" className="icon-btn project-pick-arrow" aria-label={'选入今日顺序：'+row.title} title="选入今日顺序" onClick={()=>onSchedule([row.id])}><ArrowRight size={16}/></button>}
            {onChange&&<div className="project-tree-row-tools">
              <span className="project-tree-drag-handle" aria-disabled={siblings.length<=1||Boolean(editor)} title="拖动调整同层活动顺序" aria-label={`拖动排序：${row.title}`}
                onPointerDown={event=>{if(siblings.length>1)startDrag(event,row)}} onPointerMove={event=>dragOver(event,row)}
                onPointerUp={event=>drop(event,row)} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}><GripVertical size={15} aria-hidden="true"/></span>
              <button type="button" className="icon-btn" title="添加子活动" aria-label={'添加子活动：'+row.title}
              onClick={()=>openEditor('add',row.id)}><Plus size={15}/></button>
              <button type="button" className="icon-btn" aria-label={'整理活动：'+row.title} title="整理活动" aria-expanded={menu===row.id} onClick={()=>setMenu(old=>old===row.id?null:row.id)}><MoreHorizontal size={17}/></button></div>}
          </div>
          {menu===row.id&&onChange&&<div className="project-tree-move" role="group" aria-label={'整理 '+row.title}>
            <button type="button" className="icon-btn" disabled={index===0} title="上移" aria-label="上移" onClick={()=>move(row,'up')}><ArrowUp size={15}/></button>
            <button type="button" className="icon-btn" disabled={index===siblings.length-1} title="下移" aria-label="下移" onClick={()=>move(row,'down')}><ArrowDown size={15}/></button>
            <button type="button" className="icon-btn" disabled={index===0} title="增加缩进" aria-label="增加缩进" onClick={()=>move(row,'indent')}><IndentIncrease size={16}/></button>
            <button type="button" className="icon-btn" disabled={!row.parentId} title="减少缩进" aria-label="减少缩进" onClick={()=>move(row,'outdent')}><IndentDecrease size={16}/></button>
            <button type="button" className="icon-btn project-tree-delete" disabled={!removable} title={removable?'删除活动':'已有执行记录，不能删除'} aria-label="删除活动" onClick={()=>deleteBranch(row)}><Trash2 size={15}/></button>
          </div>}
          {editor?.kind==='rename'&&editor.id===row.id&&<div className="project-tree-note-editor" ref={renameDetails}>
            {project.mode!=='regular'&&<div className="project-tree-round-editor" role="group" aria-label="所属轮次">
              <span>所属轮次</span>
              <div className="project-tree-round-options">
                {projectStages(project).map((stage,index)=><button key={stage.stage} type="button" className={`project-round-edit-button round-${index}`} aria-pressed={roundDraft===index} onClick={()=>setRoundDraft(index)}>{index+1} · {stage.stage}</button>)}
              </div>
            </div>}
            <ActivityDetails activity={row} note={noteDraft} onNoteChange={setNoteDraft}/>
          </div>}
          {editor?.kind==='add'&&editor.id===row.id&&editForm('add')}
        </li>
      })}
    </ul>:<p className="activity-planner-empty">{rows.length?'没有符合筛选条件的活动':history?'暂无推进记录':'从新增活动开始搭建项目结构。'}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    <dialog ref={detailDialog} className="modal activity-details-dialog" aria-label="项目活动详情" onClose={()=>setDetailId(null)}>
      <div className="modal-header"><h2>{detailTask?.title??'活动详情'}</h2><button type="button" className="close" aria-label="关闭活动详情" onClick={()=>detailDialog.current.close()}><X size={18}/></button></div>
      {detailTask&&<ActivityDetails activity={detailTask} onUpdate={saveDetails?patch=>updateTask(detailTask.id,patch,saveDetails):undefined}/>}
    </dialog>
  </section>
}
