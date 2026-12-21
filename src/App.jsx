import HistoryCalendar from './HistoryCalendar.jsx'
import {validateLogTasks} from './plans.js'
import DailyActivityPlanning,{useDailyActivities} from './ActivityPlanner.jsx'
import IncrementalActivities from './IncrementalActivities.jsx'
import {activitiesForDate,returnUnfinishedActivities} from './activityPlanning.js'
import {outlineRows} from './activityOutline.js'
import Checkins from './Checkins.jsx'
import RoutineTrend from './RoutineTrend.jsx'
import CategoryTrend from './CategoryTrend.jsx'
import CategoryDurationTrend, {CategoryDurationPicker} from './CategoryDurationTrend.jsx'
import EditableSubtitle from './EditableSubtitle.jsx'
import {PREFERENCES_KEY,loadPreferences,validatePreferences,DEFAULT_SUBTITLE} from './preferences.js'
import TemporalInput, {withStartTime} from './TemporalInput.jsx'
import { useEffect, useEffectEvent, useId, useMemo, useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { BedDouble, BookOpen, BrushCleaning, Dumbbell, Gamepad2, Utensils, Plus, Clock3, BriefcaseBusiness, ChartNoAxesCombined, Trash2, Pencil, Download, Settings, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Columns3 } from 'lucide-react'
import './App.css'
import CategoryManager from './CategoryManager.jsx'
import ProjectManager from './ProjectManager.jsx'
import CloudAccount from './CloudAccount.jsx'
import {authLinkExpired} from './cloudClient.js'
import {useCloudSync} from './useCloudSync.js'
import ProjectStats from './ProjectStats.jsx'
import DailyGoal from './DailyGoal.jsx'
import DayReview from './YesterdayReview.jsx'
import StatisticsViews from './StatisticsViews.jsx'
import RecordCalendar from './RecordCalendar.jsx'
import PomodoroTimer, {PomodoroMetric,usePomodoroHistory} from './PomodoroTimer.jsx'
import {scheduledFocusPageSaved} from './scheduledPomodoro.js'
import {mergePomodoroHistory,pomodoroHistoryStorageEntries,summarizePomodoroRatings} from './pomodoro.js'
import {POMODORO_HISTORY_EVENT} from './pomodoroStore.js'
import useMindfulnessAudio from './useMindfulnessAudio.js'
import TodoList from './TodoList.jsx'
import {TODO_KEY,loadTodos} from './todos.js'
import Rewards from './Rewards.jsx'
import {GOAL_KEY,REWARD_KEY,defaultRewards,loadJSON,calculateRewards,settlePending} from './rewards.js'
import {parseBundle} from './backupBundle.js'
import {DELIVERABLE_KEY,loadDeliverables,mergeDeliverables} from './deliverables.js'
import {researchAllocation} from './research.js'
import {PROJECT_KEY,loadProjects,includeProjects,normalizeProjectRecords,UNASSIGNED_PROJECT} from './projects.js'
import {CATEGORY_KEY,loadCategories,includeCategories,keepUncategorizedLast,splitHourly,workCategory} from './categories.js'
import { planImport } from './backup.js'
import {RECORD_KEY as KEY,DAY_MINUTES as DAY,absoluteInterval} from './recordIntervals.js'
import {addPomodoroRecords,groupPomodoroSegments,mergedPomodoroGapRecords,POMODORO_FOCUS_TITLE_PREFIX} from './pomodoroRecords.js'
import {addTimedRecords,MINDFULNESS_RECORD_PREFIX,POMODORO_RECORD_PREFIX} from './timedRecords.js'

const SHOW_USAGE_GUIDE=false
const MINDFULNESS_CATEGORY={id:'mindfulness-practice',name:'正念练习',color:'#818cf8',kind:'other'}
const RECORD_PRESETS=[
  {title:'核心工作',kind:'core',Icon:BriefcaseBusiness},
  {title:'睡觉',categoryId:'休息睡眠',Icon:BedDouble},
  {title:'吃饭',categoryId:'生活事务',Icon:Utensils},
  {title:'打游戏',categoryId:'娱乐社交',Icon:Gamepad2,showShortcut:false},
  {title:'运动',categoryId:'健康运动',Icon:Dumbbell},
  {title:'阅读',categoryId:'学习成长',Icon:BookOpen},
  {title:'做家务',categoryId:'生活事务',Icon:BrushCleaning,showShortcut:false},
]

function RecordPresetButtons({presets,onSelect,shortcut=false}){
 if(!presets.length)return null
 return <div className={shortcut?'record-presets header-record-presets':'record-presets'} role="group"
  aria-label={shortcut?'快捷预设记录':'预设记录'}>
  {presets.map(({title,prefill,Icon})=><button key={title} type="button" className="secondary"
   aria-label={title} title={title} aria-haspopup={shortcut?'dialog':undefined} onClick={()=>onSelect(prefill)}>
   <Icon size={18} aria-hidden="true"/>
  </button>)}
 </div>
}

const QUICK_GAP_PERIODS = [
  {label:'早晨',start:6*60,end:9*60},
  {label:'上午',start:9*60,end:12*60},
  {label:'午间',start:12*60,end:14*60},
  {label:'下午',start:14*60,end:18*60},
  {label:'晚间',start:18*60,end:DAY},
]
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
const shiftDate = (day, amount) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate()+amount); return localDate(d) }
const timeLabel = m => `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`
const pretty = n => `${Math.floor(n/60)}小时${n%60 ? `${n%60}分` : ''}`

function OverviewDistribution({data}){
 const panelId=useId()
 const [expanded,setExpanded]=useState(false)
 return <aside className="overview-distribution" aria-label="时间分布">
  <h3>时间分布</h3>
  <button type="button" className="overview-distribution-toggle" aria-expanded={expanded} aria-controls={panelId}
   onClick={()=>setExpanded(value=>!value)}><ChevronDown size={14} aria-hidden="true"/>时间分布</button>
  <div id={panelId} className="overview-distribution-content">
   <div className="overview-distribution-chart"><PieChart width={164} height={164}><Pie data={data} dataKey="value" nameKey="name" innerRadius={54} outerRadius={75} paddingAngle={3}>{data.map(x=><Cell key={x.name} fill={x.color}/>)}</Pie><Tooltip contentStyle={{backgroundColor:"rgba(20, 28, 45, .91)",border:"1px solid rgba(150, 165, 195, .32)",borderRadius:10,boxShadow:"0 6px 18px #0004",backdropFilter:"blur(6px)",color:"#e8ecf5"}} labelStyle={{color:"#e8ecf5"}} formatter={v=>pretty(v)}/></PieChart></div>
   <div className="legend">
    {data.map(({name,color,value})=><div key={name}><span className="dot" style={{background:color}}/><span>{name}</span><b>{pretty(value)}</b></div>)}
   </div>
  </div>
 </aside>
}

const initialForm = (date=localDate()) => ({title:'',date,start:'09:30',end:'10:30',category:'',project:UNASSIGNED_PROJECT,deliverableId:'',note:'',coreMinutes:''})

const duration = r => { const {start,end} = absoluteInterval(r); return Math.max(0,end-start) }
const segmentsForDay = (records, day, categories) => {
  const dayStart = Date.parse(`${day}T00:00:00Z`) / 60000
  return records.flatMap(r => {
    if (!r?.date || !r?.start || !r?.end) return []
    const {start,end} = absoluteInterval(r)
    const a = Math.max(start,dayStart), b = Math.min(end,dayStart+DAY)
    const allocation=researchAllocation(r,categories.find(c=>c.name===r.category)?.kind,a-start,b-a)
    return b>a ? [{...r,segmentCore:allocation.core,segmentAuxiliary:allocation.research,segmentStart:a-dayStart,segmentEnd:b-dayStart,segmentMinutes:b-a,continuesFromYesterday:start<dayStart,continuesTomorrow:end>dayStart+DAY}] : []
  }).sort((a,b)=>a.segmentStart-b.segmentStart)
}
const calculateGaps = segments => {
  const gaps=[]; let cursor=0
  for(const s of segments){if(s.segmentStart>cursor)gaps.push({start:cursor,end:s.segmentStart});cursor=Math.max(cursor,s.segmentEnd)}
  if(cursor<DAY)gaps.push({start:cursor,end:DAY})
  return gaps
}
function App(){
  const [records,setRecords] = useState(()=>{try{const value=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(value)?normalizeProjectRecords(value):[]}catch{return []}})
  const [categories,setCategories]=useState(()=>loadCategories(records))
  const [showCategories,setShowCategories]=useState(false)
  const [projects,setProjects]=useState(()=>loadProjects(records))
  const [deliverables,setDeliverables]=useState(()=>loadDeliverables(projects))
  const deliverableById=useMemo(()=>new Map(deliverables.map(item=>[item.id,item])),[deliverables])
  const [showProjects,setShowProjects]=useState(false)
  const writeStorage=entries=>{
    const previous=entries.map(([key])=>localStorage.getItem(key))
    try{for(const [key,value] of entries){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))}}
    catch(err){
      entries.forEach(([key],i)=>{if(previous[i]===null)localStorage.removeItem(key);else localStorage.setItem(key,previous[i])})
      throw err
    }
  }
  const saveProjects=(next,nextRecords)=>{
    writeStorage([[PROJECT_KEY,next],[KEY,nextRecords]])
    setProjects(next);setRecords(nextRecords)
    setForm(old=>({...old,project:next.some(p=>p.name===old.project)?old.project:next[0].name}))
  }
  useEffect(()=>localStorage.setItem(PROJECT_KEY,JSON.stringify(projects)),[projects])
  const categoryInfo=name=>categories.find(c=>c.name===name)
  const isResearch=name=>['core','research'].includes(categoryInfo(name)?.kind)
  const categoryColor=name=>categoryInfo(name)?.color||'#64748b'
  const saveCategories=(next,nextRecords)=>{
    const previousCategories=localStorage.getItem(CATEGORY_KEY),previousRecords=localStorage.getItem(KEY)
    try{localStorage.setItem(CATEGORY_KEY,JSON.stringify(next));localStorage.setItem(KEY,JSON.stringify(nextRecords))}
    catch(err){if(previousCategories===null)localStorage.removeItem(CATEGORY_KEY);else localStorage.setItem(CATEGORY_KEY,previousCategories);if(previousRecords!==null)localStorage.setItem(KEY,previousRecords);throw err}
    setCategories(next);setRecords(nextRecords)
  }
  const [preferences,setPreferences]=useState(loadPreferences)
  const {mergedPomodoroDates}=preferences
  const statisticsRecords=useMemo(()=>{
    const gaps=(mergedPomodoroDates??[]).flatMap(day=>
      mergedPomodoroGapRecords(groupPomodoroSegments(segmentsForDay(records,day,categories)),day,categories))
    return gaps.length?[...records,...gaps]:records
  },[records,categories,mergedPomodoroDates])
  const pomodoroHistory=usePomodoroHistory()
  const savePreferences=subtitle=>{const next=validatePreferences({...preferences,subtitle:subtitle.trim()||DEFAULT_SUBTITLE});localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setPreferences(next)}
  const saveCalendarEvents=calendarEvents=>{const next=validatePreferences({...preferences,calendarEvents});localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setPreferences(next)}
  const saveActivityPlanning=activityPlanning=>{
    const next=validatePreferences({...preferences,activityPlanning})
    localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next))
    setPreferences(next)
  }
  const savePlans=plans=>{const next=validatePreferences({...preferences,plans});localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setPreferences(next)}
  const saveCheckins=checkins=>{const next=validatePreferences({...preferences,checkins});localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setPreferences(next)}
  const saveRoutineSettings=routine=>{const next=validatePreferences({...preferences,routine});localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next));setPreferences(next)}
  const saveDurationCategories=durationCategoryIds=>{
    const next=validatePreferences({...preferences,durationCategoryIds})
    localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next))
    setPreferences(next)
  }
  const [todos,setTodos]=useState(loadTodos)
  const saveTodos=(items,targetDate=date)=>{const next={...todos,[targetDate]:items};localStorage.setItem(TODO_KEY,JSON.stringify(next));setTodos(next)}
  const [goals,setGoals]=useState(()=>loadJSON(GOAL_KEY,{}))
  const [rewards,setRewards]=useState(()=>loadJSON(REWARD_KEY,defaultRewards()))
  const [today,setToday]=useState(localDate)
  useEffect(()=>{
    if(!rewards.pending||rewards.pending.date>today)return
    const latest=loadJSON(REWARD_KEY,null)
    if(latest&&JSON.stringify(latest)!==JSON.stringify(rewards))return
    const next=settlePending(rewards,calculateRewards(statisticsRecords,categories,goals,rewards,today),today)
    try{localStorage.setItem(REWARD_KEY,JSON.stringify(next));setRewards(next)}catch{/* Keep pending rules usable if storage is unavailable. */}
  },[statisticsRecords,categories,goals,rewards,today])
  const [goalRevision,setGoalRevision]=useState(0)
  const saveRewards=next=>{localStorage.setItem(REWARD_KEY,JSON.stringify(next));setRewards(next)}
  const [restoreSettings,setRestoreSettings]=useState(false)
  const [tab,setTab]=useState(()=>scheduledFocusPageSaved()?'focus':'today')
  const [focusTimerContainer,setFocusTimerContainer]=useState(null)
  const [focusClockContainer,setFocusClockContainer]=useState(null)
  const [focusStateContainer,setFocusStateContainer]=useState(null)
  const [focusConfirmationContainer,setFocusConfirmationContainer]=useState(null)
  const [focusIntentContainer,setFocusIntentContainer]=useState(null)
  const [focusTodosCollapsed,setFocusTodosCollapsed]=useState(false)
  const [showProjectCreate,setShowProjectCreate]=useState(false)
  const [selectedPlanningProject,setSelectedPlanningProject]=useState(null)
  const [historyView,setHistoryView]=useState('month')
  const journalPreferences=useMemo(()=>pomodoroHistory?.archive?{...preferences,pomodoroHistory:pomodoroHistory.archive}:preferences,[preferences,pomodoroHistory])
  const cloudSnapshot=useMemo(()=>({records,categories,projects,deliverables,goals,todos,rewards,...(journalPreferences.subtitle!==DEFAULT_SUBTITLE||journalPreferences.routine||journalPreferences.checkins||journalPreferences.plans||journalPreferences.activityPlanning||journalPreferences.calendarEvents||journalPreferences.durationCategoryIds?.length||journalPreferences.mergedPomodoroDates?.length||journalPreferences.pomodoroHistory?{preferences:journalPreferences}:{})}),[records,categories,projects,deliverables,goals,todos,rewards,journalPreferences])
  const cloudSync=useCloudSync(cloudSnapshot,next=>{
    const {pomodoroHistory:archive,...nextPreferences}=next.preferences||{subtitle:DEFAULT_SUBTITLE}
    const entries=[[KEY,next.records],[CATEGORY_KEY,next.categories],[PROJECT_KEY,next.projects],[DELIVERABLE_KEY,next.deliverables],[GOAL_KEY,next.goals],[TODO_KEY,next.todos],[REWARD_KEY,next.rewards],[PREFERENCES_KEY,nextPreferences]]
    if(archive||pomodoroHistory?.archive)entries.push(...pomodoroHistoryStorageEntries(localStorage,archive))
    writeStorage(entries)
    if(archive||pomodoroHistory?.archive)window.dispatchEvent(new Event(POMODORO_HISTORY_EVENT))
    setRecords(next.records);setCategories(next.categories);setProjects(next.projects);setDeliverables(next.deliverables)
    setPreferences(nextPreferences);setGoals(next.goals);setTodos(next.todos);setRewards(next.rewards);setGoalRevision(n=>n+1)
  },setRecords)
  const [showAccount,setShowAccount]=useState(authLinkExpired)
  const [expiredLink,setExpiredLink]=useState(authLinkExpired)
  useEffect(()=>{if(cloudSync.passwordRecovery)setShowAccount(true)},[cloudSync.passwordRecovery])
  const [showGuide,setShowGuide]=useState(false)
  const [managementOpen,setManagementOpen]=useState(false)
  const [date,setDate]=useState(localDate())
  const activityPlan=useDailyActivities(tab==='focus'?today:date,preferences.activityPlanning,saveActivityPlanning)
  const saveRollover=useEffectEvent(next=>activityPlan.savePlanning(next))
  useEffect(()=>{
    if(cloudSync.externalChange)return
    const planning=preferences.activityPlanning
    const next=returnUnfinishedActivities(planning,today)
    if(next!==planning)saveRollover(next)
  },[today,preferences.activityPlanning,cloudSync.externalChange])
  const yesterday=shiftDate(today,-1)
  const unfinishedPlannedActivities=outlineRows(activitiesForDate(preferences.activityPlanning,today))
    .filter(row=>!row.done&&!row.hasChildren&&!row.activity.retainedMerge).map(row=>row.activity)
  const unfinishedQuickTodos=(todos[today]??[]).filter(item=>!item.done)
  useEffect(()=>{
    let previousDay=localDate()
    const refreshDay=()=>{
      const nextDay=localDate()
      if(nextDay===previousDay)return
      const oldDay=previousDay
      previousDay=nextDay
      setToday(nextDay)
      setDate(selected=>selected===oldDay?nextDay:selected)
    }
    const timer=window.setInterval(refreshDay,30000)
    window.addEventListener('focus',refreshDay)
    document.addEventListener('visibilitychange',refreshDay)
    return ()=>{
      window.clearInterval(timer)
      window.removeEventListener('focus',refreshDay)
      document.removeEventListener('visibilitychange',refreshDay)
    }
  },[])

  const [showForm,setShowForm]=useState(false)
  const [form,setForm]=useState(initialForm())
  const [editing,setEditing]=useState(null)
  const formProjectId=projects.find(p=>p.name===form.project)?.id
  const formDeliverables=deliverables.filter(item=>item.projectId===formProjectId)
  const originalProject=records.find(record=>record.id===editing)?.project
  const [error,setError]=useState('')
  const [showImport,setShowImport]=useState(false)
  const [importData,setImportData]=useState(null)
  const [importError,setImportError]=useState('')
  const [importBusy,setImportBusy]=useState(false)
  const [importMessage,setImportMessage]=useState('')
  const [importChoices,setImportChoices]=useState({})
  const importPlan=useMemo(()=>importData?planImport(records,importData.records,importChoices):null,[records,importData,importChoices])
  const readBackup=async e=>{
    const file=e.target.files?.[0]
    setImportData(null);setImportError('');setImportChoices({});setRestoreSettings(false)
    if(!file)return
    setImportBusy(true)
    try{
      if(file.size>5*1024*1024)throw new Error('文件超过 5 MB，请选择较小的备份文件。')
      const parsed=parseBundle(await file.text())
      setImportData({name:file.name,...parsed,records:normalizeProjectRecords(parsed.records)})
    }catch(err){setImportError(err.message)}finally{setImportBusy(false)}
  }
  const canRestore=importPlan&&Boolean(importPlan.additions.length||importPlan.updates.length||importData.deliverables.length||(restoreSettings&&importData.settings))
  const restoreBackup=()=>{
    if(!canRestore)return
    const settings=restoreSettings?importData.settings:null
    const {pomodoroHistory:backupHistory,...backupPreferences}=settings?.preferences||{}
    if(backupPreferences.activityPlanning===undefined&&preferences.activityPlanning!==undefined){
      backupPreferences.activityPlanning=preferences.activityPlanning
    }
    let mergedWork
    try{
      mergedWork=mergeDeliverables(settings?.projects||projects,projects,deliverables,importData.settings?.projects||[],importData.deliverables,restoreSettings)
    }catch(err){setImportError(err.message);return}
    const projectNames=new Map(mergedWork.projects.map(p=>[p.id,p.name]))
    const linkedProjects=new Map(mergedWork.deliverables.map(item=>[item.id,projectNames.get(item.projectId)]))
    const merged=importPlan.merged.map(record=>{
      const project=linkedProjects.get(record.deliverableId)
      return project&&project!==record.project?{...record,project}:record
    })
    const nextCategories=includeCategories(settings?.categories||categories,merged)
    const nextProjects=includeProjects(mergedWork.projects,merged)
    const entries=[[KEY,merged],[CATEGORY_KEY,nextCategories],[PROJECT_KEY,nextProjects],[DELIVERABLE_KEY,mergedWork.deliverables]]
    if(settings){
      entries.push([GOAL_KEY,settings.goals],[REWARD_KEY,settings.rewards])
      if(settings.preferences)entries.push([PREFERENCES_KEY,backupPreferences])
      if(backupHistory)entries.push(...pomodoroHistoryStorageEntries(localStorage,mergePomodoroHistory(pomodoroHistory?.archive,backupHistory)))
      if(settings.todos)entries.push([TODO_KEY,settings.todos])
    }
    try{writeStorage(entries)}
    catch{setImportError('保存失败，浏览器存储空间不足或不可用；尚未恢复，请先导出当前记录。');return}
    if(settings){
      if(settings.preferences)setPreferences(backupPreferences)
      if(backupHistory)window.dispatchEvent(new Event(POMODORO_HISTORY_EVENT))
      if(settings.todos)setTodos(settings.todos)
      setGoals(settings.goals);setRewards(settings.rewards);setGoalRevision(n=>n+1)
    }
    setCategories(nextCategories);setProjects(nextProjects);setRecords(merged);setDeliverables(mergedWork.deliverables)
    setImportMessage(`恢复完成：新增 ${importPlan.additions.length} 条，更新 ${importPlan.updates.length} 条，跳过 ${importPlan.duplicates+importPlan.fileDuplicates} 条重复记录，保留 ${importPlan.conflicts.length-importPlan.updates.length} 条当前版本。${restoreSettings&&importData.settings?'已恢复目标、奖励及备份中的待办设置。':''}`)
    setImportData(null);setShowImport(false)
  }
  useEffect(()=>localStorage.setItem(KEY,JSON.stringify(records)),[records])
  useEffect(()=>localStorage.setItem(CATEGORY_KEY,JSON.stringify(categories)),[categories])
  const showExamples=records.length===0&&date===today
  const examples=[
    {id:'example-work',title:'整理材料和撰写报告',date:today,start:'09:00',end:'10:00',category:workCategory(categories,'core').name,coreMinutes:45,project:'项目1'},
    {id:'example-study',title:'阅读与整理笔记',date:today,start:'10:15',end:'10:45',category:'学习成长'},
    {id:'example-walk',title:'午间散步',date:today,start:'12:30',end:'13:00',category:'健康运动'},
  ]
  const durationCategories=categories.filter(category=>preferences.durationCategoryIds?.includes(category.id))
  const chartCategories=showExamples?includeCategories(categories,examples):categories
  const daily=useMemo(()=>segmentsForDay(records,date,categories),[records,date,categories])
  const pomodoroGroups=useMemo(()=>groupPomodoroSegments(daily),[daily])
  const mergeActivities=mergedPomodoroDates?.includes(date)??false
  const [mergeError,setMergeError]=useState('')
  const canMergeActivities=pomodoroGroups.some(group=>group.length>1)
  const toggleMergedActivities=()=>{
    const dates=mergedPomodoroDates??[]
    try{
      const next=validatePreferences({...preferences,mergedPomodoroDates:mergeActivities?dates.filter(day=>day!==date):[...dates,date]})
      localStorage.setItem(PREFERENCES_KEY,JSON.stringify(next))
      setPreferences(next)
      setMergeError('')
    }catch{setMergeError('无法保存合并设置，请检查浏览器存储后重试。')}
  }
  const statisticsDay=useMemo(()=>mergeActivities&&statisticsRecords!==records?
    segmentsForDay(statisticsRecords,date,categories):daily,[mergeActivities,statisticsRecords,records,date,categories,daily])
  const chartRecords=showExamples?examples:statisticsRecords
  const total=statisticsDay.reduce((s,r)=>s+r.segmentMinutes,0)
  const research=statisticsDay.reduce((s,r)=>s+r.segmentCore,0)
  const auxiliary=statisticsDay.reduce((s,r)=>s+r.segmentAuxiliary,0)
  const gaps=useMemo(()=>calculateGaps(statisticsDay),[statisticsDay])
  const timelineSegments=mergeActivities?pomodoroGroups.map(group=>{
    const {id,title,category,segmentStart}=group[0]
    return {id,title,category,segmentStart,segmentEnd:group.at(-1).segmentEnd}
  }):daily
  const timelineGaps=splitHourly(gaps)
  const quickGapGroups=QUICK_GAP_PERIODS.map(period=>({
    label:period.label,
    gaps:gaps.flatMap(gap=>{
      const start=Math.max(gap.start,period.start)
      const end=Math.min(gap.end,period.end)
      return end>start?[{start,end}]:[]
    }),
  })).filter(group=>group.gaps.length>0)
  const quickGapMinutes=quickGapGroups.flatMap(group=>group.gaps).reduce((sum,gap)=>sum+gap.end-gap.start,0)
  const uncovered=gaps.reduce((s,g)=>s+g.end-g.start,0)
  const covered=DAY-uncovered
  const coreCategory=workCategory(categories,'core')
  const auxCategory=workCategory(categories,'research')
  const chartDay=showExamples?segmentsForDay(examples,date,chartCategories):statisticsDay
  const categoryData=[
    ...chartCategories.filter(c=>!['core','research'].includes(c.kind)).map(({name,color})=>({name,value:chartDay.filter(r=>r.category===name).reduce((sum,r)=>sum+r.segmentMinutes,0),color})),
    {name:coreCategory.name,value:chartDay.reduce((sum,r)=>sum+r.segmentCore,0),color:coreCategory.color},
    {name:auxCategory.name,value:chartDay.reduce((sum,r)=>sum+r.segmentAuxiliary,0),color:auxCategory.color},
  ].filter(x=>x.value)

  const openNew=(prefill=null)=>{setEditing(null);setError('');setForm({...initialForm(date),id:crypto.randomUUID(),category:categories.find(c=>c.kind==='core')?.name||categories[0].name,project:UNASSIGNED_PROJECT,...prefill});setShowForm(true)}
  const edit=r=>{setEditing(r.id);setError('');const {segmentCore,segmentAuxiliary,segmentStart,segmentEnd,segmentMinutes,continuesFromYesterday,continuesTomorrow,...original}=r;setForm({...original,coreMinutes:isResearch(original.category)?researchAllocation(original,categoryInfo(original.category)?.kind).core:''});setShowForm(true)}
  const recordCoreMinutes=form.coreMinutes==='all'?duration(form):form.coreMinutes
  const save=e=>{
    e.preventDefault()
    const title=form.title.trim()||form.suggestedTitle
    if(!title)return setError('请输入活动名称。')
    if(form.start===form.end)return setError('开始和结束时间不能相同。')
    if(categoryInfo(form.category)?.kind==='core'&&(recordCoreMinutes===''||!Number.isInteger(Number(recordCoreMinutes))||Number(recordCoreMinutes)<0||Number(recordCoreMinutes)>duration(form)))return setError(`请填写「${coreCategory.name}」的分钟数，必须是 0 到总时长之间的整数。`)
    const {suggestedTitle:_suggestedTitle,...recordForm}=form
    const item={...recordForm,title,id:editing||form.id||crypto.randomUUID()}
    try{if(item.logTasks)item.logTasks=validateLogTasks(item.logTasks)}catch(e){return setError(e.message)}
    if(isResearch(item.category))item.coreMinutes=categoryInfo(item.category)?.kind==='core'?Number(recordCoreMinutes):0;else delete item.coreMinutes
    if(!isResearch(item.category)||!formDeliverables.some(d=>d.id===item.deliverableId))delete item.deliverableId
    const candidate=absoluteInterval(item)
    const conflict=records.find(r=>r.id!==editing&&r.date&&r.start&&r.end&&candidate.start<absoluteInterval(r).end&&candidate.end>absoluteInterval(r).start)
    if(conflict)return setError(`与「${conflict.title}」（${conflict.date} ${conflict.start}–${conflict.end}）时间重叠，请调整后保存。`)
    setRecords(old=>editing?old.map(r=>r.id===editing?item:r):[...old,item]);setShowForm(false);setError('')
  }
  const saveTimedRecords=addRecords=>{
    const latest=JSON.parse(localStorage.getItem(KEY)||'[]')
    const currentCategories=loadCategories(latest)
    const result=addRecords(latest,currentCategories)
    if(result.records!==latest){
      const nextRecords=normalizeProjectRecords(result.records)
      if(result.newCategory){
        saveCategories(keepUncategorizedLast([...currentCategories,result.newCategory]),nextRecords)
      }else{
        localStorage.setItem(KEY,JSON.stringify(result.records))
        setRecords(nextRecords)
      }
    }
    return result.status
  }
  const recordFocus=(focus,goal,categoryId)=>saveTimedRecords((latest,currentCategories)=>
    addPomodoroRecords(latest,currentCategories,focus,goal,categoryId))
  const recordMindfulness=session=>saveTimedRecords((latest,currentCategories)=>{
    const existing=currentCategories.find(item=>item.name==='正念')??
      currentCategories.find(item=>item.name===MINDFULNESS_CATEGORY.name)??currentCategories.find(item=>item.id===MINDFULNESS_CATEGORY.id)
    const result=addTimedRecords(latest,{...session,id:MINDFULNESS_RECORD_PREFIX+session.id,title:'正念',category:existing??MINDFULNESS_CATEGORY})
    return existing?result:{...result,newCategory:MINDFULNESS_CATEGORY}
  })
  const mindfulness=useMindfulnessAudio(recordMindfulness)
  const mindfulnessActive=mindfulness.elapsed!==null
  const mindfulnessClock=mindfulnessActive?`${String(Math.floor(mindfulness.elapsed/60)).padStart(2,'0')}:${String(mindfulness.elapsed%60).padStart(2,'0')}`:null
  const remove=id=>{if(window.confirm('确定删除这条记录吗？'))setRecords(old=>old.filter(r=>r.id!==id))}
  const clearAllRecords=()=>{
    if(!records.length)return
    if(window.confirm(`确定删除所有日期的 ${records.length} 条活动记录吗？此操作无法撤销，未结算的奖励将重新计算。建议先导出备份。`))setRecords([])
  }
  const exportJSON=()=>{const blob=new Blob([JSON.stringify({version:'1.4',exportedAt:new Date().toISOString(),records:records.map(r=>({...r,categoryColor:categoryColor(r.category),categoryKind:categoryInfo(r.category)?.kind||'other'})),goals,rewards,categories,projects,deliverables,todos,preferences:journalPreferences},null,2)],{type:'application/json'});const a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download=`time-recording-${localDate()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  const addFromGap = gap => {
    const start=gap.start===DAY ? DAY-1 : gap.start
    const end=timeLabel(gap.end)
    openNew({date,start:timeLabel(start),end})
  }
  const currentStreak=useMemo(()=>calculateRewards(statisticsRecords,categories,goals,rewards,today).streak,[statisticsRecords,categories,goals,rewards,today])
  const datePicker=<RecordCalendar date={date} onChange={setDate} records={statisticsRecords} categories={categories}/>
  const recordTime=(start,end)=><span className="record-time">{timeLabel(start)}<span>—</span>{timeLabel(end)}</span>
  const recordTitle=r=>r.id?.startsWith(POMODORO_RECORD_PREFIX)&&r.title.startsWith(`${POMODORO_FOCUS_TITLE_PREFIX}：`)?
    <><span className="pomodoro-record-tag">{POMODORO_FOCUS_TITLE_PREFIX}</span>{' '}
    {r.title.slice(POMODORO_FOCUS_TITLE_PREFIX.length+1)}</>:r.title
  const recordMetadata=r=><>
    <span className="dot" style={{background:categoryColor(r.category)}}/>{r.category}
    {r.project&&isResearch(r.category)?` · ${r.project}`:''}
    {deliverableById.has(r.deliverableId)?` · ${deliverableById.get(r.deliverableId).name}`:''}
    {isResearch(r.category)?` · ${coreCategory.name} ${r.segmentCore} 分 / ${auxCategory.name} ${r.segmentAuxiliary} 分`:''}
    {r.continuesFromYesterday?' · 昨日开始':''}{r.continuesTomorrow?' · 延续至次日':''}
  </>
  const recordRow=r=><div className="record" key={`${r.id}-${r.segmentStart}`}>
    {recordTime(r.segmentStart,r.segmentEnd)}
    <div className="record-main"><strong>{recordTitle(r)}</strong><div>{recordMetadata(r)}</div></div>
    <div className="record-duration">{pretty(r.segmentMinutes)}</div>
    <button title="编辑" className="icon-btn" onClick={()=>edit(r)}><Pencil size={15}/></button>
    <button title="删除" className="icon-btn" onClick={()=>remove(r.id)}><Trash2 size={15}/></button>
  </div>
  const recordsView=daily.length?daily.map(recordRow):<div className="empty">还没有记录。点击右上角「添加记录」开始吧。</div>
  const activityRecordsView=mergeActivities&&canMergeActivities?pomodoroGroups.map(group=>{
    const [first]=group
    if(group.length===1)return recordRow(first)
    const last=group.at(-1)
    const totals=group.reduce((sum,segment)=>({
      segmentMinutes:sum.segmentMinutes+segment.segmentMinutes,
      segmentCore:sum.segmentCore+segment.segmentCore,
      segmentAuxiliary:sum.segmentAuxiliary+segment.segmentAuxiliary,
    }),{segmentMinutes:0,segmentCore:0,segmentAuxiliary:0})
    const elapsed=last.segmentEnd-first.segmentStart
    const tracksWork=isResearch(first.category)
    const gapMinutes=elapsed-totals.segmentMinutes
    return <details className="activity-record-group" key={`merged-${first.id}-${first.segmentStart}`}>
      <summary className="record">
        {recordTime(first.segmentStart,last.segmentEnd)}
        <span className="record-main">
          <strong>{recordTitle(first)}</strong>
          <span className="activity-record-group-meta">
            {recordMetadata({...first,...totals,segmentAuxiliary:totals.segmentAuxiliary+(tracksWork?gapMinutes:0),
              continuesTomorrow:last.continuesTomorrow})}
          </span>
        </span>
        <span className="record-duration">{pretty(elapsed)}</span>
        <ChevronDown size={15} aria-hidden="true"/>
      </summary>
      <div className="activity-record-group-items">{group.map(recordRow)}</div>
    </details>
  }):recordsView
  const recordTimeFields = (
    <div className="form-row record-time-row">
      <label>开始时间<TemporalInput required type="time" value={form.start} onChange={e=>{
        const start=e.target.value
        setForm(current=>withStartTime(current,start))
        setError('')
      }}/></label>
      <label>结束时间<TemporalInput required type="time" disabled={form.end==='24:00'} value={form.end==='24:00'?'00:00':form.end} onChange={e=>{setForm({...form,end:e.target.value});setError('')}}/></label>
    </div>
  )
  const recordPresets=RECORD_PRESETS.flatMap(({categoryId,kind='other',...preset})=>{
    const category=kind==='core'?coreCategory:
      categories.find(item=>item.id===categoryId)??categories.find(item=>item.name===categoryId)
    if(category?.kind!==kind)return []
    const prefill={suggestedTitle:preset.title,category:category.name,project:UNASSIGNED_PROJECT,deliverableId:'',coreMinutes:kind==='core'?'all':0}
    return [{...preset,prefill}]
  })
  const recordEditor=(<div className="modal fixed-action-modal">
    <div className="modal-header"><h2>{editing?'编辑记录':'添加时间记录'}</h2><button className="close" onClick={()=>setShowForm(false)}>✕</button></div>
    <form onSubmit={save}><div className="modal-scroll-body"><label>活动名称<input autoFocus required={!form.suggestedTitle} placeholder={form.suggestedTitle||'例如：阅读文献或整理笔记'} value={form.title} onChange={e=>{setForm({...form,title:e.target.value});setError('')}}/></label>
      {!editing&&<RecordPresetButtons presets={recordPresets} onSelect={prefill=>{
        setForm(current=>({...current,...prefill}))
        setError('')
      }}/>}
      <label>日期（活动开始的日期）<TemporalInput required type="date" value={form.date} onChange={e=>{setForm({...form,date:e.target.value});setError('')}}/></label>{recordTimeFields}<label className="midnight-option"><input type="checkbox" checked={form.end==='24:00'} onChange={e=>{setForm({...form,end:e.target.checked?'24:00':'00:00'});setError('')}}/>结束于当日 24:00（次日零点）</label><div className="duration-preview">自动计算时长：{form.start===form.end?'请设置不同的开始与结束时间':pretty(duration(form))} {form.end<form.start?' · 跨午夜，自动分配到两天':''}</div><label>分类<select value={form.category} onChange={e=>{const category=e.target.value;setForm({...form,category,coreMinutes:categoryInfo(category)?.kind==='core'?'':0,...(!isResearch(category)?{deliverableId:''}:{})});setError('')}}>{categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}</select></label>{isResearch(form.category)&&<label>项目<select value={form.project||UNASSIGNED_PROJECT} onChange={e=>setForm({...form,project:e.target.value,deliverableId:''})}>{projects.filter(p=>!p.archived||p.name===originalProject).map(p=><option key={p.id} value={p.name}>{p.name}{p.archived?'（已归档）':''}</option>)}</select></label>}
 {categoryInfo(form.category)?.kind==='core'&&<><label>其中{coreCategory.name}（分钟）<input aria-label={`${coreCategory.name}分钟数`} required type="number" min="0" max={duration(form)} step="1" placeholder="例如：45" value={recordCoreMinutes??''} onChange={e=>{setForm({...form,coreMinutes:e.target.value});setError('')}}/></label><div className="duration-preview">总工作 {duration(form)} 分钟 · {coreCategory.name} {recordCoreMinutes===''?'待填写':recordCoreMinutes} 分钟 · {auxCategory.name} {recordCoreMinutes===''?'待计算':Math.max(0,duration(form)-Number(recordCoreMinutes))} 分钟。跨午夜时按每天时长比例分配。</div></>}{categoryInfo(form.category)?.kind==='research'&&<div className="duration-preview">全部 {duration(form)} 分钟计入辅助工作。</div>}<label>备注（可选）<textarea rows="2" value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>{error&&<div className="form-error" role="alert">{error}</div>}</div><div className="actions"><button type="button" className="secondary" onClick={()=>setShowForm(false)}>取消</button><button className="primary" type="submit">保存记录</button></div></form></div>)
  return <div className={`app${tab==='focus'?' app-focus-mode':''}`}><aside className="sidebar"><div className="brand"><span className="brand-icon">◷</span><div><strong>时间账本</strong><small>记录时间，观察生活{SHOW_USAGE_GUIDE&&<> · <button type="button" className="guide-link" onClick={()=>setShowGuide(true)}>使用指南</button></>}<span className="sidebar-account account-indicator"><button type="button" className="account-status-link" aria-label={cloudSync.session?"已登录，打开账号同步":"未登录，打开登录或注册"} onClick={()=>setShowAccount(true)}>{cloudSync.session?'（已登录）':'（未登录）'}</button></span></small></div></div><nav>{[['today',Clock3,'今日概览'],['planlog',Columns3,'时间规划'],['project-planning',ClipboardList,'项目管理'],['stats',ChartNoAxesCombined,'统计分析']].map(([id,Icon,label])=><button key={id} className={`nav-btn ${tab===id||(id==='today'&&tab==='focus')||(id==='planlog'&&tab==='history')?'active':''}`} onClick={()=>{setShowProjectCreate(false);setSelectedPlanningProject(null);setTab(id)}}><Icon size={18}/>{label}</button>)}<div className="management-settings">
    <button type="button" className="nav-btn management-toggle" aria-expanded={managementOpen} aria-controls="management-links" onClick={()=>setManagementOpen(open=>!open)}>
      <Settings size={18} aria-hidden="true"/>管理设置<ChevronDown size={14} aria-hidden="true"/>
    </button>
    <div id="management-links" className="management-links" hidden={!managementOpen}>
      <button className="nav-btn" onClick={()=>setShowCategories(true)}>分类管理</button>
      <button className="nav-btn" onClick={()=>setShowProjects(true)}>项目管理</button>
      <button type="button" className="nav-btn" disabled={mindfulness.busy||mindfulnessActive} onClick={mindfulness.chooseFile}>正念音频</button>
      <button className="nav-btn" onClick={exportJSON}>一键导出</button>
      <button className="nav-btn" onClick={()=>setShowAccount(true)}>账号同步</button>
    </div>
  </div></nav><div className="sidebar-bottom">{cloudSync.enabled?'本地保存 · 云同步已启用':'本地保存 · 云同步未启用'}<br/>{cloudSync.preview?'同步有待确认内容，请打开账号同步':'建议定期导出备份'}</div></aside>
  <main className="main"><header><div><div className="eyebrow">PERSONAL TIME JOURNAL · V2.1{(tab==='today'||tab==='focus')&&<> · <button type="button" className="icon-btn focus-entry-link" aria-label={tab==='focus'?'退出专注':'专注模式'} title={tab==='focus'?'返回今日概览':'进入专注模式'} aria-pressed={tab==='focus'} onClick={()=>setTab(tab==='focus'?'today':'focus')}>{tab==='focus'?'退出专注':'专注模式'}</button></>}</div>{tab==='focus'?<div className="focus-page-heading"><div ref={setFocusClockContainer} className="focus-header-clock"/><div ref={setFocusStateContainer} className="focus-state-slot"/></div>:<h1>{tab==='today'?'今日概览':tab==='planlog'||tab==='history'?'时间规划':tab==='stats'?'统计分析':'项目管理'}</h1>}{tab!=='focus'&&<EditableSubtitle value={preferences.subtitle} onSave={savePreferences}/>}{tab==='today'&&currentStreak>0&&<p className="streak-banner" role="status">已连续达标{currentStreak}天！</p>}</div>
   <div className="header-controls">
    <div className="backup-actions">
     {tab==='today'&&<button type="button" className="secondary mindfulness-trigger" aria-label={mindfulness.savePending?'重试保存正念记录':'正念音频'}
      title={mindfulness.savePending?'重试保存正念记录':mindfulnessActive?'结束正念':mindfulness.file?`播放 ${mindfulness.file.name}`:'选择正念音频'}
      aria-pressed={mindfulness.file?mindfulnessActive:undefined} disabled={mindfulness.busy} onClick={mindfulness.toggle}>
      🧘{mindfulnessClock&&<span className="mindfulness-elapsed" aria-hidden="true">{mindfulnessClock}</span>}
     </button>}
     <PomodoroTimer available={tab==='today'||tab==='planlog'} showScheduledReminder={tab==='today'} onOpenScheduled={()=>setTab('focus')} categories={categories} recordFocus={recordFocus}
      plannedTodos={unfinishedPlannedActivities} quickTodos={unfinishedQuickTodos}
      inline={tab==='focus'} inlineContainer={focusTimerContainer} clockContainer={focusClockContainer} stateContainer={focusStateContainer} confirmationContainer={focusConfirmationContainer}
      intentContainer={focusIntentContainer} intentHistory={pomodoroHistory?.archive} today={today}
      onExpandTodos={focusTodosCollapsed?()=>setFocusTodosCollapsed(false):undefined}/>
     {tab==='project-planning'?<button type="button" className="primary" aria-expanded={showProjectCreate} onClick={()=>setShowProjectCreate(old=>!old)}><Plus size={18}/> 新建项目</button>:
      tab!=='focus'&&!(tab==='history'&&historyView==='week')&&<button className="primary" onClick={()=>openNew()}><Plus size={18}/> 添加记录</button>}
    </div>
    {tab==='focus'&&<div ref={setFocusTimerContainer} className="focus-timer-slot"/>}
    {tab==='today'&&<RecordPresetButtons presets={recordPresets.filter(preset=>preset.showShortcut!==false)} onSelect={openNew} shortcut/>}
    {mindfulness.message&&<p className="import-help" role="status">{mindfulness.message}</p>}
   </div>
  </header>
  <input type="file" accept="audio/*,.aif,.aiff,.m4a,.opus,.oga,.flac" hidden aria-label="选择正念音频" ref={mindfulness.picker} onChange={mindfulness.saveFile}/>
  {showAccount&&<CloudAccount sync={cloudSync} expiredLink={expiredLink} onClose={()=>{setShowAccount(false);setExpiredLink(false)}}/>}
  {cloudSync.externalChange&&<div className="overlay" style={{zIndex:1000}}><section className="modal" role="alertdialog" aria-label="另一标签页已更新账本"><h2>另一标签页已更新账本</h2><p>请刷新此页载入最新内容，避免旧页面覆盖新数据。尚未保存的表单输入会在刷新后丢失。</p><button className="primary" onClick={()=>window.location.reload()}>刷新并载入最新账本</button></section></div>}
  {SHOW_USAGE_GUIDE&&showGuide&&<div className="overlay" onClick={e=>{if(e.target===e.currentTarget)setShowGuide(false)}}><section className="modal category-modal guide" role="dialog" aria-modal="true" aria-labelledby="guide-title" onKeyDown={e=>{if(e.key==='Escape')setShowGuide(false)}}>
    <div className="modal-header"><h2 id="guide-title">使用指南</h2><button autoFocus className="close" aria-label="关闭使用指南" onClick={()=>setShowGuide(false)}>✕</button></div>
    <p>这个时间账本受柳比歇夫时间记录法启发。记下每项活动实际花了多久，再回顾时间用在了哪里，帮助你调整接下来的安排。</p>
    <ol className="guide-steps">
      <li><h3>记下第一条活动</h3><p>在「今日概览」点「添加记录」，填写活动名称、起止时间，再选择分类。</p><figure><figcaption>记录示例</figcaption><div className="guide-example"><strong>整理材料和撰写报告</strong><span>09:00 – 10:00 · {coreCategory.name}</span></div></figure></li>
      <li><h3>拆分重点工作</h3><p>如果这一小时里有 45 分钟用来做直接推进目标的工作，就填 45 分钟「{coreCategory.name}」。余下的 15 分钟自动计入「{auxCategory.name}」。两项都可以在「分类管理」中改名。</p><figure><figcaption>60 分钟如何分配</figcaption><div className="guide-split" aria-hidden="true"><span style={{background:coreCategory.color}}/><span style={{background:auxCategory.color}}/></div><div className="guide-example"><span>{coreCategory.name} · 45 分钟</span><span>{auxCategory.name} · 15 分钟</span></div></figure></li>
      <li><h3>回顾时间分配</h3><p>「今日计划」安排当天时间块并对照实际记录；「周月计划」查看日历、安排日程与 DDL，在日视图查看具体活动。「统计分析」可查看近 7 天或整月的分类用时趋势、项目投入，以及睡眠作息和每日启动时间；通过下拉菜单选择要比较的分类。</p><div className="guide-example" aria-label="回顾入口"><span>周月计划 → 日视图查看具体条目</span><span>统计分析 → 观察投入与作息规律</span></div></li>
      <li><h3>备份与恢复</h3>
        <ul className="guide-backup-options">
          <li><strong>云端备份：</strong>打开「管理设置 → 账号同步」，登录并按提示启用加密同步，保存好加密口令与恢复密钥。换设备时登录同一账号，用原加密口令解锁即可同步账本；需要手动更新时，点击「检查更新」。</li>
          <li><strong>本地备份：</strong>点击「管理设置 → 一键导出」保存 JSON 文件。恢复时，到「周月计划 → 日视图 → 导入 JSON」选择备份并确认；如需一起恢复打卡项目、打卡记录、奖励规则等设置，勾选「同时恢复目标、奖励、待办与个性化设置」。</li>
        </ul>
      </li>
    </ol>
    <p>熟悉记录后，可以在首页设置每日工作目标和待办，用「快捷打卡」记录习惯完成次数与每周进度，也可以在「心愿奖励」设置与查看奖励规则。大型任务可以在「项目管理」中进行分轮规划，并从今日计划选择需要推进的活动。</p>
    <div className="actions"><button className="primary" onClick={()=>{setShowGuide(false);openNew()}}>添加第一条记录</button></div>
  </section></div>}
  {tab==='focus'&&<>
  <div ref={setFocusConfirmationContainer} className="focus-confirmation-slot"/>
  <div className={`grid focus-page-grid${focusTodosCollapsed?' todos-collapsed':''}`}>
   <div id="focus-todo-panel" className="focus-todo-slot" hidden={focusTodosCollapsed}>
    <TodoList key={`focus-${today}`} activityPlan={activityPlan} items={todos[today]||[]} viewFirst onChange={items=>saveTodos(items,today)} onCollapse={()=>setFocusTodosCollapsed(true)}/>
   </div>
   <div ref={setFocusIntentContainer} className="focus-intent-slot"/>
  </div>
  </>}
  {tab==='today'&&<>
   <div className="topline overview-date-toolbar">
    <div className="overview-date-controls">
     <button type="button" className="secondary" onClick={()=>setDate(localDate())}>回到今天</button>
     <div className="overview-date-stepper">
      <button type="button" className="icon-btn" aria-label="前一天" title="前一天" onClick={()=>setDate(day=>shiftDate(day,-1))}>
       <ChevronLeft size={17}/>
      </button>
      {datePicker}
      <button type="button" className="icon-btn" aria-label="后一天" title="后一天" onClick={()=>setDate(day=>shiftDate(day,1))}>
       <ChevronRight size={17}/>
      </button>
     </div>
    </div>
   </div>
   <section className="metrics overview-metrics">
    <div className="metric overview-time-metric">
     <div className="overview-time-stat">
      <span><Clock3 size={17}/> 已记录时间</span>
      <strong>{pretty(total)}</strong>
      <small>当日覆盖率 {Math.round(covered/DAY*100)}%</small>
     </div>
     <div className="overview-time-stat">
      <span><BriefcaseBusiness size={17}/> {coreCategory.name}</span>
      <strong>{pretty(research)}</strong>
      <small>占已记录时间 {total?Math.round(research/total*100):0}%</small>
     </div>
    </div>
    <PomodoroMetric date={date} today={today} history={pomodoroHistory} budget={activityPlan.budget}/>
    <DailyGoal key={`${date}-${goalRevision}`} date={date} minutes={research+auxiliary} onGoalsChange={setGoals}/>
   </section>
   <div className="grid overview-support">
    <Checkins categories={categories} data={preferences.checkins} date={date} today={localDate()} onChange={saveCheckins}/>
    <TodoList key={date} activityPlan={activityPlan} items={todos[date]||[]} onChange={saveTodos}/>
   </div>
   <section className="card overview-activities">
    <div className="card-title"><h2>当日活动</h2>
     <div className="overview-activity-actions">
      <span>{showExamples?'3 条示例':`${mergeActivities?pomodoroGroups.length:daily.length} 段活动`}</span>
      <button type="button" className="secondary" aria-pressed={mergeActivities} disabled={!canMergeActivities&&!mergeActivities}
       onClick={toggleMergedActivities}>自动合并</button>
     </div>
    </div>
    {mergeError&&<p className="form-error" role="alert">{mergeError}</p>}
    <div className="overview-timeline">
     <div className="overview-timeline-heading"><h3>24 小时时间轴</h3><span>点击空档补录</span></div>
     <div className="timeline-bar">
      {timelineSegments.map(r=><div key={`${r.id}-${r.segmentStart}`} title={`${r.title} · ${timeLabel(r.segmentStart)}–${timeLabel(r.segmentEnd)}`} className="timeline-piece"
       style={{left:`${r.segmentStart/DAY*100}%`,width:`${(r.segmentEnd-r.segmentStart)/DAY*100}%`,background:categoryColor(r.category)}}/>)}
      {timelineGaps.map(g=><button key={g.start} title={`补录 ${timeLabel(g.start)}–${g.end===DAY?'24:00':timeLabel(g.end)}`} className="timeline-gap"
       style={{left:`${g.start/DAY*100}%`,width:`${(g.end-g.start)/DAY*100}%`}} onClick={()=>addFromGap(g)}/>)}
     </div>
     <div className="timeline-ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
     {quickGapGroups.length>0&&<details className="overview-gap-details" key={date}>
      <summary><ChevronDown size={14}/> 待补录 {pretty(quickGapMinutes)}</summary>
      <div className="overview-gap-groups">
       {quickGapGroups.map(group=><div key={group.label} className="overview-gap-group" role="group" aria-label={group.label}>
        <h4>{group.label}</h4>
        <div className="gap-list">
         {group.gaps.map(gap=><button key={gap.start} className="gap-button" onClick={()=>addFromGap(gap)}>
          <Plus size={13}/>{timeLabel(gap.start)} – {timeLabel(gap.end)} · {pretty(gap.end-gap.start)}
         </button>)}
        </div>
       </div>)}
      </div>
     </details>}
    </div>
    <div className="overview-activity-details">
     <div className="overview-activity-list">
      {showExamples?<><p className="import-help">示例预览。添加或导入自己的记录后，这些示例会隐藏。</p>{examples.map(example=><div className="record" key={example.title}><div className="record-time">{example.start}–{example.end}</div><div className="record-main"><strong>{example.title}</strong><div>{example.coreMinutes!=null?`${coreCategory.name} 45 分 · ${auxCategory.name} 15 分`:`${example.category} · 30 分`}</div></div></div>)}</>:activityRecordsView}
     </div>
     {categoryData.length>0&&<OverviewDistribution key={date} data={categoryData}/>}
    </div>
   </section>
  </>}
  {(tab==='planlog'||tab==='history')&&<div className="statistics-view-tabs planning-view-tabs" role="tablist" aria-label="时间规划视图">
    {[['planlog','今日计划'],['history','周月计划']].map(([id,label],index)=><button key={id} type="button" role="tab" className="secondary"
      id={`planning-${id}-tab`} aria-controls={`planning-${id}-panel`} aria-selected={tab===id} tabIndex={tab===id?0:-1}
      onClick={()=>setTab(id)} onKeyDown={event=>{
        const next=event.key==='Home'?'planlog':event.key==='End'?'history':
          ['ArrowLeft','ArrowRight'].includes(event.key)?(index===0?'history':'planlog'):null
        if(next){event.preventDefault();setTab(next);document.getElementById(`planning-${next}-tab`)?.focus()}
      }}>{label}</button>)}
  </div>}
  {(tab==='planlog'||tab==='history')&&<div role="tabpanel" id="planning-planlog-panel" aria-labelledby="planning-planlog-tab" hidden={tab!=='planlog'}>
  {tab==='planlog'&&<>
   <div className="topline overview-date-toolbar">
    <div className="overview-date-controls"><button className="secondary" onClick={()=>setDate(localDate())}>回到今天</button>{datePicker}</div>
   </div>
   <div className="grid planlog-prep">
    <DayReview date={yesterday} day={preferences.activityPlanning?.days[yesterday]} collapsible
     quickTodos={todos[yesterday]??[]} completed={pomodoroHistory ? pomodoroHistory.byDate[yesterday]??0 : null}
     ratings={summarizePomodoroRatings(pomodoroHistory?.archive,[yesterday]).overall}/>
    <TodoList key={`plan-${date}`} activityPlan={activityPlan} items={todos[date]||[]} viewFirst allowQuickAdd onChange={saveTodos}/>
   </div>
   <DailyActivityPlanning key={date} activityPlan={activityPlan} onOpenProjects={()=>{setSelectedPlanningProject(null);setTab('project-planning')}} completed={pomodoroHistory ? pomodoroHistory.byDate[date] ?? 0 : null}/>
  </>}
  </div>}
  {tab==='stats'&&<StatisticsViews today={today} planning={preferences.activityPlanning} todos={todos}
   pomodoroHistory={pomodoroHistory} records={statisticsRecords} categories={categories}
   rewardsPanel={<Rewards records={statisticsRecords} categories={categories} goals={goals} state={rewards} onSave={saveRewards} today={today}/>}>
   <div className="topline overview-date-toolbar statistics-toolbar">
    <CategoryDurationPicker categories={categories} selected={durationCategories} onChange={saveDurationCategories}/>
    {datePicker}
   </div>{showExamples&&<p className="import-help">示例预览。添加或导入自己的记录后，图表会显示真实数据。</p>}<div className="grid"><CategoryTrend records={chartRecords} categories={chartCategories} date={date} segmentsForDay={segmentsForDay}/><section className="card"><div className="card-title"><h2>所选日期的分类分布</h2></div>{categoryData.length?<><div className="donut"><ResponsiveContainer width="100%" height={245}><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={65} outerRadius={95}>{categoryData.map(x=><Cell key={x.name} fill={x.color}/>)}</Pie><Tooltip contentStyle={{backgroundColor:"rgba(20, 28, 45, .91)",border:"1px solid rgba(150, 165, 195, .32)",borderRadius:10,boxShadow:"0 6px 18px #0004",backdropFilter:"blur(6px)",color:"#e8ecf5"}} labelStyle={{color:"#e8ecf5"}} formatter={v=>pretty(v)}/></PieChart></ResponsiveContainer></div><div className="legend">{categoryData.map(x=><div key={x.name}><span className="dot" style={{background:x.color}}/>{x.name}<b>{pretty(x.value)}</b></div>)}</div></>:<div className="empty">该日期暂无数据</div>}</section></div><div className="grid routine-grid"><RoutineTrend type="sleep" records={statisticsRecords} categories={categories} date={date} settings={preferences.routine} onSettingsChange={saveRoutineSettings}/><RoutineTrend type="work" records={statisticsRecords} categories={categories} goals={goals} date={date} settings={preferences.routine} onSettingsChange={saveRoutineSettings}/>
    {durationCategories.map(category=><CategoryDurationTrend key={category.id} category={category} records={statisticsRecords}
      categories={categories} date={date} segmentsForDay={segmentsForDay}/>)}
   </div><ProjectStats records={chartRecords} categories={chartCategories} projects={projects} date={date}/>
  </StatisticsViews>}
  {tab==='project-planning'&&<IncrementalActivities activityPlan={activityPlan} initialProjectId={selectedPlanningProject} creating={showProjectCreate} onCreatingChange={setShowProjectCreate} onOpenDaily={()=>{setShowProjectCreate(false);setDate(today);setTab('planlog')}}/>}
  {(tab==='planlog'||tab==='history')&&<div role="tabpanel" id="planning-history-panel" aria-labelledby="planning-history-tab" hidden={tab!=='history'}>
  {tab==='history'&&<HistoryCalendar onViewChange={setHistoryView} date={date} today={today} pomodorosByDate={pomodoroHistory?.byDate} onDateChange={setDate} events={preferences.calendarEvents} onEventsChange={saveCalendarEvents} plans={preferences.plans} records={records} categories={categories} projects={projects} deliverables={deliverables} planningProjects={preferences.activityPlanning?.incrementalActivities}
    onOpenPlanningProject={id=>{setSelectedPlanningProject(id);setShowProjectCreate(false);setTab('project-planning')}} onPlansChange={savePlans}><section className="card"><div className="card-title history-list-title"><h2>{date} · 活动清单</h2><div className="backup-actions"><button className="secondary" onClick={()=>{setShowImport(true);setImportData(null);setRestoreSettings(false);setImportChoices({});setImportError('');setImportMessage('')}}>导入 JSON</button><button className="secondary" onClick={exportJSON}><Download size={16}/> 导出全部 JSON</button></div></div>{recordsView}<div className="actions"><button type="button" className="guide-link clear-records-link" disabled={!records.length} onClick={clearAllRecords}>清除所有记录</button></div></section></HistoryCalendar>}
  </div>}
  {importMessage&&<p className="import-message" role="status">{importMessage}</p>}
  <footer>Time Recording · Local-first · 本地保存，可启用加密云同步</footer></main>
  {showProjects&&<ProjectManager projects={projects} deliverables={deliverables} records={records} onSave={saveProjects} onClose={()=>setShowProjects(false)}/>}
  {showCategories&&<CategoryManager categories={categories} records={records} onSave={saveCategories} onClose={()=>setShowCategories(false)}/>}
  {showImport&&<div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="modal-header"><h2 id="import-title">导入 JSON 备份</h2><button className="close" aria-label="关闭导入" disabled={importBusy} onClick={()=>setShowImport(false)}>✕</button></div><p className="import-help">按记录 ID 合并。相同 ID 且内容一致时跳过；内容不同时可逐条选择版本，默认保留当前记录。备份内重复 ID 保留第一条。确认前不会修改数据；本次合并不会删除记录。</p><label className="backup-file">选择 JSON 备份文件<input type="file" accept=".json,application/json" disabled={importBusy} onChange={readBackup}/></label>{importBusy&&<p role="status">正在校验…</p>}{importError&&<p className="form-error" role="alert">{importError}</p>}{importData&&importPlan&&<div className="import-preview"><p>文件：{importData.name}</p><p>校验通过：{importData.records.length} 条记录{importData.deliverables.length?`、${importData.deliverables.length} 个交付项`:''}</p>{importData.settings&&<section className="settings-restore"><p>完整备份还包含 {Object.keys(importData.settings.goals).length} 天目标、{importData.settings.rewards.wishlist.length} 个心愿、{importData.settings.rewards.redemptions.length} 条兑换及 {importData.settings.rewards.restDays.length} 个休息日{importData.settings.todos?`、${Object.values(importData.settings.todos).reduce((n,items)=>n+items.length,0)} 条待办`:""}。</p><label><input type="checkbox" checked={restoreSettings} onChange={e=>setRestoreSettings(e.target.checked)}/>同时恢复目标、奖励、待办与个性化设置（覆盖当前目标、心愿、兑换、休息日及备份中的分类、项目和待办）</label><p className="import-help">默认合并记录和交付项，保留同 ID 的当前交付项。勾选后，同 ID 的交付项及奖励设置以备份为准。建议先导出当前完整备份。</p></section>}<p>当前已有：{records.length} 条 · 将新增：{importPlan.additions.length} 条 · 相同内容跳过：{importPlan.duplicates} 条 · 内容冲突：{importPlan.conflicts.length} 条 · 将更新：{importPlan.updates.length} 条</p>{importPlan.fileDuplicates>0&&<p>备份内重复 ID：{importPlan.fileDuplicates} 条，保留第一条。</p>}{importPlan.conflicts.length>0&&<section className="import-conflicts"><h3>选择冲突记录的版本</h3><p>备份没有可靠的修改时间，请核对后选择。</p><div className="backup-actions"><button className="secondary" onClick={()=>setImportChoices(Object.fromEntries(importPlan.conflicts.map(c=>[c.current.id,'incoming'])))}>全部使用备份版本</button><button className="secondary" onClick={()=>setImportChoices({})}>全部保留当前版本</button></div>{importPlan.conflicts.map(({current,incoming})=><div className="import-conflict" key={current.id}><strong>{current.title}</strong><p>当前：{current.date} {current.start}–{current.end} · {current.title} · {current.category}{current.project?` · ${current.project}`:''}{current.deliverableId?` · 交付项：${deliverableById.get(current.deliverableId)?.name||current.deliverableId}`:''}{current.coreMinutes!=null?` · 核心 ${current.coreMinutes} 分钟`:''}{current.note?` · 备注：${current.note}`:''}</p><p>备份：{incoming.date} {incoming.start}–{incoming.end} · {incoming.title} · {incoming.category}{incoming.project?` · ${incoming.project}`:''}{incoming.deliverableId?` · 交付项：${importData.deliverables.find(d=>d.id===incoming.deliverableId)?.name||incoming.deliverableId}`:''}{incoming.coreMinutes!=null?` · 核心 ${incoming.coreMinutes} 分钟`:''}{incoming.note?` · 备注：${incoming.note}`:''}</p><label>恢复版本<select aria-label={`恢复版本 ${current.id}`} value={importChoices[current.id]||'current'} onChange={e=>setImportChoices(old=>({...old,[current.id]:e.target.value}))}><option value="current">保留当前版本</option><option value="incoming">使用备份版本</option></select></label></div>)}</section>}{importPlan.overlaps&&<p className="import-warning">合并后的记录存在时间重叠。恢复会保留这些记录，请在恢复后检查时间轴。</p>}{!importPlan.additions.length&&!importPlan.updates.length&&<p>当前选择没有需要新增或更新的记录。</p>}</div>}<div className="actions"><button className="secondary" disabled={importBusy} onClick={()=>setShowImport(false)}>取消</button><button className="primary" disabled={importBusy||!canRestore} onClick={restoreBackup}>确认恢复</button></div></section></div>}
  {showForm&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setShowForm(false)}}>{recordEditor}</div>}</div>
}
export default App
