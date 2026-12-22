import {flattenDailyOutline,isProjectActivity,outlineRows,outlineBudgetKey,resolvedGroupBudgets,returnedActivity} from './activityOutline.js'
import {incrementalTaskIds} from './activityMerge.js'
import {projectTreeTasks,restoreProjectActivityTitle,withProjectTree} from './incrementalActivities.js'

const ACTIVITY_PREFIX = 'time-recording-activity-plan-v1:'
const BUDGET_PREFIX = 'time-recording-pomodoro-budget-v1:'
const GROUP_BUDGET_PREFIX = 'time-recording-activity-group-budgets-v1:'
export const emptyPlanning = {backlog:[],days:{}}
export const emptyBudget = {hours:[],pace:15,reservePlanning:false}

const object = value => value!==null&&typeof value==='object'&&!Array.isArray(value)
const title = value => typeof value==='string'&&value.trim().length>0&&value.length<=160
const id = value => typeof value==='string'&&value.length>0&&!['__proto__','constructor','prototype'].includes(value)
const natural = value => Number.isSafeInteger(value)&&value>=0
const dateKey = value => /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
const group = value => object(value)&&id(value.id)&&title(value.title)&&
  (value.note===undefined||typeof value.note==='string'&&value.note.length<=2000)
const optionalGroup = value => value==null||group(value)
const roundValid = round => object(round)&&['estimate','explore'].includes(round.kind)&&
  Number.isInteger(round.estimate)&&round.estimate>=1&&round.estimate<=7&&
  Array.isArray(round.marks)&&round.marks.every(slot=>natural(slot)&&slot<round.estimate)&&
  new Set(round.marks).size===round.marks.length

function checkActivities(items, selected, seen) {
  if (!Array.isArray(items)) throw new Error('活动规划格式无效。')
  for (const item of items) {
    if (!object(item)||!id(item.id)||seen.has(item.id)||!title(item.title)||
        typeof item.selected!=='boolean'||(selected!==undefined&&item.selected!==selected)||
        !Number.isInteger(item.estimate)||item.estimate<1||item.estimate>7||
        (item.marks!==undefined&&(!Array.isArray(item.marks)||
          item.marks.some(slot=>!natural(slot)||slot>=item.estimate)||new Set(item.marks).size!==item.marks.length))||
        (item.extra!==undefined&&!natural(item.extra))||
        (item.incrementalTaskIds!==undefined&&(!Array.isArray(item.incrementalTaskIds)||
          !item.incrementalTaskIds.every(id)||new Set(item.incrementalTaskIds).size!==item.incrementalTaskIds.length))||
        (item.projectNoteTaskId!==undefined&&(!id(item.projectNoteTaskId)||!item.incrementalTaskIds?.includes(item.projectNoteTaskId)))||
        (item.exploratory!==undefined&&typeof item.exploratory!=='boolean')||
        (item.estimateRounds!==undefined&&(!Array.isArray(item.estimateRounds)||
          !item.estimateRounds.every(roundValid)||
          item.estimateRounds.filter(round=>round.kind==='estimate').length+(item.exploratory?0:1)>3))||
        (item.done!==undefined&&typeof item.done!=='boolean')||
        (item.note!==undefined&&(typeof item.note!=='string'||item.note.length>2000))||
        (item.parts!==undefined&&(!Array.isArray(item.parts)||!item.parts.every(title)))||
        !optionalGroup(item.splitFrom)||!optionalGroup(item.outlineGroup)||
        (item.outlineParentId!=null&&!id(item.outlineParentId))||
        (item.retainedMerge!==undefined&&typeof item.retainedMerge!=='boolean')) {
      throw new Error('活动规划中的活动无效。')
    }
    if (item.mergeSources!==undefined) checkActivities(item.mergeSources,undefined,new Set())
    seen.add(item.id)
  }
}

function budgetValid(budget) {
  return object(budget)&&Array.isArray(budget.hours)&&budget.hours.every(hour=>natural(hour)&&hour<24)&&
    (budget.halfHours===undefined||Array.isArray(budget.halfHours)&&
      budget.halfHours.every(hour=>natural(hour)&&hour<24&&!budget.hours.includes(hour))&&
      new Set(budget.halfHours).size===budget.halfHours.length)&&
    new Set(budget.hours).size===budget.hours.length&&Number.isInteger(budget.pace)&&budget.pace>=10&&budget.pace<=20&&
    typeof budget.reservePlanning==='boolean'
}

function groupBudgetsValid(budgets) {
  return object(budgets)&&Object.entries(budgets).every(([key,value])=>id(key)&&natural(value))
}

export function validateActivityPlanning(planning) {
  if (!object(planning)||!object(planning.days)) throw new Error('活动规划格式无效。')
  const seen = new Set()
  checkActivities(planning.backlog,false,seen)
  if(planning.incrementalActivities!==undefined){
    if(!Array.isArray(planning.incrementalActivities))throw new Error('多轮活动格式无效。')
    const projectIds=new Set(),taskIds=new Set()
    for(const project of planning.incrementalActivities){
      if(!object(project)||!id(project.id)||projectIds.has(project.id)||!title(project.title)||
        (project.mode!==undefined&&!['regular','incremental'].includes(project.mode))||
        (project.archived!==undefined&&typeof project.archived!=='boolean')||
        (project.createdDate!==undefined&&!dateKey(project.createdDate))||
        (project.dueDate!==undefined&&!dateKey(project.dueDate))||
        (project.goal!==undefined&&(typeof project.goal!=='string'||project.goal.length>2000))||
        !Array.isArray(project.rounds)||project.rounds.length!==4)throw new Error('多轮活动无效。')
      projectIds.add(project.id)
      const projectTasks=new Map()
      for(const round of project.rounds){
        if(!object(round)||!object(round.answers)||
          !['outcome','actions','defer'].every(key=>typeof round.answers[key]==='string'&&round.answers[key].length<=2000)||
          !Array.isArray(round.tasks))throw new Error('多轮活动的规划无效。')
        for(const task of round.tasks){
          if(!object(task)||!id(task.id)||taskIds.has(task.id)||!title(task.title)||!optionalGroup(task.group)||
            (task.parentId!=null&&!id(task.parentId))||(task.position!==undefined&&!natural(task.position))||
            (task.manualDone!==undefined&&typeof task.manualDone!=='boolean')||
            (task.note!==undefined&&(typeof task.note!=='string'||task.note.length>2000)))
            throw new Error('多轮活动的任务无效。')
          taskIds.add(task.id)
          projectTasks.set(task.id,task)
        }
      }
      for(const task of projectTasks.values()){
        const ancestors=new Set([task.id])
        let parentId=task.parentId
        while(parentId!=null){
          if(!projectTasks.has(parentId)||ancestors.has(parentId))throw new Error('项目活动层级无效。')
          ancestors.add(parentId)
          parentId=projectTasks.get(parentId).parentId
        }
      }
    }
  }
  for (const [date,day] of Object.entries(planning.days)) {
    if (!dateKey(date)||!object(day)) throw new Error('活动规划的日期无效。')
    if (day.activities!==undefined) checkActivities(day.activities,true,seen)
    if (day.reviewActivities!==undefined) checkActivities(day.reviewActivities,true,new Set())
    if (day.budget!==undefined&&!budgetValid(day.budget)) throw new Error('番茄容量设置无效。')
    if (day.groupBudgets!==undefined&&!groupBudgetsValid(day.groupBudgets)) throw new Error('分组番茄预算无效。')
    if (day.reviewGroupBudgets!==undefined&&!groupBudgetsValid(day.reviewGroupBudgets)) throw new Error('回顾分组番茄预算无效。')
  }
  return structuredClone(planning)
}

function projectNoteTasks(planning) {
  return new Map((planning?.incrementalActivities??[]).filter(project=>!project.archived)
    .flatMap(project=>projectTreeTasks(project).map(task=>[task.id,task])))
}

function noteLinkCounts(activities) {
  const counts=new Map()
  for(const activity of activities)for(const id of incrementalTaskIds(activity))counts.set(id,(counts.get(id)??0)+1)
  return counts
}

function linkedNoteTask(activity,tasks,counts) {
  const links=incrementalTaskIds(activity)
  if(links.length!==1||activity.mergeSources?.length||activity.parts?.length||activity.retainedMerge)return null
  const task=tasks.get(links[0])
  if(!task)return null
  if(activity.projectNoteTaskId===task.id)return task
  // Older scheduled activities can opt into shared details when their note is still empty or matches the project.
  if(activity.projectNoteTaskId||activity.splitFrom||counts.get(task.id)!==1)return null
  return !activity.note||task.note===undefined||activity.note===task.note?task:null
}

function withProjectNote(activity,task) {
  if(!task||task.note===undefined)return activity
  if(activity.note===task.note&&activity.projectNoteTaskId===task.id)return activity
  return {...activity,projectNoteTaskId:task.id,note:task.note}
}

export function activitiesForDate(planning,date,today=date) {
  const activities=flattenDailyOutline([...(planning?.backlog??[]),...(planning?.days[date]?.activities??[])])
  if(date<today)return activities
  const tasks=projectNoteTasks(planning),counts=noteLinkCounts(activities)
  return activities.map(activity=>withProjectNote(activity,linkedNoteTask(activity,tasks,counts)))
}

// Keep a project's detail and its scheduled copies consistent in the same planning save.
// Historical review snapshots remain as they were on that date.
export function synchronizeProjectActivityNotes(previous,next,today) {
  const oldTasks=projectNoteTasks(previous)
  const nextTasks=projectNoteTasks(next)
  if(!nextTasks.size)return next
  const edits=new Map()
  for(const [date,day] of Object.entries(next.days)){
    const oldActivities=previous?.days[date]?.activities??[]
    if(!day.activities||day.activities===oldActivities)continue
    const oldById=new Map(oldActivities.map(activity=>[activity.id,activity]))
    const oldCounts=noteLinkCounts(oldActivities)
    for(const activity of day.activities){
      const old=oldById.get(activity.id)
      if(!old||old.note===activity.note)continue
      const task=linkedNoteTask(old,oldTasks,oldCounts)
      if(!task||!nextTasks.has(task.id))continue
      const oldNote=date>=today?task.note??old.note??'':old.note??''
      if((activity.note??'')!==oldNote)edits.set(task.id,activity.note??'')
    }
  }
  const incrementalActivities=edits.size?next.incrementalActivities.map(project=>{
    const tasks=projectTreeTasks(project)
    if(project.archived||!tasks.some(task=>edits.has(task.id)))return project
    return withProjectTree(project,tasks.map(task=>edits.has(task.id)?{...task,note:edits.get(task.id)}:task))
  }):next.incrementalActivities
  const tasks=projectNoteTasks({...next,incrementalActivities})
  const updateActivities=activities=>{
    const counts=noteLinkCounts(activities)
    return activities.map(activity=>{
      const linked=linkedNoteTask(activity,tasks,counts)
      if(linked)return withProjectNote(activity,linked)
      const former=linkedNoteTask(activity,oldTasks,counts)
      // A legacy daily-only note is not overwritten when the project first adds its own note.
      if(!former||(!activity.projectNoteTaskId&&activity.note&&former.note===undefined))return activity
      return withProjectNote(activity,tasks.get(former.id))
    })
  }
  return {...next,incrementalActivities,backlog:updateActivities(next.backlog),
    days:Object.fromEntries(Object.entries(next.days).map(([date,day])=>[date,date>=today&&day.activities?{
      ...day,activities:updateActivities(day.activities),
    }:day]))}
}

export function patchPlanningDay(planning, date, patch) {
  const days = planning?.days??{}
  return {...(planning??emptyPlanning),days:{...days,[date]:{...days[date],...patch}}}
}

export function updatePlannedActivities(planning, date, activities) {
  const scheduled=flattenDailyOutline(activities).filter(item=>item.selected)
  const beforeRows=outlineRows(planning?.days[date]?.activities??[])
  const previousBudgets=resolvedGroupBudgets(beforeRows,planning?.days[date]?.groupBudgets)
  const scheduledRows=outlineRows(scheduled)
  // Keep existing budgets fixed. A new group starts with the parent's estimate, or one for a virtual group.
  const groupBudgets=Object.fromEntries(scheduledRows.filter(row=>row.hasChildren).map(({activity})=>{
    const key=outlineBudgetKey(activity)
    return [key,previousBudgets[key]??activity.estimate??1]
  }))
  const next = patchPlanningDay(planning,date,{activities:scheduled,
    ...(Object.keys(groupBudgets).length||planning?.days[date]?.groupBudgets?{groupBudgets}:{}),
  })
  const before=new Map(beforeRows.map(row=>[row.activity.id,row.done]))
  const changed=new Set(scheduledRows.filter(row=>!row.activity.splitGroup&&before.has(row.activity.id)&&before.get(row.activity.id)!==row.done)
    .flatMap(row=>incrementalTaskIds(row.activity)))
  const projects=next.incrementalActivities
  // Daily completion can update linked leaves, but project parents have an independent status.
  const incrementalActivities=changed.size&&projects?projects.map(project=>{
    const parents=new Set(projectTreeTasks(project).map(task=>task.parentId))
    return {...project,rounds:project.rounds.map(round=>({...round,
      tasks:round.tasks.map(task=>{
        if(!changed.has(task.id)||task.manualDone===undefined||parents.has(task.id))return task
        const {manualDone,...rest}=task
        return rest
      }),
    }))}
  }):projects
  return {...next,backlog:activities.filter(item=>!item.selected),...(projects?{incrementalActivities}:{})}
}

export function updateActivityGroup(planning,groupId,patch) {
  const updateGroup = group=>group?.id===groupId?{...group,...patch}:group
  const update = activity=>{
    const splitFrom=updateGroup(activity.splitFrom)
    const outlineGroup=updateGroup(activity.outlineGroup)
    const mergeSources=activity.mergeSources?.map(update)
    return {...activity,
      ...(splitFrom!==undefined?{splitFrom}:{}),
      ...(outlineGroup!==undefined?{outlineGroup}:{}),
      ...(mergeSources?{mergeSources}:{}),
    }
  }
  return {...planning,backlog:planning.backlog.map(update),
    days:Object.fromEntries(Object.entries(planning.days).map(([date,day])=>[date,{
      ...day,...(day.activities?{activities:day.activities.map(update)}:{}),
    }])),
  }
}

export function returnUnfinishedActivities(planning,today) {
  if(!planning)return planning
  const days={...planning.days}
  const todayActivities=days[today]?.activities??[]
  const projectTasks=new Map((planning.incrementalActivities??[]).flatMap(project=>projectTreeTasks(project).map(task=>[task.id,task])))
  const scheduledLinks=new Set(Object.entries(days).filter(([date])=>date>=today)
    .flatMap(([,day])=>(day.activities??[]).flatMap(incrementalTaskIds)))
  const carried=[]
  let changed=false
  // Prefer an existing later arrangement if a project activity was already scheduled again.
  for(const date of Object.keys(days).sort().reverse()){
    const day=days[date]
    if(date>=today||day.reviewActivities||!day.activities?.length)continue
    const rows=outlineRows(day.activities)
    const byId=new Map(rows.map(row=>[row.activity.id,row]))
    const unfinished=new Set()
    for(const row of rows){
      if(row.done||row.activity.retainedMerge||row.activity.splitGroup)continue
      unfinished.add(row.activity.id)
      let parent=row.parent
      while(parent&&!parent.splitGroup){
        unfinished.add(parent.id)
        parent=byId.get(parent.id)?.parent
      }
    }
    if(!unfinished.size)continue
    days[date]={...day,reviewActivities:day.activities,reviewGroupBudgets:day.groupBudgets??{},
      activities:day.activities.filter(activity=>!unfinished.has(activity.id))}
    const candidates=rows.filter(row=>unfinished.has(row.activity.id)&&
      (!isProjectActivity(row.activity)||!incrementalTaskIds(row.activity).every(id=>scheduledLinks.has(id))))
    const carriedIds=new Set(candidates.map(row=>row.activity.id))
    const counts=noteLinkCounts(day.activities)
    const block=candidates.map(row=>{
      const reset=returnedActivity(row,carriedIds,true)
      const links=incrementalTaskIds(reset)
      // A day's custom title remains in the review; restore the original project title for a direct project activity.
      return links.length===1&&(reset.projectNoteTaskId===links[0]||counts.get(links[0])===1)?
        restoreProjectActivityTitle(reset,projectTasks):reset
    })
    for(const activity of block)for(const id of incrementalTaskIds(activity))scheduledLinks.add(id)
    carried.unshift(...block)
    changed=true
  }
  if(!changed)return planning
  const next={...planning,days}
  if(!carried.length)return next
  return updatePlannedActivities(next,today,[...planning.backlog,...carried,...todayActivities])
}

export function readLegacyActivityPlanning(storage) {
  const planning = {backlog:[],days:{}}
  const seen = new Set()
  for (const key of Array.from({length:storage.length},(_,index)=>storage.key(index)).filter(Boolean).sort()) {
    const prefix = [ACTIVITY_PREFIX,BUDGET_PREFIX,GROUP_BUDGET_PREFIX].find(value=>key.startsWith(value))
    if (!prefix) continue
    const date = key.slice(prefix.length)
    if (!dateKey(date)) continue
    let value
    try {value=JSON.parse(storage.getItem(key))}
    catch {continue}
    if (prefix===ACTIVITY_PREFIX&&Array.isArray(value)) {
      for (const activity of value) {
        try {checkActivities([activity],undefined,seen)}
        catch {continue}
        if (activity.selected) {
          const day=planning.days[date]??={}
          const scheduled=day.activities??=[]
          scheduled.push(activity)
        } else planning.backlog.push(activity)
      }
    } else if (prefix===BUDGET_PREFIX&&budgetValid(value)) {
      const day=planning.days[date]??={}
      day.budget=value
    } else if (prefix===GROUP_BUDGET_PREFIX&&groupBudgetsValid(value)) {
      const day=planning.days[date]??={}
      day.groupBudgets=value
    }
  }
  return planning.backlog.length||Object.keys(planning.days).length?planning:undefined
}
