import {useMemo,useState} from 'react'
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {ChevronDown} from 'lucide-react'
import {categoryTrendTotals,trendDays} from './categoryTrend.js'

const hourNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2})

export function CategoryDurationPicker({categories,selected,onChange}){
 const [error,setError]=useState('')
 const ids=selected.map(category=>category.id)

 return <details className="trend-category-picker category-duration-picker">
  <summary>显示用时图（{ids.length}）<ChevronDown size={14}/></summary>
  <div className="trend-category-menu">
   {categories.map(category=><label key={category.id}>
    <input type="checkbox" checked={ids.includes(category.id)} aria-label={`显示${category.name}用时图`}
     onChange={event=>{
      const next=event.target.checked?[...ids,category.id]:ids.filter(id=>id!==category.id)
      try{onChange(next);setError('')}
      catch{setError('无法保存用时图设置，请检查浏览器存储后重试。')}
     }}/>
    <span className="dot" style={{background:category.color}}/>{category.name}
   </label>)}
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </details>
}

export default function CategoryDurationTrend({category,records,categories,date,segmentsForDay}){
 const [period,setPeriod]=useState('week')
 const [unit,setUnit]=useState('minutes')
 const hours=unit==='hours'
 const formatValue=minutes=>hours?hourNumber.format(minutes/60):String(minutes)
 const title=`${category.name}时长`
 const days=useMemo(()=>trendDays(date,period),[date,period])
 const data=useMemo(()=>days.map(day=>({
  date:day,
  minutes:categoryTrendTotals(segmentsForDay(records,day,categories),categories)[category.id]||0,
 })),[records,category.id,days,categories,segmentsForDay])

 return <section className="card category-duration-trend" aria-label={title}>
  <div className="card-title">
   <h2>{title}</h2>
   <select className="category-duration-unit" aria-label={`${title}显示单位`} value={unit}
    onChange={event=>setUnit(event.target.value)}>
    <option value="minutes">分钟</option>
    <option value="hours">小时</option>
   </select>
  </div>
  <div className="trend-controls">
   <div className="trend-period" role="group" aria-label={`${title}统计范围`}>
    <button type="button" className="secondary" aria-pressed={period==='week'} onClick={()=>setPeriod('week')}>近 7 天</button>
    <button type="button" className="secondary" aria-pressed={period==='month'} onClick={()=>setPeriod('month')}>月分布</button>
   </div>
  </div>
  <p className="trend-range">{days[0]} 至 {days.at(-1)}</p>
  {data.some(day=>day.minutes>0)?<div className="trend-chart">
   <ResponsiveContainer width="100%" height={300}>
    <BarChart data={data} margin={{top:12,right:15,left:0,bottom:4}}>
     <CartesianGrid stroke="#263044" vertical={false}/>
     <XAxis dataKey="date" stroke="#8f9ab0" tick={{fontSize:11}} minTickGap={18} interval="preserveStartEnd"
      tickFormatter={day=>period==='month'?String(Number(day.slice(8))):`${Number(day.slice(5,7))}/${Number(day.slice(8))}`}/>
     <YAxis stroke="#8f9ab0" tick={{fontSize:11}} domain={[0,'auto']} allowDecimals={false} width={42} tickFormatter={formatValue}/>
     <Tooltip cursor={{fill:'rgba(167,139,250,.08)'}}
      contentStyle={{backgroundColor:'rgba(20,28,45,.91)',border:'1px solid rgba(150,165,195,.32)',borderRadius:10,color:'#e8ecf5',fontSize:12}}
      labelStyle={{color:'#e8ecf5'}} formatter={minutes=>`${formatValue(minutes)} ${hours?'小时':'分钟'}`}/>
     <Bar dataKey="minutes" name={title} fill={category.color} fillOpacity={0.65}
      radius={[4,4,0,0]} maxBarSize={36} isAnimationActive={false}/>
    </BarChart>
   </ResponsiveContainer>
  </div>:<div className="empty">该范围暂无「{category.name}」记录。</div>}
 </section>
}
