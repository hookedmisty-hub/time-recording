import {outlineRows,resetActivityProgress} from './activityOutline.js'
import {completedActivityEstimate} from './activityPomodoros.js'
import {incrementalTaskIds} from './activityMerge.js'

export const incrementalRounds=[
  {title:'第一轮 · 搭骨架',stage:'搭骨架',description:'让整个任务先跑通，允许粗糙、不成熟。',
    outcome:'这件事最粗糙但完整的版本是什么样的？',actions:'如果时间很少，哪几个动作能让整体先跑通？',defer:'哪些细节可以先放到下一轮？',
    example:'列出完整提纲\n每节写一句核心观点\n快速串起全文'},
  {title:'第二轮 · 补内容',stage:'补内容',description:'补充关键内容，解决主要问题。',
    outcome:'这一轮结束时，哪些关键内容应该已经补齐？',actions:'要解决哪些主要问题？分别需要做什么？',defer:'哪些优化可以留到下一轮？',
    example:'补齐主要论证\n整理必要的数据\n补上缺失的参考资料'},
  {title:'第三轮 · 做优化',stage:'做优化',description:'改善质量、逻辑和表达。',
    outcome:'这一轮最希望改善整体的哪个方面？',actions:'哪些调整最能提升整体质量？',defer:'哪些精修细节暂时可以保留？',
    example:'通读并调整结构\n检查论证逻辑\n改善关键段落的表达'},
  {title:'第四轮 · 磨细节',stage:'磨细节',description:'如果时间和精力允许，再进一步精修。',
    outcome:'这次精修完成后，成果应达到什么标准？',actions:'哪些有限的细节值得优先精修？',defer:'哪些细节即使不改也可以接受？',
    example:'统一术语\n优化图表\n检查引用和格式'},
]

export function createIncrementalActivity(title,mode='incremental') {
  return {id:crypto.randomUUID(),title,mode,goal:'',archived:false,rounds:incrementalRounds.map(()=>({
    answers:{outcome:'',actions:'',defer:''},tasks:[],
  }))}
}

// Round membership records when a task was added; parentId and position define the shared tree.
export function projectTreeTasks(project) {
  const tasks=project.rounds.flatMap((round,roundIndex)=>round.tasks.map(task=>({...task,roundIndex})))
  const groups=new Map()
  const result=[]
  for(const task of tasks){
    if(task.group&&!task.parentId){
      const groupId=`group:${project.id}:${task.group.id}`
      if(!groups.has(groupId)){
        const group={id:groupId,title:task.group.title,roundIndex:task.roundIndex,parentId:null,...(task.group.note?{note:task.group.note}:{})}
        groups.set(groupId,group)
        result.push(group)
      }
      const {group,...rest}=task
      result.push({...rest,parentId:groupId})
    }else result.push(task)
  }
  return result.map((task,index)=>({...task,parentId:task.parentId??null,position:task.position??index}))
}

export function projectTreeRows(project) {
  const tasks=projectTreeTasks(project)
  const byParent=new Map()
  for(const task of tasks){
    const siblings=byParent.get(task.parentId)??[]
    siblings.push(task)
    byParent.set(task.parentId,siblings)
  }
  const rows=[]
  const visit=(parentId,depth)=>{
    const siblings=(byParent.get(parentId)??[]).sort((a,b)=>a.position-b.position)
    for(const task of siblings){
      const children=byParent.get(task.id)??[]
      rows.push({...task,depth,hasChildren:children.length>0})
      visit(task.id,depth+1)
    }
  }
  visit(null,0)
  return rows
}

export function withProjectTree(project,tasks) {
  const rounds=project.rounds.map(round=>({...round,tasks:[]}))
  for(const {roundIndex,depth,hasChildren,...task} of tasks)rounds[roundIndex].tasks.push(task)
  return {...project,rounds}
}

export function moveProjectTreeTask(project,id,action) {
  const tasks=projectTreeTasks(project)
  const task=tasks.find(item=>item.id===id)
  if(!task)return project
  const siblings=tasks.filter(item=>item.parentId===task.parentId).sort((a,b)=>a.position-b.position)
  const index=siblings.findIndex(item=>item.id===id)
  const previous=siblings[index-1],next=siblings[index+1]
  if(action==='up'||action==='down'){
    const other=action==='up'?previous:next
    if(!other)return project
    const ordered=[...siblings]
    const otherIndex=ordered.indexOf(other)
    ordered[index]=other;ordered[otherIndex]=task
    ordered.forEach((item,i)=>{item.position=i})
  }else if(action==='indent'&&previous){
    task.parentId=previous.id
    task.position=Math.max(-1,...tasks.filter(item=>item.parentId===previous.id&&item.id!==id).map(item=>item.position))+1
  }else if(action==='outdent'&&task.parentId){
    const parent=tasks.find(item=>item.id===task.parentId)
    if(!parent)return project
    const destination=tasks.filter(item=>item.parentId===parent.parentId).sort((a,b)=>a.position-b.position)
    destination.splice(destination.indexOf(parent)+1,0,task)
    task.parentId=parent.parentId
    destination.forEach((item,i)=>{item.position=i})
  }else return project
  return withProjectTree(project,tasks)
}

export function reorderProjectTreeTask(project,id,targetId,after=false) {
  if(id===targetId)return project
  const tasks=projectTreeTasks(project)
  const task=tasks.find(item=>item.id===id)
  const target=tasks.find(item=>item.id===targetId)
  if(!task||!target||task.parentId!==target.parentId)return project
  const siblings=tasks.filter(item=>item.parentId===task.parentId&&item.id!==id).sort((a,b)=>a.position-b.position)
  const targetIndex=siblings.indexOf(target)
  siblings.splice(targetIndex+Number(after),0,task)
  siblings.forEach((item,index)=>{item.position=index})
  return withProjectTree(project,tasks)
}

export function incrementalProgress(planning,project) {
  const tasks=new Map(projectTreeTasks(project).map(task=>[task.id,{...task,active:[],history:[],pomodoros:0}]))
  const history=[]
  let pomodoros=0
  const matching=activity=>incrementalTaskIds(activity).map(id=>tasks.get(id)).filter(Boolean)
  for(const activity of planning?.backlog??[]){
    for(const task of matching(activity))task.active.push({activity,backlog:true,done:Boolean(activity.done)})
  }
  for(const [date,day] of Object.entries(planning?.days??{}).sort(([a],[b])=>a.localeCompare(b))){
    for(const row of outlineRows(day.activities??[])){
      if(row.activity.retainedMerge)continue
      for(const task of matching(row.activity))task.active.push({activity:row.activity,date,done:row.done})
    }
    for(const row of outlineRows(day.reviewActivities??day.activities??[])){
      const linked=matching(row.activity)
      if(!linked.length)continue
      const count=completedActivityEstimate(row.activity)+(row.activity.extra??0)
      const entry={date,activity:row.activity,done:row.done,pomodoros:count,
        stages:[...new Set(linked.map(task=>projectStages(project)[task.roundIndex]?.stage??incrementalRounds[task.roundIndex].stage))]}
      history.push(entry)
      pomodoros+=count
      for(const task of linked){
        task.history.push(entry)
        task.pomodoros+=count
      }
    }
  }
  for(const task of tasks.values()){
    const pending=task.active.filter(item=>!item.done)
    const recordedDone=task.active.length>0?pending.length===0:
      task.history.length>0&&task.history.filter(item=>item.date===task.history.at(-1).date).every(item=>item.done)
    task.done=task.manualDone??recordedDone
    task.status=task.done?'done':pending.some(item=>item.backlog)?'backlog':pending.length?'scheduled':'planned'
    task.date=pending.find(item=>item.date)?.date
  }
  const childrenByParent=new Map()
  for(const task of tasks.values()){
    const children=childrenByParent.get(task.parentId)??[]
    children.push(task)
    childrenByParent.set(task.parentId,children)
  }
  // Daily groups only cover the day's work. Project parents cover the entire project branch.
  for(const row of [...projectTreeRows(project)].reverse()){
    const task=tasks.get(row.id)
    const children=childrenByParent.get(row.id)??[]
    if(!children.length)continue
    task.completedChildren=children.filter(child=>child.done).length
    task.childCount=children.length
    task.done=task.manualDone??(task.completedChildren===children.length&&!task.active.some(item=>!item.done))
    const pending=task.active.filter(item=>!item.done)
    task.status=task.done?'done':pending.some(item=>item.backlog)?'backlog':pending.length?'scheduled':'planned'
  }
  return {tasks,history:history.reverse(),pomodoros,
    completedRounds:projectStages(project).filter((_,index)=>{
      const roundTasks=[...tasks.values()].filter(task=>task.roundIndex===index)
      // A heading introduced in an early round should not make that round incomplete when a later round adds work underneath it.
      const isRoundDone=task=>{
        if(task.done)return true
        if(task.manualDone===false||task.active.some(item=>!item.done))return false
        const children=(childrenByParent.get(task.id)??[]).filter(child=>child.roundIndex===index)
        return children.length>0&&children.every(isRoundDone)
      }
      return roundTasks.length&&roundTasks.every(isRoundDone)
    }).length}
}

export function projectStages(project) {
  return project.mode==='regular'?[{title:'活动清单',stage:'活动清单',example:'整理资料\n准备初稿'}]:incrementalRounds
}

export function projectActivityStageIndex(planning) {
  const index=new Map()
  for(const project of planning?.incrementalActivities??[]){
    const stages=projectStages(project)
    for(const task of projectTreeTasks(project)){
      const regular=project.mode==='regular'
      const stage=stages[regular?0:task.roundIndex]
      if(stage)index.set(task.id,{round:regular?null:task.roundIndex,label:stage.stage,title:stage.title})
    }
  }
  return index
}

export function projectActivityStageTags(activity,index) {
  const stages=new Map()
  for(const id of incrementalTaskIds(activity)){
    const stage=index.get(id)
    if(stage)stages.set(stage.round,stage)
  }
  return [...stages.values()].sort((a,b)=>(a.round??4)-(b.round??4))
}

export function restoreProjectActivityTitle(activity,tasks) {
  const links=incrementalTaskIds(activity)
  // A merged activity has its own title and may represent multiple source activities.
  if(links.length!==1||activity.mergeSources?.length||activity.parts?.length)return activity
  const task=tasks.get(links[0])
  return task?{...activity,title:task.title}:activity
}

export const canScheduleProjectTask=(task,date)=>!task.done&&
  ['planned','backlog'].includes(task.status)&&
  !task.active.some(item=>item.date&&(item.date===date||!item.done))

export function scheduleProjectTasks(activityPlan,project,taskIds) {
  if(project.archived)return false
  const {planning,activities,commit,date}=activityPlan
  const progress=incrementalProgress(planning,project)
  const requested=new Set(taskIds)
  const tasks=projectTreeRows(project).map(row=>progress.tasks.get(row.id))
    .filter(task=>requested.has(task.id)&&canScheduleProjectTask(task,date))
  if(!tasks.length)return false
  const selectedIds=new Set(tasks.map(task=>task.id))
  const scheduledLinks=new Set(activities.filter(activity=>activity.selected).flatMap(incrementalTaskIds))
  const matching=activities.filter(activity=>!activity.selected&&!activity.done&&incrementalTaskIds(activity).some(id=>selectedIds.has(id)))
  const existing=[]
  for(const activity of matching){
    const links=incrementalTaskIds(activity)
    if(links.some(id=>scheduledLinks.has(id)))continue
    existing.push(activity)
    for(const id of links)scheduledLinks.add(id)
  }
  const backlogLinks=new Set(matching.flatMap(incrementalTaskIds))
  const existingIds=new Set(existing.map(activity=>activity.id))
  const additions=tasks.filter(task=>!backlogLinks.has(task.id)&&!scheduledLinks.has(task.id)).map(task=>({
    id:crypto.randomUUID(),title:task.title,estimate:1,selected:true,incrementalTaskIds:[task.id],
    projectNoteTaskId:task.id,note:task.note??'',
  }))
  const records=[...existing.map(activity=>{
    const reset=resetActivityProgress(activity,true)
    const links=incrementalTaskIds(activity)
    const shared=links.some(id=>matching.some(other=>other.id!==activity.id&&incrementalTaskIds(other).includes(id)))
    if(shared)return reset
    const restored=restoreProjectActivityTitle(reset,progress.tasks)
    const task=links.length===1&&!activity.mergeSources?.length&&!activity.parts?.length?progress.tasks.get(links[0]):null
    if(!task||(!activity.projectNoteTaskId&&activity.note&&task.note!==undefined&&activity.note!==task.note))return restored
    return {...restored,projectNoteTaskId:task.id,note:task.note??activity.note??''}
  }),...additions]
  if(!records.length)return false
  const recordByTask=new Map()
  for(const activity of records){
    for(const id of incrementalTaskIds(activity))if(selectedIds.has(id))recordByTask.set(id,activity)
  }
  // Only nodes chosen together form a daily hierarchy. Keep the project tree's order.
  const ordered=[...new Set(tasks.map(task=>recordByTask.get(task.id)).filter(Boolean))]
  const orderById=new Map(ordered.map((activity,index)=>[activity.id,index]))
  const rootFor=(id,activity)=>{
    let root=null
    let parentId=progress.tasks.get(id)?.parentId
    while(parentId){
      const parent=recordByTask.get(parentId)
      if(parent&&orderById.get(parent.id)<orderById.get(activity.id))root=parent.id
      parentId=progress.tasks.get(parentId)?.parentId
    }
    return root
  }
  const scheduled=ordered.map(activity=>{
    const roots=new Set(incrementalTaskIds(activity).filter(id=>selectedIds.has(id)).map(id=>rootFor(id,activity)))
    const parentId=roots.size===1?[...roots][0]:null
    // Clear the old backlog grouping so an individually chosen node becomes a top-level activity.
    return {...activity,splitFrom:null,outlineGroup:null,outlineParentId:parentId}
  })
  return commit([...activities.filter(activity=>!existingIds.has(activity.id)),...scheduled])
}

export function deleteIncrementalProject(planning,projectId) {
  const projects=planning.incrementalActivities??[]
  const project=projects.find(item=>item.id===projectId)
  if(!project)return planning
  const ids=new Set(projectTreeTasks(project).map(task=>task.id))
  const detach=activity=>{
    const links=activity.incrementalTaskIds
    const sources=activity.mergeSources
    const remaining=links?.filter(id=>!ids.has(id))
    const nextSources=sources?.map(detach)
    const linksChanged=remaining?.length!==links?.length
    const sourcesChanged=nextSources?.some((source,index)=>source!==sources[index])
    if(!linksChanged&&!sourcesChanged)return activity
    const next={...activity}
    if(linksChanged){
      if(remaining.length)next.incrementalTaskIds=remaining
      else delete next.incrementalTaskIds
    }
    if(ids.has(next.projectNoteTaskId))delete next.projectNoteTaskId
    if(sourcesChanged)next.mergeSources=nextSources
    return next
  }
  return {...planning,incrementalActivities:projects.filter(item=>item.id!==projectId),
    backlog:planning.backlog.map(detach),
    days:Object.fromEntries(Object.entries(planning.days).map(([date,day])=>[date,{
      ...day,...(day.activities?{activities:day.activities.map(detach)}:{}),
      ...(day.reviewActivities?{reviewActivities:day.reviewActivities.map(detach)}:{}),
    }]))}
}

// Direct project completion keeps the linked current/future activity and its marks intact.
export function setProjectTaskDone(planning,projectId,taskId,done,today) {
  const projects=planning.incrementalActivities??[]
  const project=projects.find(item=>item.id===projectId)
  if(!project||project.archived)return planning
  const tasks=projectTreeTasks(project)
  if(!tasks.some(task=>task.id===taskId))return planning
  const updated=withProjectTree(project,tasks.map(task=>task.id===taskId?{...task,manualDone:done}:task))
  const isParent=tasks.some(task=>task.parentId===taskId)
  const updateActivity=activity=>{
    // A manual project-parent decision does not change the day's separate completion state.
    if(isParent)return activity
    const links=incrementalTaskIds(activity)
    // Merged records can belong to several project tasks; marking one must not complete the others.
    return links.length===1&&links[0]===taskId&&!activity.retainedMerge?{...activity,done}:activity
  }
  return {...planning,incrementalActivities:projects.map(item=>item.id===projectId?updated:item),
    backlog:planning.backlog.map(updateActivity),
    days:Object.fromEntries(Object.entries(planning.days).map(([date,day])=>[date,date>=today&&day.activities?{
      ...day,activities:day.activities.map(updateActivity),
    }:day]))}
}
