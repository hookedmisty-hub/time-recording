import {Pencil} from 'lucide-react'
import {moodEmoji,POMODORO_STATE_LEVELS} from './pomodoro.js'

export const focusStateMetrics=[
 {key:'energy',label:'身心电量',icon:'🔋',descriptions:[
  '极度疲惫，无法处理信息',
  '身体沉重，极度困倦',
  '身体乏力，注意力涣散',
  '略显沉重，思维迟缓',
  '轻微疲惫，注意力一般',
  '身体正常，思维清晰',
  '状态良好，容易专注',
  '精力充足，思维活跃',
  '身体轻快，思维敏捷',
  '活力满满，头脑敏锐',
 ]},
 {key:'mood',label:'愉悦值',icon:'😊',descriptions:[
  '感到明显的不愉快',
  '感到一些不愉快',
  '没有愉悦感',
  '刚能觉察一丝愉悦',
  '有一点愉悦感',
  '有一些愉悦感',
  '愉悦感比较明显',
  '愉悦感很明显',
  '愉悦感强烈',
  '愉悦感非常强烈',
 ]},
]

export function FocusRatingLevels({metric,value,onChange}){
 const {key,label,descriptions}=metric
 return <div className="pomodoro-state-levels" role="group" aria-label={label}>
  {descriptions.map((description,index)=>{
   const level=index+1
   return <button key={level} type="button" aria-label={`${label} ${level} / ${POMODORO_STATE_LEVELS}，${description}`}
    title={`${level} ${description}`} disabled={!onChange}
    aria-pressed={value===level} data-filled={level<=(value??0)}
    onClick={()=>onChange(key,level)}/>
  })}
 </div>
}


export function FocusHeaderRatings({label,value,onChange}){
 return <section className="focus-header-ratings" data-editable={Boolean(onChange)} aria-label={label}>
  <h3>{label}{onChange&&<span className="focus-rating-editable"><Pencil size={11} aria-hidden="true"/>可编辑</span>}</h3>
  {focusStateMetrics.map(metric=><div className={`focus-intent-rating is-${metric.key}`} key={metric.key}>
   <span className="focus-header-rating-icon" aria-hidden="true">{metric.key==='mood'?moodEmoji(value?.mood):metric.icon}</span>
   <FocusRatingLevels metric={metric} value={value?.[metric.key]} onChange={onChange}/>
  </div>)}
 </section>
}
