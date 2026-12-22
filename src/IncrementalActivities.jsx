import {useRef,useState} from 'react'
import TemporalInput from './TemporalInput.jsx'
import {calendarDate} from './historyCalendar.js'
import {Archive,ArchiveRestore,ArrowRight,ChevronDown,ChevronRight,PanelRightClose,PanelRightOpen,Trash2,X} from 'lucide-react'
import {canScheduleProjectTask,createIncrementalActivity,deleteIncrementalProject,incrementalProgress,projectStages,scheduleProjectTasks,setProjectTaskDone} from './incrementalActivities.js'
import ProjectActivityTree,{ProjectTreeFilters} from './ProjectActivityTree.jsx'

function ProjectProgress({project,progress}) {
  const stages=projectStages(project)
  const completed=[...progress.tasks.values()].filter(task=>task.done).length
  return <div className="incremental-overview">
    {project.mode!=='regular'&&<span><b>{progress.completedRounds}/{stages.length}</b> 轮完成</span>}
    <span><b>{completed}/{progress.tasks.size}</b> 项完成</span>
    <span className="project-pomodoro-progress">🍅 <b>{progress.pomodoros}</b> 个</span>
    <span className="project-deadline">DDL <b>{project.dueDate?<time dateTime={project.dueDate}>{project.dueDate}</time>:'—'}</b></span>
  </div>
}

export function ProjectTaskPicker({activityPlan,onOpenProjects}) {
  const projects=activityPlan.planning.incrementalActivities??[]
  const summaries=projects.filter(project=>!project.archived).map(project=>{
    const progress=incrementalProgress(activityPlan.planning,project)
    const available=[...progress.tasks.values()].filter(task=>canScheduleProjectTask(task,activityPlan.date))
    return {project,progress,available}
  })
  const [projectId,setProjectId]=useState(null)
  const [selected,setSelected]=useState([])
  const current=summaries.find(item=>item.project.id===projectId)??summaries[0]
  const schedule=(project,ids)=>{
    if(scheduleProjectTasks(activityPlan,project,ids))setSelected(old=>old.filter(id=>!ids.includes(id)))
  }
  const toggleDone=(project,id,done)=>{
    if(activityPlan.savePlanning(setProjectTaskDone(activityPlan.planning,project.id,id,done,calendarDate())))
      setSelected(old=>old.filter(taskId=>taskId!==id))
  }
  const chosen=current?.available.filter(task=>selected.includes(task.id)).map(task=>task.id)??[]
  return <section className="project-task-picker" aria-label="进行中的项目">
    <div className="incremental-header"><h3>进行中的项目</h3>
      <button type="button" className="guide-link" onClick={onOpenProjects}>项目管理 <ChevronRight size={13}/></button>
    </div>
    {current?<>
      <select className="project-picker-select" aria-label="选择项目" value={current.project.id}
        onChange={event=>{setProjectId(event.target.value);setSelected([])}}>
        {summaries.map(({project,available})=><option key={project.id} value={project.id}>{project.title} · {available.length} 项可选</option>)}
      </select>
      <div className="project-picker-body">
        {current.progress.tasks.size?<><ProjectActivityTree key={current.project.id} project={current.project} progress={current.progress} selected={selected} scheduleDate={activityPlan.date}
          onSelect={(id,checked)=>setSelected(old=>checked?[...old,id]:old.filter(item=>item!==id))} onSchedule={ids=>schedule(current.project,ids)}
          onToggleDone={(id,done)=>toggleDone(current.project,id,done)}
          onDetailsChange={next=>activityPlan.savePlanning({...activityPlan.planning,incrementalActivities:projects.map(project=>project.id===next.id?next:project)})}/>
          <div className="project-picker-actions"><button type="button" className="secondary" disabled={!chosen.length}
            onClick={()=>schedule(current.project,chosen)}>选入今日顺序{chosen.length?`（${chosen.length}）`:''}</button></div></>:<p className="activity-planner-empty">暂无可选活动。请在项目管理中补充规划。</p>}
      </div>
    </>:<p className="activity-planner-empty">当前没有进行中的项目。</p>}
  </section>
}

function ProjectQuestionnaire({project,activeRound,onChange}) {
  const stages=projectStages(project)
  const round=project.rounds[activeRound]
  const definition=stages[activeRound]
  const carryover=activeRound>0?project.rounds[activeRound-1].answers.defer.trim():''
  return <aside className="project-questionnaire" aria-label="本轮规划问卷">
    <div className={`project-questionnaire-title round-${activeRound}`}><span className="project-round-dot"/><h3>{definition.title}</h3></div>
    <p className="incremental-description">{definition.description}</p>
    {carryover&&<div className="incremental-carryover"><strong>上一轮留下的提醒</strong><p>{carryover}</p></div>}
    <div className="incremental-questionnaire">
      {['outcome','actions','defer'].map(key=><label key={key}>{definition[key]}
        <textarea rows={3} maxLength={2000} readOnly={project.archived} value={round.answers[key]} onChange={event=>onChange({rounds:project.rounds.map((item,index)=>index===activeRound?{...item,answers:{...item.answers,[key]:event.target.value}}:item)})}/></label>)}
    </div>
  </aside>
}

export default function IncrementalActivities({activityPlan,initialProjectId,creating,onCreatingChange,onOpenDaily}) {
  const {planning,savePlanning}=activityPlan
  const projects=planning.incrementalActivities??[]
  const [newTitle,setNewTitle]=useState('')
  const [mode,setMode]=useState('incremental')
  const [createdDate,setCreatedDate]=useState(calendarDate)
  const [dueDate,setDueDate]=useState('')
  const [showSelector,setShowSelector]=useState(false)
  const [query,setQuery]=useState('')
  const [activeId,setActiveId]=useState(initialProjectId??null)
  const [activeRound,setActiveRound]=useState(0)
  const [treeFilters,setTreeFilters]=useState({hiddenRounds:[],hideDone:false})
  const [questionnaireOpen,setQuestionnaireOpen]=useState(true)
  const [history,setHistory]=useState(false)
  const [archiveExpanded,setArchiveExpanded]=useState(()=>!projects.some(item=>!item.archived)&&projects.some(item=>item.archived))
  const deleteDialog=useRef(null)
  const activeProjects=projects.filter(item=>!item.archived)
  const archivedProjects=projects.filter(item=>item.archived)
  const search=query.trim().toLocaleLowerCase()
  const matches=item=>item.title.toLocaleLowerCase().includes(search)
  const matchingActive=activeProjects.filter(matches)
  const matchingArchived=archivedProjects.filter(matches)
  const project=projects.find(item=>item.id===activeId)??activeProjects[0]??archivedProjects[0]
  const stages=project?projectStages(project):[]
  const progress=project?incrementalProgress(planning,project):null
  const saveProjects=next=>savePlanning({...planning,incrementalActivities:next})
  const saveProject=patch=>saveProjects(projects.map(item=>item.id===project.id?{...item,...patch}:item))
  const chooseProject=id=>{setActiveId(id);setActiveRound(0);setHistory(false);setQuestionnaireOpen(true);setTreeFilters({hiddenRounds:[],hideDone:false});setShowSelector(false);setQuery('')}
  const toggleArchive=()=>{
    if(saveProject({archived:!project.archived})){
      setArchiveExpanded(!project.archived)
      chooseProject(project.id)
    }
  }
  const deleteProject=()=>{
    if(!project)return
    if(savePlanning(deleteIncrementalProject(planning,project.id))){
      deleteDialog.current.close()
      chooseProject(null)
    }
  }
  const projectCard=item=>{
    const summary=incrementalProgress(planning,item)
    const done=[...summary.tasks.values()].filter(task=>task.done).length
    return <button key={item.id} type="button" className="incremental-project-row" aria-pressed={item.id===project?.id} onClick={()=>chooseProject(item.id)}>
      <span className="project-list-info"><strong>{item.title}</strong><small>{done}/{summary.tasks.size} 项{item.dueDate&&<> · <time dateTime={item.dueDate}>DDL {item.dueDate}</time></>}</small></span>
    </button>
  }
  const create=event=>{
    event.preventDefault()
    if(!newTitle.trim()||!createdDate)return
    const created={...createIncrementalActivity(newTitle.trim(),mode),createdDate,...(dueDate?{dueDate}:{})}
    if(saveProjects([...projects,created])){
      setNewTitle('');setCreatedDate(calendarDate());setDueDate('');onCreatingChange(false);chooseProject(created.id)
    }
  }
  return <div className="project-management">
    {creating&&<form className="card project-create-form" onSubmit={create}>
      <label>项目名称<input autoFocus maxLength={120} placeholder="例如：撰写论文" value={newTitle} onChange={event=>setNewTitle(event.target.value)}/></label>
      <label>规划方式<select value={mode} onChange={event=>setMode(event.target.value)}><option value="incremental">增量式规划</option><option value="regular">常规规划</option></select></label>
      <label>添加日期<TemporalInput type="date" aria-label="添加日期" required value={createdDate} onChange={event=>setCreatedDate(event.target.value)}/></label>
      <label>DDL（可选）<TemporalInput type="date" aria-label="DDL" value={dueDate} onChange={event=>setDueDate(event.target.value)}/></label>
      <div className="project-create-actions"><button type="button" className="secondary" onClick={()=>onCreatingChange(false)}>取消</button><button type="submit" className="primary" disabled={!newTitle.trim()||!createdDate}>创建</button></div>
    </form>}
    <div className="project-management-layout project-tree-management-layout">
      <aside className="card project-management-list project-selector">
        <div className="project-selector-heading"><h2>当前项目</h2>
          <button type="button" className="project-selector-control" aria-label="切换项目" aria-expanded={showSelector}
            onClick={()=>{setShowSelector(old=>!old);setQuery('')}}>
            <span className="incremental-project-row project-selector-current"><span className="project-list-info"><strong>{project?.title??'选择项目'}</strong>
              {project&&<small>{[...progress.tasks.values()].filter(task=>task.done).length}/{progress.tasks.size} 项{project.archived?' · 已归档':''}{project.dueDate&&<> · <time dateTime={project.dueDate}>DDL {project.dueDate}</time></>}</small>}</span></span>
            <span className="project-selector-arrow" aria-hidden="true">{showSelector?<ChevronDown size={17}/>:<ChevronRight size={17}/>}</span>
          </button>
        </div>
        {showSelector&&<div className="project-selector-panel">
          <input autoFocus type="search" aria-label="搜索项目" placeholder="搜索项目名称" value={query} onChange={event=>setQuery(event.target.value)}/>
          <div className="project-selector-scroll">
            {matchingActive.length?matchingActive.map(projectCard):<p className="activity-planner-empty">{search?'没有匹配的进行中项目':'暂无进行中的项目'}</p>}
            {archivedProjects.length>0&&(!search||matchingArchived.length>0)&&<div className="project-archived-section">
              <button type="button" className="guide-link project-archived-toggle" aria-expanded={archiveExpanded||!!search} onClick={()=>setArchiveExpanded(old=>!old)}>
                {archiveExpanded||search?<ChevronDown size={14}/>:<ChevronRight size={14}/>} 已归档（{matchingArchived.length}）
              </button>
              {(archiveExpanded||search)&&<div className="project-archived-list">{matchingArchived.map(projectCard)}</div>}
            </div>}
          </div>
        </div>}
      </aside>
      <section className="card project-management-detail">
        {project?<>
          <div className="project-detail-heading"><div><h2>{project.title}</h2><div className="project-date-summary">
            {project.archived&&<span>已归档</span>}
            {project.createdDate&&<span>添加于 <time dateTime={project.createdDate}>{project.createdDate}</time></span>}
          </div></div>
            <div className="project-detail-actions"><button type="button" className="secondary" aria-pressed={history} onClick={()=>{setHistory(old=>!old);setTreeFilters({hiddenRounds:[],hideDone:false})}}>{history?'整体规划':'历史回顾'}</button>
              {!project.archived&&<button type="button" className="secondary" onClick={onOpenDaily}>规划今日 <ArrowRight size={15}/></button>}
              <button type="button" className="icon-btn project-lifecycle-action" title={project.archived?'恢复项目':'归档项目'} aria-label={project.archived?'恢复项目':'归档项目'} onClick={toggleArchive}>{project.archived?<ArchiveRestore size={17}/>:<Archive size={17}/>}</button>
              <button type="button" className="icon-btn project-lifecycle-action project-delete-action" title="删除项目" aria-label="删除项目" onClick={()=>deleteDialog.current.showModal()}><Trash2 size={17}/></button></div></div>
          <ProjectProgress project={project} progress={progress}/>
          <details className="project-meta"><summary>项目目标与设置</summary><div className="project-overview-fields"><label>项目名称<input value={project.title} readOnly={project.archived} maxLength={120} onChange={event=>{if(event.target.value.trim())saveProject({title:event.target.value})}}/></label>
            <div className="project-date-fields"><label>添加日期<TemporalInput type="date" aria-label="添加日期" readOnly={project.archived} value={project.createdDate??''} onChange={event=>saveProject({createdDate:event.target.value||undefined})}/></label>
              <label>DDL（可选）<TemporalInput type="date" aria-label="DDL" readOnly={project.archived} value={project.dueDate??''} onChange={event=>saveProject({dueDate:event.target.value||undefined})}/></label></div>
            <label>项目目标<textarea rows={2} maxLength={2000} readOnly={project.archived} value={project.goal??''} placeholder="希望最终交付什么成果？" onChange={event=>saveProject({goal:event.target.value})}/></label></div></details>
          <div className="project-edit-round-bar">
            {!history&&project.mode!=='regular'&&<div className="project-round-controls" role="group" aria-label={project.archived?'查看轮次':'编辑轮次'}>
              <span>{project.archived?'查看轮次':'编辑轮次'}</span>
              {stages.map((stage,index)=><button key={stage.stage} type="button" className={`project-round-edit-button round-${index}`} aria-pressed={activeRound===index}
                onClick={()=>setActiveRound(index)}>{index+1} · {stage.stage}</button>)}
            </div>}
            <ProjectTreeFilters project={project} filters={treeFilters} onChange={setTreeFilters}/>
            {!history&&project.mode!=='regular'&&<button type="button" className="icon-btn project-questionnaire-toggle" aria-label={questionnaireOpen?'收起问卷':'展开问卷'} title={questionnaireOpen?'收起问卷':'展开问卷'} onClick={()=>setQuestionnaireOpen(old=>!old)}>{questionnaireOpen?<PanelRightClose size={19}/>:<PanelRightOpen size={19}/>}</button>}
          </div>
          <div className={`project-workspace${!history&&questionnaireOpen&&project.mode!=='regular'?' has-questionnaire':''}`}>
            <div className="project-tree-pane">{history&&<h3>历史回顾</h3>}
              <ProjectActivityTree key={project.id+(history?':history':'')+(project.archived?':archived':'')} project={project} progress={progress} activeRound={activeRound} history={history} filters={treeFilters} onFiltersChange={setTreeFilters} onChange={history||project.archived?undefined:saveProject} onToggleDone={history||project.archived?undefined:(id,done)=>savePlanning(setProjectTaskDone(planning,project.id,id,done,calendarDate()))}/></div>
            {!history&&questionnaireOpen&&project.mode!=='regular'&&<ProjectQuestionnaire project={project} activeRound={activeRound} onChange={saveProject}/>}
          </div>
        </>:<div className="empty">创建项目，规划长期活动。</div>}
        {activityPlan.error&&<p className="form-error" role="alert">{activityPlan.error}</p>}
      </section>
    </div>
    <dialog ref={deleteDialog} className="modal project-delete-dialog" aria-label="确认删除项目">
      <div className="modal-header"><h2>确认删除项目？</h2><button type="button" className="close" aria-label="关闭删除确认" onClick={()=>deleteDialog.current.close()}><X size={17}/></button></div>
      <p>将永久删除「{project?.title}」的活动树和问卷。已安排的待办、已完成的历史记录和番茄记录会保留。</p>
      {activityPlan.error&&<p className="form-error" role="alert">{activityPlan.error}</p>}
      <div className="actions"><button type="button" className="secondary" onClick={()=>deleteDialog.current.close()}>取消</button><button type="button" className="secondary project-delete-confirm" onClick={deleteProject}>确认删除</button></div>
    </dialog>
  </div>
}
