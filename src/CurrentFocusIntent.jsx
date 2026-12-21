export default function CurrentFocusIntent({intent,categories}){
 const category=categories.find(item=>item.id===intent.categoryId)
 return <div className="focus-current-intent" role="status">
  <div className="focus-current-intent-meta"><span>{intent.status}</span><span className="focus-current-intent-elapsed" title={`${intent.time} 开始`}>已专注 {intent.elapsedMinutes} 分钟</span></div>
  <div className="focus-current-intent-main"><span className="focus-intent-category-dot" style={{backgroundColor:category?.color??'#64748b'}} title={category?.name??'未分类'} aria-hidden="true"/><span>{intent.goal}</span></div>
 </div>
}
