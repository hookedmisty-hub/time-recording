import {incrementalTaskIds,splitSource} from './activityMerge.js'
import {totalActivityEstimate} from './activityPomodoros.js'

export function outlineRows(activities,scheduled=true) {
  const selected = activities.filter(activity=>activity.selected===scheduled)
  const byId = new Map(selected.map(activity=>[activity.id,activity]))
  const groups = new Map()
  for (const activity of activities) {
    for (const source of [splitSource(activity),activity.outlineGroup]) {
      if (source) groups.set(`split:${source.id}`,{id:`split:${source.id}`,title:source.title,note:source.note,splitGroup:source})
    }
  }

  const siblingsByParent = new Map()
  const attach = (activity,parent) => {
    const key = parent?.id??null
    if (!siblingsByParent.has(key)) siblingsByParent.set(key,[])
    siblingsByParent.get(key).push(activity)
  }
  for (const activity of selected) {
    const source = splitSource(activity)
    const preferred = activity.outlineParentId===undefined&&source?`split:${source.id}`:activity.outlineParentId
    const parent = byId.get(preferred)??groups.get(preferred)??
      (preferred!=null&&activity.outlineGroup?groups.get(`split:${activity.outlineGroup.id}`):undefined)
    if (parent?.splitGroup&&!siblingsByParent.has(parent.id)) attach(parent,null)
    attach(activity,parent)
  }

  const rows = []
  const visit = (parent,depth) => {
    const siblings = siblingsByParent.get(parent?.id??null)??[]
    let allocated = 0
    let allDone = siblings.length>0
    siblings.forEach((activity,index)=>{
      const row = {
        activity,parent,depth,
        previous:siblings[index-1],
        next:siblings[index+1],
        hasChildren:siblingsByParent.has(activity.id),
      }
      rows.push(row)
      const children = row.hasChildren?visit(activity,depth+1):null
      row.allocated = children?.allocated??0
      row.done = activity.done??children?.allDone??false
      allocated += children?.allocated??totalActivityEstimate(activity)
      allDone = allDone&&row.done
    })
    return {allocated,allDone}
  }
  visit(null,0)
  return rows
}

export function flattenDailyOutline(activities) {
  const rows=outlineRows(activities)
  if(!rows.some(row=>row.depth>1))return activities
  const byId=new Map(rows.map(row=>[row.activity.id,row]))
  const ordered=rows.filter(row=>!row.activity.splitGroup).map(row=>{
    if(row.depth<=1)return row.activity
    let parent=row.parent
    while(byId.get(parent.id)?.parent)parent=byId.get(parent.id).parent
    return {...row.activity,outlineParentId:parent.id,outlineGroup:parent.splitGroup}
  })
  let index=0
  return activities.map(activity=>activity.selected?ordered[index++]??activity:activity)
}

export function plannedTodoRows(activities) {
  return outlineRows(activities).filter(({activity})=>!activity.splitGroup)
}

export function isProjectActivity(activity) {
  if(activity.mergeSources?.length)return activity.mergeSources.every(isProjectActivity)
  return incrementalTaskIds(activity).length>0
}

export function returnOutlineRow(activities,activityId) {
  const rows = outlineRows(activities)
  const start = rows.findIndex(row=>row.activity.id===activityId)
  if(start===-1)return activities

  const returnedIds = new Set([activityId])
  const depth = rows[start].depth
  for(let index=start+1;index<rows.length&&rows[index].depth>depth;index++){
    returnedIds.add(rows[index].activity.id)
  }
  const rowsById=new Map(rows.map(row=>[row.activity.id,row]))
  const backlogIds=new Set(activities.filter(activity=>returnedIds.has(activity.id)&&!activity.retainedMerge&&!isProjectActivity(activity)).map(activity=>activity.id))
  return activities.flatMap(activity=>{
    if(!returnedIds.has(activity.id)||activity.retainedMerge)return [activity]
    if(isProjectActivity(activity))return []
    return [returnedActivity(rowsById.get(activity.id),backlogIds)]
  })
}

export function returnedActivity({activity,parent},returnedIds,selected=false) {
  const group=parent?.splitGroup??(parent&&!returnedIds.has(parent.id)?
    {id:parent.id,title:parent.title,...(parent.note?{note:parent.note}:{})}:undefined)
  return resetActivityProgress({...activity,
    outlineParentId:parent?.id??null,outlineGroup:group,splitFrom:group??null,
  },selected)
}

export function resetActivityProgress(activity,selected=false) {
  const {marks:_marks,extra:_extra,done:_done,estimateRounds:_rounds,exploratory:_exploratory,...rest}=activity
  return {...rest,estimate:1,selected,
    ...(activity.mergeSources?{mergeSources:activity.mergeSources.map(source=>resetActivityProgress(source,source.selected))}:{})}
}

export function moveOutlineRow(activities,row,action) {
  const rows = outlineRows(activities)
  const byId = new Map(rows.map(item=>[item.activity.id,item]))
  const current = byId.get(row.activity.id)
  if (!current) return activities
  const {activity,parent,previous,next} = current
  const sibling = action==='up'?previous:action==='down'?next:null
  const toTop = action==='top'&&Boolean(previous)
  const indent = action==='indent'&&current.depth===0&&!current.hasChildren&&!activity.splitGroup&&previous&&!previous.retainedMerge
  const outdent = action==='outdent'&&!activity.splitGroup&&parent
  if (!sibling&&!indent&&!outdent&&!toTop) return activities

  const byParent = new Map()
  for (const item of rows) {
    const key = item.parent?.id??null
    if (!byParent.has(key)) byParent.set(key,[])
    byParent.get(key).push(item.activity)
  }
  const currentSiblings = byParent.get(parent?.id??null)
  const index = currentSiblings.indexOf(activity)
  if (toTop) {
    currentSiblings.splice(index,1)
    currentSiblings.unshift(activity)
  } else if (sibling) {
    const other = currentSiblings.indexOf(sibling)
    currentSiblings[index] = sibling
    currentSiblings[other] = activity
  } else {
    const destination = indent?previous:byId.get(parent.id).parent
    const key = destination?.id??null
    if (!byParent.has(key)) byParent.set(key,[])
    const destinationSiblings = byParent.get(key)
    currentSiblings.splice(index,1)
    const insertAt = indent?destinationSiblings.length:destinationSiblings.indexOf(parent)+1
    destinationSiblings.splice(insertAt,0,{
      ...activity,
      outlineParentId:key,
      outlineGroup:destination?.splitGroup,
    })
  }

  const ordered = []
  const visit = key => {
    for (const item of byParent.get(key)??[]) {
      if (!item.splitGroup) ordered.push(item)
      visit(item.id)
    }
  }
  visit(null)
  let indexInOrder = 0
  return activities.map(item=>item.selected?ordered[indexInOrder++]??item:item)
}

export function outlineBudgetKey(activity) {
  return activity.splitGroup?.id??`activity:${activity.id}`
}

export function plannedOutlineBudgets(rows,groupBudgets={}) {
  const childrenTotals=new Map(),budgets=new Map()
  for(const row of [...rows].reverse()){
    const {activity,parent,hasChildren}=row
    const children=childrenTotals.get(activity.id)??0
    const explicit=hasChildren?groupBudgets[outlineBudgetKey(activity)]:undefined
    const total=hasChildren?explicit??children:totalActivityEstimate(activity)
    budgets.set(activity.id,{total,children,explicit})
    const parentId=parent?.id??null
    childrenTotals.set(parentId,(childrenTotals.get(parentId)??0)+total)
  }
  return {budgets,total:childrenTotals.get(null)??0}
}

export function resolvedGroupBudgets(rows,groupBudgets={}) {
  const {budgets}=plannedOutlineBudgets(rows,groupBudgets)
  return Object.fromEntries(rows.filter(row=>row.hasChildren).map(row=>[
    outlineBudgetKey(row.activity),budgets.get(row.activity.id).total,
  ]))
}

export function totalPlannedPomodoros(activities,groupBudgets={}) {
  return plannedOutlineBudgets(outlineRows(activities),groupBudgets).total
}
