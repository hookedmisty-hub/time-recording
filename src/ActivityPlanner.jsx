import {Fragment,useEffect,useRef,useState} from 'react'
import {flushSync} from 'react-dom'
import {calendarDate} from './historyCalendar.js'
import {ArrowDown,ArrowRight,ArrowUp,ArrowUpToLine,Check,ChevronDown,ChevronRight,Compass,CornerUpLeft,Flag,FolderOpen,GitFork,IndentDecrease,IndentIncrease,Info,ListOrdered,Plus,Trash2,X} from 'lucide-react'
import ActivityDetails from './ActivityDetails.jsx'
import PomodoroBudget from './PomodoroBudget.jsx'
import {estimatePomodoroBudget,selectedBudgetHours} from './pomodoroBudget.js'
import {activitiesForDate,emptyBudget,emptyPlanning,patchPlanningDay,synchronizeProjectActivityNotes,updateActivityGroup,updatePlannedActivities} from './activityPlanning.js'
import {combineActivities,completedMergeSlots,incrementalTaskIds,KEEP_MERGED,restoreMergedActivities,splitSource} from './activityMerge.js'
import {parseBulkActivities} from './activityBulk.js'
import {isProjectActivity,moveOutlineRow,outlineRows,outlineBudgetKey,plannedOutlineBudgets,resolvedGroupBudgets,resetActivityProgress,returnOutlineRow,totalPlannedPomodoros} from './activityOutline.js'
import {activityPomodoroRounds,completedActivityEstimate,totalActivityEstimate,updateRoundMarks} from './activityPomodoros.js'
import {ProjectTaskPicker} from './IncrementalActivities.jsx'
import {incrementalRounds as planningGuideRounds,projectActivityStageIndex,projectActivityStageTags} from './incrementalActivities.js'

const newActivity = (title, estimate = 1, selected = false) => ({
  id: crypto.randomUUID(), title, estimate, selected,
})

export function summarizeDailyTodos(quickTodos, plannedRows) {
  const plannedDone = plannedRows.filter(row=>row.done).length
  return {
    total: quickTodos.length + plannedRows.length,
    done: quickTodos.filter(item=>item.done).length + plannedDone,
  }
}

export function useDailyActivities(date,planning,onPlanningChange) {
  const [error,setError] = useState(null)
  const today=calendarDate()
  const activities = activitiesForDate(planning,date,today)
  const day = planning?.days[date]
  const savePlanning = next => {
    try {
      onPlanningChange(synchronizeProjectActivityNotes(planning,next,today))
      setError(null)
      return true
    } catch {
      setError({date,message:'浏览器无法保存活动。'})
      return false
    }
  }
  return {
    activities,savePlanning,planning:planning??emptyPlanning,date,error:error?.date===date?error.message:'',
    commit:next=>savePlanning(updatePlannedActivities(planning,date,next)),
    updateGroup:(id,patch)=>savePlanning(updateActivityGroup(planning,id,patch)),
    budget:day?.budget??emptyBudget,
    groupBudgets:resolvedGroupBudgets(outlineRows(activities),day?.groupBudgets),
    updateDay:patch=>onPlanningChange(patchPlanningDay(planning,date,patch)),
  }
}

function PomodoroCountPicker({label,value,onChange,groupBudget=false,childTotal,exploratory,onToggleExploration,locked=false}) {
  const [draft,setDraft]=useState(null)
  const min=groupBudget?0:1
  const max=groupBudget?Math.max(48,value??0):7
  const current=draft??String(value)
  const valid=/^\d+$/.test(current)&&Number.isSafeInteger(Number(current))&&Number(current)>=min&&Number(current)<=max
  const tooltip=groupBudget?`整组预算：${value} 个番茄，子活动合计：${childTotal} 个。`:`输入 ${min}–${max} 个番茄`
  const save=()=>{
    if(draft===null)return
    if(valid){
      const next=String(Number(current))
      if(next!==String(value))onChange(next)
    }
    setDraft(null)
  }
  return <div className={`activity-planner-estimate${groupBudget?' is-group-budget':''}${exploratory?' is-exploratory':''}`}>
    {onToggleExploration?<button type="button" className="activity-estimate-mode" aria-pressed={Boolean(exploratory)}
      aria-label={`${label}：探索性番茄`} title={exploratory?'探索性番茄 · 点击切换为常规预估':'点击切换为探索性番茄'}
      disabled={locked} onClick={onToggleExploration}>{exploratory?<Compass size={12}/>:<span className="activity-estimate-dot" aria-hidden="true"/>}</button>:
      null}
    <input type="text" inputMode="numeric" aria-label={label} title={tooltip} aria-invalid={!valid&&draft!==null}
      value={current} disabled={locked}
      onFocus={event=>event.currentTarget.select()} onChange={event=>setDraft(event.target.value)} onBlur={save}
      onKeyDown={event=>{
        if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur()}
        if(event.key==='Escape'){event.preventDefault();setDraft(null)}
      }}/>
  </div>
}

function ActivityEstimate({activity,onChange}) {
  const changeEstimate = estimate => {
    const previousMarks = activity.marks??[]
    const marks = previousMarks.filter(slot=>slot<estimate)
    let extra = (activity.extra??0)+previousMarks.length-marks.length
    for (let slot=activity.estimate;slot<estimate&&extra>0;slot++) {
      marks.push(slot)
      extra--
    }
    onChange(activity.id,{estimate,marks,extra})
  }

  return <PomodoroCountPicker label={`${activity.title}的番茄预估`}
    value={activity.estimate} onChange={value=>changeEstimate(Number(value))}
    exploratory={activity.exploratory} locked={Boolean(activity.estimateRounds?.length)}
    onToggleExploration={()=>onChange(activity.id,{exploratory:!activity.exploratory})}/>
}

export function PlannedTodos({activityPlan, planning = false, editingStructure = false,
  onUnmerge, onRemove, splitGroups, groupBudgets, onGroupBudgetChange}) {
  const {activities,commit,error} = activityPlan
  const rows = outlineRows(activities)
  const projectStages=planning?null:projectActivityStageIndex(activityPlan.planning)
  const [collapsed,setCollapsed]=useState([])
  const {budgets:rowBudgets}=plannedOutlineBudgets(rows,groupBudgets)
  const hidden=new Set()
  if(planning)for(const row of rows){
    if(row.parent&&(collapsed.includes(row.parent.id)||hidden.has(row.parent.id)))hidden.add(row.activity.id)
  }
  const [detailId,setDetailId] = useState(null)
  const [inlineDraft,setInlineDraft] = useState(null)
  const [estimateDraft,setEstimateDraft] = useState(null)
  const estimateDialog=useRef(null)
  const inlineTitle = useRef(null)
  const inlineDetails = useRef(null)
  const detailDialog = useRef(null)
  const detailActivity = rows.find(({activity})=>activity.id===detailId)?.activity
  const inlineActivity = rows.find(({activity})=>activity.id===inlineDraft?.id)?.activity
  const estimateActivity = rows.find(({activity})=>activity.id===estimateDraft?.id)?.activity
  const formalRounds = estimateActivity?activityPomodoroRounds(estimateActivity).filter(round=>round.kind==='estimate').length:0
  let order = 0
  const update = (id, patch) => {
    const splitGroup=rows.find(({activity})=>activity.id===id)?.activity.splitGroup
    return splitGroup?activityPlan.updateGroup(splitGroup.id,patch):
      commit(activities.map(activity=>activity.id===id?{...activity,...patch}:activity))
  }
  const saveInline = () => {
    if(!inlineActivity)return true
    const title=inlineDraft.title.trim()||inlineActivity.title
    const note=inlineDraft.note.trim()
    const changed=title!==inlineActivity.title||note!==(inlineActivity.note??'')
    if(changed&&!update(inlineActivity.id,{title,note}))return false
    setInlineDraft(null)
    return true
  }
  useEffect(()=>{
    if(!inlineActivity)return
    const outsideClick=event=>{
      if(!inlineTitle.current||inlineTitle.current.contains(event.target)||inlineDetails.current?.contains(event.target))return
      let saved=false
      // Commit before the outside click can open another editor or update the activity list.
      flushSync(()=>{saved=saveInline()})
      if(!saved){
        event.preventDefault()
        event.stopPropagation()
      }
    }
    document.addEventListener('click',outsideClick,true)
    return ()=>document.removeEventListener('click',outsideClick,true)
  })
  const move = (row,action) => commit(moveOutlineRow(activities,row,action))
  const toggleDone = row => {
    const ancestors = new Set()
    let parent = row.parent
    while(parent){
      ancestors.add(parent.id)
      parent = rows.find(candidate=>candidate.activity.id===parent.id)?.parent
    }
    commit(activities.map(activity=>{
      if(activity.id===row.activity.id)return {...activity,done:!row.done}
      if(ancestors.has(activity.id)&&activity.done===false){
        const {done:_done,...automatic}=activity
        return automatic
      }
      return activity
    }))
  }
  const mark = (activity, round, slot) => {
    const marks = round.marks
    update(activity.id,updateRoundMarks(activity,round.index,marks.includes(slot)?marks.filter(value=>value!==slot):[...marks,slot]))
  }

  const addExploration = activity=>{
    const rounds=activity.estimateRounds??[]
    const last=rounds.at(-1)
    const next=last?.kind==='explore'&&last.estimate<7?
      [...rounds.slice(0,-1),{...last,estimate:last.estimate+1}]:
      [...rounds,{kind:'explore',estimate:1,marks:[]}]
    return update(activity.id,{estimateRounds:next})
  }
  const openEstimate = activity=>{
    const number=activityPomodoroRounds(activity).filter(round=>round.kind==='estimate').length
    if(number>=3)return addExploration(activity)
    setEstimateDraft({id:activity.id,count:1})
    estimateDialog.current.showModal()
  }
  const saveEstimate = event=>{
    event.preventDefault()
    if(!estimateActivity||formalRounds>=3)return
    if(update(estimateActivity.id,{estimateRounds:[...(estimateActivity.estimateRounds??[]),
      {kind:'estimate',estimate:estimateDraft.count,marks:[]}]}))estimateDialog.current.close()
  }

  return <>
    <ol className={`activity-planner-list activity-planner-queue${planning?' has-estimate-column':''}`} aria-label="已安排的番茄活动">
      {rows.filter(row=>!hidden.has(row.activity.id)).map(row=>{
        const {activity,parent,depth,hasChildren} = row
        const source = parent??splitSource(activity)
        const splitGroup = activity.splitGroup
        const budget = rowBudgets.get(activity.id)
        const budgetState=planning&&hasChildren&&(budget.children<budget.total?'is-budget-under':budget.children>budget.total?'is-budget-over':'')
        const classes = [hasChildren&&'activity-outline-parent',depth>0&&'activity-outline-child',splitGroup&&'activity-outline-group',budgetState].filter(Boolean).join(' ')
        const isDone = !planning&&row.done
        const stageTags=projectStages?projectActivityStageTags(activity,projectStages):[]
        const marker = isDone&&hasChildren
          ? <Flag size={13} className="activity-done-flag" aria-label="已完成"/>
          : depth>0?(planning?(row.next?'├':'└'):'-'):isDone?null:++order
        const isEditing=planning&&inlineActivity?.id===activity.id
        const returnLabel=!hasChildren&&isProjectActivity(activity)?'移除今日安排':hasChildren?'整组退回':'退回待整理'
        const rounds=activityPomodoroRounds(activity)
        const estimates=rounds.filter(round=>round.kind==='estimate')
        const explorationOnly=estimates.length===3
        const canAddRound=explorationOnly?estimates.every(round=>round.marks.length===round.estimate):
          completedActivityEstimate(activity)===totalActivityEstimate(activity)
        return <li key={activity.id}
          className={`${classes}${isDone?' activity-task-done':''}`}
          style={{'--activity-indent':`${depth*14}px`}}>
        <div className="activity-planner-name">
          {planning&&(hasChildren?<PomodoroCountPicker label={`${activity.title}的番茄预算`}
            value={budget.total} childTotal={budget.children}
            onChange={value=>onGroupBudgetChange(outlineBudgetKey(activity),value)} groupBudget/>:
            activity.retainedMerge?<span className="activity-estimate-placeholder" aria-hidden="true"/>:
            <ActivityEstimate activity={activity} onChange={update}/>)}
          <span className="activity-planner-order">{marker}</span>
          <div className="activity-title-content">
            <div className="activity-title-line" ref={isEditing?inlineTitle:undefined}>
              {planning&&hasChildren&&<button type="button" className="icon-btn activity-outline-fold" aria-label={`${collapsed.includes(activity.id)?'展开':'收起'}子活动：${activity.title}`}
                title={collapsed.includes(activity.id)?'展开子活动':'收起子活动'} aria-expanded={!collapsed.includes(activity.id)}
                onClick={()=>setCollapsed(old=>old.includes(activity.id)?old.filter(id=>id!==activity.id):[...old,activity.id])}>
                {collapsed.includes(activity.id)?<ChevronRight size={15}/>:<ChevronDown size={15}/>}
              </button>}
              {isEditing?<>
                <input className="activity-inline-title" autoFocus maxLength={160} aria-label="编辑活动名称"
                  value={inlineDraft.title} onChange={event=>setInlineDraft({...inlineDraft,title:event.target.value})}
                  onKeyDown={event=>{
                    if(event.key==='Enter'&&!event.nativeEvent.isComposing){
                      event.preventDefault()
                      saveInline()
                    }
                  }}/>
                <button type="button" className="icon-btn" title="保存并收起" aria-label="保存并收起" onClick={saveInline}>
                  <Check size={16} aria-hidden="true"/>
                </button>
              </>:!planning&&splitGroup?<span className="activity-group-title">{activity.title}</span>:
              <button type="button" className="activity-title-button" aria-expanded={planning?false:undefined}
                aria-pressed={planning?undefined:row.done}
                onClick={()=>planning?setInlineDraft({id:activity.id,title:activity.title,note:activity.note??''}):
                  toggleDone(row)}>
                {activity.title}
              </button>}
              {!planning&&activity.note&&<button type="button" className="icon-btn activity-info-button"
                title="查看活动详情" aria-label={`查看详情：${activity.title}`} aria-haspopup="dialog" onClick={()=>{
                  setDetailId(activity.id)
                  detailDialog.current.showModal()
                }}><Info size={15} aria-hidden="true"/></button>}
              {stageTags.length>0&&<span className="activity-stage-tags" aria-label="项目阶段">
                {stageTags.map(stage=><span key={stage.round??'regular'} className={`activity-stage-tag${stage.round===null?' is-regular':` round-${stage.round}`}`} title={stage.title} aria-label={stage.title}>
                  {stage.round===null?<span>{stage.label}</span>:<><b>{stage.round+1}</b><span className="activity-stage-label">{stage.label}</span></>}
                </span>)}
              </span>}
            </div>
            {source&&!parent&&<small>{source.title}</small>}
            {activity.parts&&<small>{activity.parts.join(' · ')}</small>}
            {activity.retainedMerge&&<small>保留的合并记录</small>}
          </div>
        </div>
        {!planning&&(!hasChildren||Boolean(completedActivityEstimate(activity)||activity.extra))&&<div className="planned-todo-marks" role="group" aria-label={`${activity.title}的番茄进度`}>
          {rounds.flatMap(round=>Array.from({length:round.estimate},(_,slot)=>{
            const checked=round.marks.includes(slot)
            const label=round.index===0?`番茄 ${slot+1}`:`${round.label} · 番茄 ${slot+1}`
            return <button key={`${round.index}-${slot}`} type="button" data-round={round.color}
              aria-label={`${activity.title}：${label}`}
              title={`${round.label} · 番茄 ${slot+1}`} aria-pressed={checked} disabled={activity.retainedMerge} onClick={()=>mark(activity,round,slot)}>
              {checked&&<X size={12} aria-hidden="true"/>}
            </button>
          }))}
          {Array.from({length:activity.extra??0},(_,slot)=><button key={`extra-${slot}`} type="button"
            className="planned-todo-extra" aria-pressed="true" disabled={activity.retainedMerge} title={`额外番茄 ${slot+1}`}
            aria-label={`${activity.title}：撤销额外番茄 ${slot+1}`}
            onClick={()=>update(activity.id,{extra:activity.extra-1})}>
            <X size={12} aria-hidden="true"/>
          </button>)}
          {!row.done&&!activity.retainedMerge&&canAddRound&&<button type="button" className="planned-todo-add-extra"
            title={explorationOnly?'添加探索性番茄':'重新预估'}
            aria-label={`${activity.title}：${explorationOnly?'添加探索性番茄':'重新预估'}`}
            onClick={()=>openEstimate(activity)}>
            <Plus size={12} aria-hidden="true"/>
          </button>}
        </div>}
        {planning&&editingStructure&&!activity.retainedMerge&&<div className="activity-planner-actions planned-todo-actions">
          <button type="button" className="icon-btn" title={parent?'置顶到组内':'一键置顶'} aria-label={`置顶 ${activity.title}`} disabled={!row.previous} onClick={()=>move(row,'top')}><ArrowUpToLine size={16}/></button>
          <button type="button" className="icon-btn" aria-label={`上移 ${activity.title}`} disabled={!row.previous} onClick={()=>move(row,'up')}><ArrowUp size={16}/></button>
          <button type="button" className="icon-btn" aria-label={`下移 ${activity.title}`} disabled={!row.next} onClick={()=>move(row,'down')}><ArrowDown size={16}/></button>
          {!splitGroup&&<button type="button" className="icon-btn" title="缩进" aria-label={`缩进 ${activity.title}`}
            disabled={depth>0||hasChildren||!row.previous||row.previous.retainedMerge} onClick={()=>move(row,'indent')}><IndentIncrease size={16}/></button>}
          {parent&&<button type="button" className="icon-btn" title="取消缩进" aria-label={`取消缩进 ${activity.title}`}
            onClick={()=>move(row,'outdent')}><IndentDecrease size={16}/></button>}
          {activity.parts?.length>=2&&<MergeAction activity={activity} onUnmerge={onUnmerge}/>}
          <button type="button" className="icon-btn" title={returnLabel}
            aria-label={`${returnLabel}：${activity.title}`}
            onClick={()=>commit(returnOutlineRow(activities,activity.id))}><CornerUpLeft size={16} aria-hidden="true"/></button>
        </div>}
        {isEditing&&<div className="activity-details-inline" ref={inlineDetails}>
          <ActivityDetails activity={activity} note={inlineDraft.note}
            onNoteChange={note=>setInlineDraft({...inlineDraft,note})}/>
          {!splitGroup&&<div className="activity-planner-actions activity-details-tools">
            {activity.parts?.length>0&&splitGroups.size>0&&<label>所属活动
              <select value={splitSource(activity)?.id??''}
                onChange={event=>update(activity.id,{splitFrom:splitGroups.get(event.target.value)??null})}>
                <option value="">独立活动</option>
                {[...splitGroups.values()].map(group=><option key={group.id} value={group.id}>{group.title}</option>)}
              </select>
            </label>}
            <button type="button" className="guide-link" onClick={()=>{
              if(window.confirm(`删除「${activity.title}」？`)&&onRemove([activity.id]))setInlineDraft(null)
            }}>移除活动</button>
          </div>}
        </div>}
      </li>})}
    </ol>
    {!planning&&rows.some(({activity})=>activity.exploratory||activity.estimateRounds?.length>0)&&
      <div className="pomodoro-round-legend" aria-label="番茄方格颜色">
        {[['#77bdaa','首次'],['#dba45a','二次'],['#a78bfa','三次'],['#76b8fa','探索']].map(([color,label])=>
          <span key={label}><i style={{'--legend-color':color}} aria-hidden="true"/>{label}</span>)}
      </div>}
    {!planning&&<dialog ref={detailDialog} className="modal activity-details-dialog" aria-label="活动详情"
      onClose={()=>setDetailId(null)}>
      <div className="modal-header">
        <h2>{detailActivity?.title??'活动详情'}</h2>
        <button type="button" className="close" aria-label="关闭活动详情" onClick={()=>detailDialog.current.close()}><X size={18}/></button>
      </div>
      {detailActivity&&<ActivityDetails key={detailActivity.id} activity={detailActivity}
        onUpdate={patch=>update(detailActivity.id,patch)}/>}
      {error&&<p className="form-error" role="alert">{error}</p>}
    </dialog>}
    {!planning&&<dialog ref={estimateDialog} className="modal activity-details-dialog" aria-label="重新预估"
      onClose={()=>setEstimateDraft(null)}>
      <div className="modal-header"><h2>{`第${['一','二','三'][formalRounds]??'三'}次预估`}</h2>
        <button type="button" className="close" aria-label="关闭重新预估" onClick={()=>estimateDialog.current.close()}><X size={18}/></button>
      </div>
      {estimateActivity&&<form onSubmit={saveEstimate}>
        <strong>{estimateActivity.title}</strong>
        <label>接下来还需要几个番茄
          <select value={estimateDraft.count} onChange={e=>setEstimateDraft({...estimateDraft,count:Number(e.target.value)})}>
            {Array.from({length:7},(_,index)=>index+1).map(count=><option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <div className="actions">
          {formalRounds===0&&<button type="button" className="secondary" onClick={()=>{
            if(addExploration(estimateActivity))estimateDialog.current.close()
          }}>继续探索</button>}
          <button type="submit" className="primary">添加预估</button>
        </div>
      </form>}
      {error&&<p className="form-error" role="alert">{error}</p>}
    </dialog>}
    {error&&<p className="form-error" role="alert">{error}</p>}
  </>
}

function MergeAction({activity,onUnmerge}) {
  const label = completedMergeSlots(activity).length ? '拆开合并项' : '撤销合并'
  return <button type="button" className="icon-btn" title={label} aria-label={`${label}：${activity.title}`}
   onClick={()=>onUnmerge(activity)}><GitFork size={16} style={{transform:'rotate(180deg)'}} aria-hidden="true"/></button>
}

export default function DailyActivityPlanning({completed, activityPlan,onOpenProjects}) {
  const {budget,updateDay}=activityPlan
  const capacity = selectedBudgetHours(budget)>0 ? estimatePomodoroBudget(budget).available : null
  return <>
    <PomodoroBudget completed={completed} budget={budget} onBudgetChange={next=>updateDay({budget:next})}/>
    <ActivityPlanner capacity={capacity} activityPlan={activityPlan} onOpenProjects={onOpenProjects}/>
  </>
}

function ActivityPlanningGuide({onBulkAdd}) {
  const dialog=useRef(null)
  const example=useRef(null)
  const [roundIndex,setRoundIndex]=useState(null)
  const [drafts,setDrafts]=useState({})
  const [error,setError]=useState('')
  const round=roundIndex===null?null:planningGuideRounds[roundIndex]
  const draft=round?drafts[roundIndex]??{name:'',outcome:'',actions:'',defer:'',bulk:''}:null
  const updateDraft=(key,value)=>setDrafts(previous=>({...previous,[roundIndex]:{...draft,[key]:value}}))
  const questions=round?[
    {key:'name',label:'你想拆分哪项活动？',placeholder:'例如：撰写研究报告',max:120},
    {key:'outcome',label:round.outcome,placeholder:'写下这一轮的具体成果',max:700},
    {key:'actions',label:round.actions,placeholder:round.example,max:1200},
    {key:'defer',label:round.defer,placeholder:'可以稍后再处理的事项',max:700},
  ]:[]
  const addActivities=event=>{
    event.preventDefault()
    try {
      if(onBulkAdd(draft.bulk)){
        updateDraft('bulk','')
        setError('')
        dialog.current.close()
      }else setError('活动保存失败，请重试。')
    } catch(failure) {
      setError(failure.message)
    }
  }

  return <>
    <div className="activity-planner-heading">
      <h2>活动规划</h2>
      <button type="button" className="icon-btn" title="增量式拆分法" aria-label="查看增量式拆分法"
        aria-haspopup="dialog" onClick={()=>{
          setRoundIndex(null)
          setError('')
          if(example.current)example.current.open=false
          dialog.current.showModal()
        }}><Info size={16} aria-hidden="true"/></button>
    </div>
    <dialog ref={dialog} className={`modal activity-planning-guide${round?' is-questionnaire':''}`} aria-labelledby="activity-planning-guide-title">
      <div className="modal-header">
        <h2 id="activity-planning-guide-title">{round?round.title:'增量式拆分法'}</h2>
        <button type="button" className="close" aria-label="关闭增量式拆分法" onClick={()=>dialog.current.close()}>
          <X size={18} aria-hidden="true"/>
        </button>
      </div>
      {draft?<div className="activity-guide-assistant">
        <p>{round.description} 这些问题可以自由填写，帮助你梳理思路。</p>
        <div className="activity-guide-questionnaire">
          {questions.map(question=><label key={question.key} className="activity-guide-question">
            <span>{question.label}</span>
            {question.key==='name'?
              <input maxLength={question.max} placeholder={question.placeholder}
                value={draft[question.key]} onChange={event=>updateDraft(question.key,event.target.value)}/>:
              <textarea rows={3} maxLength={question.max} placeholder={question.placeholder}
                value={draft[question.key]} onChange={event=>updateDraft(question.key,event.target.value)}/>}
          </label>)}
        </div>
        <form className="activity-guide-bulk" onSubmit={addActivities}>
          <label className="activity-guide-question">批量添加活动
            <textarea rows={5} aria-label="批量添加活动" placeholder={'撰写研究报告\n- 列出完整提纲\n- 写下每节核心观点\n整理参考资料'}
              value={draft.bulk} onChange={event=>updateDraft('bulk',event.target.value)}/>
            <small>参考上面的回答，自行编写活动清单。每行一项，父活动下以「- 」开头的行表示子活动。</small>
          </label>
          {error&&<p className="form-error" role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" onClick={()=>{setError('');setRoundIndex(null)}}>返回</button>
            <button type="submit" className="primary" disabled={!draft.bulk.trim()}>批量添加</button>
          </div>
        </form>
      </div>:<>
      <blockquote>我现在是在完善一个局部，还是在推进一个整体？</blockquote>
      <p><strong>先做出一个粗糙但完整的版本，再一轮一轮地完善它。</strong></p>
      <p>试着从「按顺序推进」切换到「按版本推进」。</p>
      <ol className="activity-guide-rounds">
        {planningGuideRounds.map((item,index)=><li key={item.stage}>
          <button type="button" aria-label={`${item.title}，开始拆分问卷`} onClick={()=>{
            setRoundIndex(index)
            setError('')
          }}>
            <strong>{item.title}</strong><span>{item.description}</span>
          </button>
        </li>)}
      </ol>
      <section className="activity-guide-questions">
        <h3>💡 规划前，问问自己</h3>
        <ul>
          <li>这件事最粗糙但完整的版本是什么样的？</li>
          <li>如果只有很少的时间，我会先做什么？</li>
          <li>现在做什么，能给整体带来最大的价值？</li>
          <li>哪些细节可以留到下一轮？</li>
        </ul>
      </section>
      <p className="activity-guide-reminder">第一版不需要好。你只需要先拥有一个可以继续改进的版本。</p>
      <details ref={example} className="activity-guide-example">
        <summary>查看示例</summary>
        <h3>撰写一份研究报告</h3>
        <ol>
          <li><strong>搭骨架：</strong>列出完整提纲，每节先写一句核心观点。</li>
          <li><strong>补内容：</strong>补齐主要论证、数据和参考资料。</li>
          <li><strong>做优化：</strong>通读全文，调整逻辑、段落和表述。</li>
          <li><strong>磨细节：</strong>统一术语、优化图表，检查引用和格式。</li>
        </ol>
      </details>
      </>}
    </dialog>
  </>
}

function ActivityPlanner({capacity,activityPlan,onOpenProjects}) {
  const {activities,commit,error:storageError,groupBudgets,updateDay}=activityPlan
  const [title, setTitle] = useState('')
  const [projectMode,setProjectMode]=useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkError, setBulkError] = useState('')
  const [bulkCount, setBulkCount] = useState(0)
  const [editingStructure,setEditingStructure] = useState(false)
  const [mergeIds, setMergeIds] = useState([])
  const [editor, setEditor] = useState(null)
  const splitInput=useRef(null)
  const backlogRename=useRef(null)
  const cancelBacklogRename=useRef(null)
  const [error, setError] = useState('')
  const queue = activities.filter(activity => activity.selected)
  const candidates = activities.filter(activity => !activity.selected&&!activity.done)
  const selectedCandidates = candidates.filter(activity=>mergeIds.includes(activity.id))
  const selectCandidates = (ids,checked)=>setMergeIds(current=>
    checked?[...new Set([...current,...ids])]:current.filter(id=>!ids.includes(id)),
  )
  const splitGroups = new Map()
  for (const activity of activities) {
    for(const parent of [splitSource(activity),activity.outlineGroup]){
      if(parent)splitGroups.set(parent.id,parent)
    }
  }
  const candidateRows = outlineRows(candidates,false)
  const candidateById = new Map(candidates.map(item=>[item.id,item]))
  const subtreeEnd = index=>{
    let end=index+1
    while(end<candidateRows.length&&candidateRows[end].depth>candidateRows[index].depth)end++
    return end
  }
  const splitRowIndex=editor?.kind==='split'?candidateRows.findIndex(row=>
    row.activity.id===(editor.id??editor.outlineParentId??`split:${editor.parent?.id}`)):-1
  const splitEndIndex=splitRowIndex>=0?subtreeEnd(splitRowIndex)-1:-1
  const total = totalPlannedPomodoros(activities,groupBudgets)
  const overCapacity = capacity===null?0:Math.max(total-capacity,0)
  const capacityLabel = capacity===null?`已安排 ${total} 个番茄，容量待估计`:
    `已安排 ${total} 个番茄，容量 ${capacity} 个${overCapacity?`，超出 ${overCapacity} 个`:''}`

  const setGroupBudget = (id,value) => {
    const amount = Number(value)
    if (!Number.isSafeInteger(amount)||amount<0) return
    const next = {...groupBudgets,[id]:amount}
    try {
      updateDay({groupBudgets:next})
      setError('')
    } catch {
      setError('浏览器无法保存分组预算。')
    }
  }

  const update = (id, patch) => commit(activities.map(activity => activity.id === id ? {...activity,...patch} : activity))
  const add = event => {
    event.preventDefault()
    if (title.trim() && commit([...activities,newActivity(title.trim())])) setTitle('')
  }
  const insertBulk = text => {
    const additions = parseBulkActivities(text).flatMap(block=>{
      const splitFrom = block.title?{id:crypto.randomUUID(),title:block.title}:null
      return block.activities.map(title=>splitFrom?{...newActivity(title),splitFrom}:newActivity(title))
    })
    return additions.length&&commit([...activities,...additions])?additions.length:0
  }
  const addBulk = event => {
    event.preventDefault()
    try {
      const count=insertBulk(bulkText)
      if (count) {
        setBulkText('')
        setBulkError('')
        setBulkCount(count)
      }
    } catch (failure) {
      setBulkError(failure.message)
    }
  }
  const schedule = items => {
    const selected = new Set(items.map(item=>item.id))
    if (commit([...activities.filter(item=>!selected.has(item.id)),...items.map(item=>resetActivityProgress(item,true))])) {
      setMergeIds(ids=>ids.filter(id=>!selected.has(id)))
      if(selected.has(editor?.id))setEditor(null)
      return true
    }
    return false
  }
  const unmerge = (activity,sources,assignments) => {
    try {
      const restored = restoreMergedActivities(activity,sources,assignments)
      if (!commit(activities.flatMap(item=>item.id===activity.id?restored:[item]))) return
      setMergeIds(ids=>ids.filter(id=>id!==activity.id))
      setEditor(null)
      setError('')
    } catch (failure) {
      setError(failure.message)
    }
  }
  const startUnmerge = activity => {
    const sources = activity.mergeSources??activity.parts.map(part=>newActivity(part))
    const slots = completedMergeSlots(activity)
    if (!slots.length) {
      unmerge(activity,sources,[])
      return
    }
    openEditor({kind:'unmerge',id:activity.id,sources,assignments:slots.map(()=>KEEP_MERGED),distribute:false})
  }
  const saveUnmerge = event => {
    event.preventDefault()
    const activity = activities.find(item=>item.id===editor.id)
    if (!activity) {
      setEditor(null)
      return
    }
    if (completedMergeSlots(activity).length!==editor.assignments.length) {
      startUnmerge(activity)
      setError('番茄进度已变化，请重新确认。')
      return
    }
    unmerge(activity,editor.sources,editor.assignments)
  }
  const addSplitChild = event => {
    event.preventDefault()
    const title = editor.text.trim()
    const source = activities.find(item=>item.id===editor.id)
    const sourceRow = candidateRows.find(row=>row.activity.id===editor.id)
    const outlineParentId=editor.outlineParentId??(sourceRow?.parent&&!sourceRow.parent.splitGroup?source.id:undefined)
    const parent = editor.parent??(source&&(sourceRow?.parent?.splitGroup??{id:source.id,title:source.title}))
    if (!title||!parent) return

    const linked=source?incrementalTaskIds(source):editor.linkedTaskIds??[]
    const child = {...newActivity(title),...(linked.length?{incrementalTaskIds:linked}:{}),...(outlineParentId?
      {outlineParentId}:{splitFrom:parent})}
    const last = activities.find(item=>item.id===editor.lastId)??activities.findLast(item=>
      outlineParentId?item.outlineParentId===outlineParentId:splitSource(item)?.id===parent.id)
    let next
    if (source) {
      const recorded = completedMergeSlots(source).length>0||source.note||source.done
      next = activities.flatMap(item=>item.id===source.id?
        (outlineParentId?[item,child]:recorded?[{...item,splitFrom:parent,outlineParentId:`split:${parent.id}`},child]:[child]):[item])
    } else {
      next = activities.toSpliced(last?activities.indexOf(last)+1:activities.length,0,child)
    }
    if (!commit(next)) return
    setMergeIds(ids=>ids.filter(id=>id!==source?.id))
    setEditor({kind:'split',parent,outlineParentId,lastId:child.id,text:'',linkedTaskIds:linked})
    splitInput.current?.focus()
  }
  const saveEdit = event => {
    event?.preventDefault()
    const originalTitle=editor.kind==='rename-group'?splitGroups.get(editor.id)?.title:
      editor.kind==='rename'?candidates.find(item=>item.id===editor.id)?.title:undefined
    const text = editor.text.trim()||originalTitle
    if (!text) return false
    if (editor.kind === 'merge') {
      const sources = candidates.filter(item=>editor.ids.includes(item.id))
      if (sources.length<2) {
        setError('请选择至少两项待整理活动。')
        return false
      }
      const sourceParents=sources.map(source=>candidateRows.find(row=>row.activity.id===source.id)?.parent)
      const parent=sourceParents[0]
      const sameParent=sourceParents.every(candidate=>candidate?.id===parent?.id)
      const merged = combineActivities(newActivity(text),sources)
      if(sameParent){
        merged.outlineParentId=parent?.id??null
        merged.outlineGroup=parent?.splitGroup
        merged.splitFrom=parent?.splitGroup??null
      }
      if (!commit([...activities.filter(item=>!sources.includes(item)),merged])) return false
      setMergeIds([])
    } else if(editor.kind==='rename-group'){
      if(text!==originalTitle&&!activityPlan.updateGroup(editor.id,{title:text}))return false
    } else if (!update(editor.id,{
      title:text,
      ...(editor.groupId!==undefined?{splitFrom:splitGroups.get(editor.groupId)??null}:{}),
    })) return false
    setEditor(null)
    return true
  }
  useEffect(()=>{
    if(editor?.kind!=='rename'&&editor?.kind!=='rename-group')return
    const outsideClick=event=>{
      if(!backlogRename.current||backlogRename.current.contains(event.target)||
        cancelBacklogRename.current?.contains(event.target))return
      let saved=false
      // Save before the clicked control acts on the updated activity list.
      flushSync(()=>{saved=saveEdit()})
      if(!saved){
        event.preventDefault()
        event.stopPropagation()
      }
    }
    document.addEventListener('click',outsideClick,true)
    return ()=>document.removeEventListener('click',outsideClick,true)
  })
  const openEditor = next => {
    setError('')
    setEditor(next)
  }
  const editActivity = activity=>openEditor({
    kind:'rename',id:activity.id,text:activity.title,
    groupId:activity.parts?.length?(splitSource(activity)?.id??''):undefined,
  })
  const removeActivities = ids=>{
    const removed = new Set(ids)
    const parents = new Map([...outlineRows(activities),...candidateRows].map(row=>[row.activity.id,row.parent]))
    const next = activities.filter(item=>!removed.has(item.id)).map(item=>{
      let parent = parents.get(item.id)
      if(!parent||!removed.has(parent.id))return item
      while(parent&&removed.has(parent.id))parent=parents.get(parent.id)
      return {...item,outlineParentId:parent?.id??null,outlineGroup:parent?.splitGroup}
    })
    if(!commit(next))return false
    setMergeIds(current=>current.filter(id=>!removed.has(id)))
    if((editor?.id&&removed.has(editor.id))||editor?.kind==='merge')setEditor(null)
    return true
  }

  const splitEditor = editor?.kind==='split'&&<li className="activity-inline-split-row">
    <form id="activity-inline-split" className="activity-inline-split" onSubmit={addSplitChild}>
      <div className="activity-planner-add">
        <input ref={splitInput} autoFocus maxLength={160} aria-label="子活动名称"
          placeholder="输入子活动名称" value={editor.text}
          onChange={event=>setEditor({...editor,text:event.target.value})}/>
        <button type="submit" className="secondary" disabled={!editor.text.trim()}><Plus size={15}/> 添加</button>
        <button type="button" className="icon-btn" aria-label="收起子活动编辑框" title="收起" onClick={()=>openEditor(null)}>
          <Check size={15} aria-hidden="true"/>
        </button>
      </div>
      {storageError&&<p className="form-error" role="alert">{storageError}</p>}
    </form>
  </li>

  return <section className="card activity-planner" aria-label="活动规划">
    <ActivityPlanningGuide onBulkAdd={insertBulk}/>
    <div className="activity-planner-columns">
      <section aria-label="待整理活动">
        <div className="activity-backlog-header">
          <h3>待整理活动</h3>
          <div className="activity-backlog-modes" role="group" aria-label="活动来源">
            <button type="button" aria-pressed={!projectMode} onClick={()=>setProjectMode(false)}>直接输入</button>
            <button type="button" aria-label="从项目选择活动" aria-pressed={projectMode} onClick={()=>{setProjectMode(true);if(editor?.kind!=='unmerge')openEditor(null)}}><FolderOpen size={14}/> 项目活动</button>
          </div>
        </div>
        {projectMode?<ProjectTaskPicker activityPlan={activityPlan} onOpenProjects={onOpenProjects}/>:<>
        <form className="activity-planner-add" onSubmit={add}>
          <input aria-label="活动名称" placeholder="输入活动名称" maxLength={160} value={title} onChange={event=>setTitle(event.target.value)}/>
          <button type="submit" className="secondary" disabled={!title.trim()}><Plus size={15}/> 添加</button>
        </form>
        {candidateRows.length>0 ? <ul className="activity-planner-list activity-planner-backlog">
          {candidateRows.map(({activity,depth,hasChildren},index)=>{
            const group=activity.splitGroup
            const id=group?.id??activity.id
            const groupItems=candidateRows.slice(index,subtreeEnd(index))
              .filter(row=>!row.activity.splitGroup).map(row=>candidateById.get(row.activity.id))
            const addingToGroup=editor?.kind==='split'&&editor.parent?.id===id
            const renamingGroup=editor?.kind==='rename-group'&&editor.id===id
            const splitting=editor?.kind==='split'&&editor.id===activity.id
            const renaming=editor?.kind==='rename'&&editor.id===activity.id
            const groupIds=groupItems.map(activity=>activity.id)
            const selectedCount=groupIds.filter(id=>mergeIds.includes(id)).length
            const indent={paddingInlineStart:Math.min(depth,3)*12}
            return <Fragment key={activity.id}>
            {group?<li className="activity-planner-split-heading" style={indent}>
              <div className="activity-planner-name">
              <input type="checkbox" aria-label={`选择整组活动：${group.title}`}
                checked={selectedCount===groupIds.length}
                ref={input=>{if(input)input.indeterminate=selectedCount>0&&selectedCount<groupIds.length}}
                onChange={event=>selectCandidates(groupIds,event.target.checked)}/>
              {renamingGroup?<form ref={backlogRename} className="activity-backlog-rename activity-title-line" onSubmit={saveEdit}>
                <input className="activity-inline-title" aria-label="编辑父活动名称" autoFocus maxLength={160}
                  value={editor.text} onChange={event=>setEditor({...editor,text:event.target.value})}/>
                <button type="submit" className="icon-btn" title="保存父活动名称" aria-label="保存父活动名称"
                  disabled={!editor.text.trim()}><Check size={15} aria-hidden="true"/></button>
              </form>:<button type="button" className="activity-title-button"
                onClick={()=>openEditor({kind:'rename-group',id,text:group.title})}>{group.title}</button>}
              </div>
              <div className="activity-planner-actions activity-planner-item-actions">
               {renamingGroup&&<button ref={cancelBacklogRename} type="button" className="icon-btn" title="取消编辑"
                aria-label={`取消编辑：${group.title}`} onClick={()=>openEditor(null)}>
                <X size={15} aria-hidden="true"/>
               </button>}
               <button type="button" className="icon-btn" title="添加子活动" aria-label={`向 ${group.title} 添加子活动`}
                aria-expanded={addingToGroup} aria-controls={addingToGroup?'activity-inline-split':undefined}
                onClick={()=>openEditor(addingToGroup?null:{kind:'split',parent:splitGroups.get(id),text:''})}>
                <Plus size={14} aria-hidden="true"/>
               </button>
               <button type="button" className="icon-btn activity-planner-pick"
                title="整组加入今日顺序" aria-label={`整组加入今日顺序：${group.title}`}
                onClick={()=>{if(schedule(groupItems))openEditor(null)}}>
                 <ArrowRight size={16} aria-hidden="true"/>
               </button>
              </div>
            </li>:<li className={hasChildren?'activity-planner-split-heading':undefined} style={indent}>
            <div className="activity-planner-name">
              <input type="checkbox" aria-label={`${hasChildren?'选择整组活动':'选择活动'}：${activity.title}`}
                checked={selectedCount===groupIds.length}
                ref={input=>{if(input)input.indeterminate=selectedCount>0&&selectedCount<groupIds.length}}
                onChange={event=>selectCandidates(groupIds,event.target.checked)}/>
              {renaming?<form ref={backlogRename} className="activity-backlog-rename" onSubmit={saveEdit}>
                <div className="activity-title-line">
                  <input className="activity-inline-title" aria-label="编辑待整理活动名称" required autoFocus
                    maxLength={160} value={editor.text} onChange={event=>setEditor({...editor,text:event.target.value})}/>
                  <button type="submit" className="icon-btn" title="保存名称" aria-label="保存待整理活动名称"
                    disabled={!editor.text.trim()}><Check size={16} aria-hidden="true"/></button>
                </div>
                {editor.groupId!==undefined&&splitGroups.size>0&&<label>所属活动
                  <select value={editor.groupId} onChange={event=>setEditor({...editor,groupId:event.target.value})}>
                    <option value="">独立活动</option>
                    {[...splitGroups.values()].map(parent=><option key={parent.id} value={parent.id}>{parent.title}</option>)}
                  </select>
                </label>}
              </form>:<div className="activity-title-content">
                <button type="button" className="activity-title-button" onClick={()=>editActivity(activity)}>{activity.title}</button>
                {activity.parts&&<small>{activity.parts.join(" · ")}</small>}
              </div>}
            </div>
            <div className="activity-planner-actions activity-planner-item-actions">
              {hasChildren?<button type="button" className="icon-btn" title="添加子活动" aria-label={`向 ${activity.title} 添加子活动`}
                aria-expanded={addingToGroup} onClick={()=>openEditor(addingToGroup?null:{
                  kind:'split',parent:{id:activity.id,title:activity.title},outlineParentId:activity.id,text:'',
                })}><Plus size={14} aria-hidden="true"/></button>:
                activity.parts?.length>=2?<MergeAction activity={activity} onUnmerge={startUnmerge}/>:
                <button type="button" className="icon-btn" title="拆分" aria-label={`拆分 ${activity.title}`}
                 aria-expanded={splitting} aria-controls={splitting?'activity-inline-split':undefined}
                 onClick={()=>openEditor(splitting?null:{kind:'split',id:activity.id,text:''})}><GitFork size={16} style={{transform:'rotate(180deg)'}} aria-hidden="true"/></button>}
              {renaming&&<button ref={cancelBacklogRename} type="button" className="icon-btn" title="取消编辑"
                aria-label={`取消编辑：${activity.title}`} onClick={()=>openEditor(null)}>
                <X size={16} aria-hidden="true"/>
              </button>}
              <button type="button" className="icon-btn activity-planner-pick" title={hasChildren?'整组加入今日顺序':'选入今日'}
                aria-label={`${hasChildren?'整组加入今日顺序':'选入今日'}：${activity.title}`}
                onClick={()=>{if(schedule(groupItems)&&hasChildren)openEditor(null)}}><ArrowRight size={17} aria-hidden="true"/></button>
            </div>
            </li>}
            {index===splitEndIndex&&splitEditor}
          </Fragment>})}
        </ul> : <p className="activity-planner-empty">暂无待整理的活动</p>}
        {candidates.length>0&&<div className="activity-planner-actions">
          <button type="button" className="secondary" disabled={selectedCandidates.length<2}
            onClick={()=>openEditor({kind:'merge',ids:selectedCandidates.map(item=>item.id),text:''})}>合并所选</button>
          <button type="button" className="icon-btn" title="删除所选活动" aria-label="删除所选活动"
            disabled={!selectedCandidates.length} onClick={()=>{
              if(window.confirm(`删除选中的 ${selectedCandidates.length} 项活动？`))removeActivities(selectedCandidates.map(item=>item.id))
            }}><Trash2 size={16} aria-hidden="true"/></button>
        </div>}
        </>}
      </section>
      <section aria-label="今日顺序">
        <div className="activity-planner-queue-head">
          <h3>今日顺序</h3>
          <div className="activity-planner-queue-tools">
            <output className={`activity-planner-capacity${overCapacity?' is-over':''}`}
              aria-label={capacityLabel} title={capacityLabel}>
              <span className="activity-planner-tomato" aria-hidden="true"/>
              <span aria-hidden="true">{total} / {capacity??'—'}</span>
              {overCapacity>0&&<span className="activity-planner-capacity-over" aria-hidden="true">+{overCapacity}</span>}
            </output>
            {queue.some(activity=>!activity.retainedMerge)&&<button type="button" className="icon-btn activity-planner-order-toggle"
              aria-label={editingStructure?'完成整理':'整理顺序'} title={editingStructure?'完成整理':'整理顺序'}
              aria-pressed={editingStructure} onClick={()=>setEditingStructure(value=>!value)}>
              {editingStructure?<Check size={16} aria-hidden="true"/>:<ListOrdered size={16} aria-hidden="true"/>}
            </button>}
          </div>
        </div>
        {queue.length>0?<PlannedTodos activityPlan={activityPlan} planning editingStructure={editingStructure} onUnmerge={startUnmerge}
          onRemove={removeActivities} splitGroups={splitGroups} groupBudgets={groupBudgets} onGroupBudgetChange={setGroupBudget}/>:
          <p className="activity-planner-empty">从待整理活动选入今天要做的事。</p>}
      </section>
    </div>
    {editor?.kind==='unmerge'&&<form className="activity-planner-editor activity-merge-allocation" onSubmit={saveUnmerge}>
      <h3>拆开合并项</h3>
      {!editor.distribute&&<p>已完成的 {editor.assignments.length} 个番茄将留在原合并项。</p>}
      {editor.distribute&&editor.assignments.map((value,index)=><label key={index}>番茄 {index+1}
        <select autoFocus={index===0} value={value}
         onChange={event=>setEditor({...editor,assignments:editor.assignments.map((id,slot)=>slot===index?event.target.value:id)})}>
          <option value={KEEP_MERGED}>留在原合并项</option>
          {editor.sources.map(source=><option key={source.id} value={source.id}>{source.title}</option>)}
        </select>
      </label>)}
      <div className="activity-planner-actions">
        <button type="button" className="guide-link" onClick={()=>{setEditor(null);setError('')}}>取消</button>
        {editor.distribute?
          <button type="button" className="secondary" onClick={()=>setEditor({
           ...editor,distribute:false,assignments:editor.assignments.map(()=>KEEP_MERGED),
          })}>全部留在原项</button>:
          <button type="button" className="secondary" onClick={()=>setEditor({...editor,distribute:true})}>分配到子活动</button>}
        <button type="submit" className="primary">{editor.distribute?'拆开并保存':'拆开并保留记录'}</button>
      </div>
    </form>}
    {editor?.kind==='merge'&&<form className="activity-planner-editor" onSubmit={saveEdit}>
      <label>合并后的活动名称
        <input autoFocus required maxLength={160} value={editor.text} onChange={event=>setEditor({...editor,text:event.target.value})}/>
      </label>
      <div className="activity-planner-actions">
        <button type="button" className="secondary" onClick={()=>{setEditor(null);setError('')}}>取消</button>
        <button type="submit" className="primary">保存</button>
      </div>
    </form>}
    {editor?.kind!=='split'&&(error||storageError)&&<p className="form-error" role="alert">{error||storageError}</p>}
    {!projectMode&&<details className="activity-planner-editor activity-planner-bulk-section">
      <summary>批量添加活动</summary>
      <form className="activity-planner-bulk" onSubmit={addBulk}>
        <p id="activity-bulk-help">每行一项。标题下一行以「-」开头，就会归到该标题下。</p>
        <textarea id="activity-bulk-input" aria-label="批量添加活动" aria-describedby="activity-bulk-help" rows={5}
          placeholder="在这里输入或粘贴活动清单"
          value={bulkText} onChange={event=>{setBulkText(event.target.value);setBulkError('');setBulkCount(0)}}/>
        <figure className="activity-planner-bulk-example">
          <figcaption>示例</figcaption>
          <pre>{`写周报
- 汇总本周进展
- 写下周计划

准备组会
- 整理实验图表
- 写汇报提纲

预约会议室`}</pre>
        </figure>
        {bulkError&&<p className="form-error" role="alert">{bulkError}</p>}
        <div className="activity-planner-bulk-actions">
          <button type="submit" className="secondary" disabled={!bulkText.trim()}><Plus size={15}/> 批量添加</button>
          {bulkCount>0&&<span role="status">已添加 {bulkCount} 项活动</span>}
        </div>
      </form>
    </details>}
  </section>
}
