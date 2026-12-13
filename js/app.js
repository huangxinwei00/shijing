const $=s=>document.querySelector(s),main=$('main')
let route,poemId
const chapters=p=>db.trad?p.t:p.display,title=p=>db.trad?p.source.split('_')[0]:p.name
function icon(name){
 const d={search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',star:'M5 3h14v18l-7-5-7 5z'}
 return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="${d[name]}"/></svg>`
}
function star(n){
 const on=getRecord(n).star
 return `<button class="star ${on?'marked':''}" title="${on?'取消收藏':'收藏'}" aria-pressed="${on}" data-star="${n}">${icon('star')}</button>`
}
function toggleStar(el,n){
 updateRecord(n,{star:!getRecord(n).star});el.outerHTML=star(n)
 if(route==='mine'&&shelf==='我的收藏')mine()
}
main.addEventListener('click',e=>{
 const button=e.target.closest('[data-star]')
 if(button)toggleStar(button,+button.dataset.star)
})
history.scrollRestoration='manual'
const listings=['home','deep','mine'],views=new Map()
let originList='home'
function rememberList(){
 if(listings.includes(route))views.set(route,{filters:{...filters},page,shelf,y:scrollY})
}
function refreshRecords(){
 if(!route)return
 if(listings.includes(route)){
  const y=scrollY
  if(route==='mine')mine();else results()
  scrollTo(0,y)
 }else if(route==='read'||route==='practice'){
  const row=getRecord(poemId)
  if($('.star'))$('.star').outerHTML=star(poemId)
  if($('#state'))$('#state').value=row.state
  if($('#note')&&document.activeElement!==$('#note'))setNote(row.note)
 }
}
function scriptLabel(){
 $('#script').innerHTML=db.trad?'简 / <strong>繁</strong>':'<strong>简</strong> / 繁'
}

function render(){
 let [,next,num]=location.hash.match(/^#(\w+)(?:\/(\d+))?$/)||[]
 if(!['home','deep','mine','read','practice','about'].includes(next)||(['read','practice'].includes(next)&&!book[+num-1]))next='home'
 if(next!=='practice')activeExercise=null
 rememberList()
 flushPosition()
 if(listings.includes(route)&&next==='read')originList=route
 const previous=views.get(next)
 if(listings.includes(next)){
  filters={...previous?.filters};page=previous?.page||0;shelf=previous?.shelf||'最近阅读'
 }
 const entering=next==='read'&&(route!==next||poemId!==+num)
 route=next;poemId=+num
 scriptLabel()
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+route))
 window.scrollTo(0,0)
 if(route==='mine')mine()
 else if(route==='read')reader(book[poemId-1],entering)
 else if(route==='practice')practice(book[poemId-1])
 else if(route==='about')main.innerHTML='<div class="wrap panel"><h1>版本与出处</h1><p>古诗原作属公有领域。以<a href="https://zh.wikisource.org/wiki/詩經">维基文库《诗经》</a>为主，未取得完整正文的篇目采用 <a href="https://github.com/chinese-poetry/chinese-poetry">chinese-poetry</a> 电子本。各篇末标明来源。繁简转换使用 OpenCC，古今字、异体字及分章可能因版本而异。</p><p>古注据《毛诗正义》所载序、传等节述。译文、赏析、主题为编者整理，意象依据关键词匹配，仅供检索。</p><p>维基文库贡献者 · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>，转录内容经繁简转换和分章整理，沿用相同许可。外部参考链接需联网访问。</p></div>'
 else catalog()
 if(previous)scrollTo(0,previous.y)
}
$('#script').onclick=()=>{
 preference({trad:!db.trad});scriptLabel()
 const y=scrollY
 if(route==='read')refreshReader()
 else if(route==='practice'){practice(book[poemId-1]);scrollTo(0,y)}
 else render()
}
window.onhashchange=render
render()
