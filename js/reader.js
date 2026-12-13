function progressMenu(){
 return `<label>掌握程度　<select id="state">${states.map((x,i)=>`<option value="${i}" ${getRecord(poemId).state===i?'selected':''}>${x}</option>`).join('')}</select></label>`
}
function lines(s){
 // 连用逗号的长句按两小句换行，保留原标点。
 return (s.match(/[^。！？；]+[。！？；]?[”」]?/gu)||[]).flatMap(sentence=>{
  const parts=sentence.match(/[^，]+，?/gu)||[]
  const pairs=[]
  for(let i=0;i<parts.length;i+=2)pairs.push(parts.slice(i,i+2).join(''))
  return pairs
 })
}
const source=p=>`<a target="_blank" rel="noopener" href="${p.wiki?'https://zh.wikisource.org/wiki/詩經/'+p.source:'https://github.com/chinese-poetry/chinese-poetry/blob/master/诗经/shijing.json'}">${p.wiki?'维基文库':'chinese-poetry'}《${p.name}》</a>${p.id===152?' · <a href="https://zh.wikisource.org/wiki/詩經集傳/卷之三">参校《诗经集传》卷三</a>':''}`
function bindProgress(){
 $('#state').onchange=e=>updateRecord(poemId,{state:+e.target.value})
}
let noteBase='',positionTimer,positionChange
function setNote(value){noteBase=value;$('#note').value=value}
function reader(p,entering=false){
 const r=getRecord(poemId),a=study[poemId]
 if(entering){
  const patch={time:Date.now()}
  if(!r.state&&!r.time)patch.state=1
  updateRecord(poemId,patch)
 }
 main.innerHTML=`<div class="wrap panel">
 <a href="#${originList}">‹ 返回${originList==='mine'?'我的学习':'目录'}</a>
 <div class="heading"><div class="meta">${p.group} · ${p.section}　/　共 ${p.s.length} 章</div><h1>${title(p)} ${star(poemId)}</h1><p>编者主题　${p.themes.join(' · ')}</p></div>
 <div class="actions sticky"><button id="layout">${db.vertical?'转横排':'转竖排'}</button>
 <select aria-label="跳转章节" id="jump">${p.s.map((_,i)=>`<option value="${i}">第 ${i+1} 章</option>`).join('')}</select>
 ${a?'<button id="notes">译注对照</button>':''}<a class="primary" href="#practice/${poemId}">背诵练习</a></div>
 ${chapters(p).map((c,i)=>`<section class="chapter" id="c${i}"><div><div class="meta">第 ${i+1} 章</div><div class="poem ${db.vertical?'vertical':''}">${lines(c).join('<br>')}</div></div>
 ${a?`<details><summary>译文与注疏</summary><h4>今译</h4>${a.ch[i][0]}<h4>字词与读音</h4>${a.ch[i][1]}<h4>古注节意 · ${a.ch[i][2]}</h4>${a.ch[i][3]}</details>`:''}</section>`).join('')}
 ${a?`<details><summary>背景与赏析</summary><p>${a.bg}</p><p>${a.art}</p></details><details><summary>异说与训诂</summary><p>${a.alt}</p>古注参见 <a href="https://zh.wikisource.org/wiki/毛詩正義" target="_blank">《毛诗正义》</a> 本篇，以上为节述。</details>`:''}
 <details><summary>意象与原句</summary>${Object.entries(p.hits).map(([k,[i,j]])=>`<p>${k}　${chapters(p)[i].split(/[。？！]/)[j]}</p>`).join('')||'暂无匹配'}</details>
 <p>底本　${source(p)}</p>${progressMenu()}<h3>学习笔记</h3><textarea id="note" placeholder="记录此刻的理解…" aria-label="学习笔记"></textarea>
 <div class="actions">${poemId>1?`<a href="#read/${poemId-1}">‹ 上一篇</a>`:''}${poemId<book.length?`<a href="#read/${poemId+1}">下一篇 ›</a>`:''}</div></div>`
 bindProgress()
 $('#layout').onclick=()=>{preference({vertical:!db.vertical});refreshReader()}
 if($('#notes'))$('#notes').onclick=openNotes
 $('#jump').onchange=e=>jump(+e.target.value,true)
 setNote(r.note)
 $('#note').oninput=e=>{
  const value=e.target.value
  updateRecord(poemId,{note:value},noteBase)
  noteBase=value
 }
 $('#note').onblur=()=>setNote(getRecord(poemId).note)
 $('#jump').value=r.pos
 if(r.pos)jump(r.pos)
}
function flushPosition(){
 clearTimeout(positionTimer);positionTimer=null
 if(positionChange){
  const {id,pos}=positionChange
  positionChange=null
  updateRecord(id,{pos})
 }
}
function jump(i,savePosition=false){
 if(savePosition){positionChange={id:poemId,pos:i};flushPosition()}
 $('#jump').value=i;$('#c'+i).scrollIntoView()
}
function refreshReader(){
 const open=[...main.querySelectorAll('details')].map(d=>d.open),i=+$('#jump').value,y=scrollY
 flushPosition()
 reader(book[poemId-1]);main.querySelectorAll('details').forEach((d,j)=>d.open=open[j])
 if(i||y>300)jump(i);else scrollTo(0,y)
}
function openNotes(){
 const all=main.querySelectorAll('.chapter details'),open=![...all].every(d=>d.open)
 all.forEach(d=>d.open=open);jump(+$('#jump').value)
}
window.addEventListener('scroll',()=>{
 if(route!=='read')return
 let i=0
 main.querySelectorAll('.chapter').forEach((c,j)=>{if(c.getBoundingClientRect().top<125)i=j})
 if(scrollY+innerHeight>=document.documentElement.scrollHeight-1&&scrollY>0)i=book[poemId-1].s.length-1
 if(+$('#jump').value!==i){
  $('#jump').value=i
  positionChange={id:poemId,pos:i}
  positionTimer??=setTimeout(flushPosition,250)
 }
},{passive:true})
window.addEventListener('pagehide',flushPosition)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushPosition()})
