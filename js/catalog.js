const pageSize=12
const sections=['全部','国风','小雅','大雅','颂'], states=['未学习','学习中','已掌握']
let filters={},page=0
const excerpt=s=>lines(s)[0].replace(/，$/,'。')
function catalog(){
 const deep=route==='deep'
 main.innerHTML=`<section class="hero"><div class="wrap"><h1>${deep?'精选精读':'诗经全览'}<i>詩經</i></h1>
 <p>${deep?'十篇细读，循章入境。':'诗三百，一言以蔽之，曰「思无邪」。'}</p>
 <label class="search">${icon('search')}<input type="search" id="query" placeholder="搜索篇名、诗句…" aria-label="搜索篇名、诗句"></label></div></section>
 <div class="wrap"><div class="tabs" id="tabs"></div><div id="tools"></div><div id="results"></div></div>`
 $('#query').value=filters.q||''
 $('#query').oninput=e=>{filters.q=e.target.value;page=0;results()}
 $('#tabs').onclick=e=>{const el=e.target.closest('[data-group]');if(el)group(el.dataset.group)}
 $('#tools').onchange=e=>{filters[e.target.dataset.filter]=e.target.value;page=0;results()}
 $('#results').onclick=e=>{const el=e.target.closest('[data-flip]');if(el)flip(+el.dataset.flip)}
 controls()
}
function pool(){return book.filter(p=>route!=='deep'||study[p.id])}
function controls(){
 const all=pool(),g=filters.group||'全部'
 $('#tabs').innerHTML=sections.map(x=>`<button class="${g===x?'on':''}" data-group="${x}">${x}<small>${all.filter(p=>x==='全部'||p.group===x).length}</small></button>`).join('')
 function select(k,label,values){
 return `<select aria-label="${label}" data-filter="${k}"><option value="">全部${label}</option>${[...new Set(values)].map(x=>`<option ${filters[k]===x?'selected':''}>${x}</option>`).join('')}</select>`
 }
 $('#tools').innerHTML=select('section','分卷',all.filter(p=>g==='全部'||p.group===g).map(p=>p.section))+select('theme','主题',all.flatMap(p=>p.themes))+select('image','意象',Object.keys(images))+'<span id="count"></span>'
 results()
}
function group(g){filters.group=g;filters.section='';page=0;controls()}
function results(){
 const {group:g,section,theme,image,q}=filters,query=normalize(q||'')
 const list=pool().filter(p=>(!g||g==='全部'||p.group===g)&&(!section||section===p.section)&&(!theme||p.themes.includes(theme))&&(!image||p.hits[image])&&(!query||p.index.some(s=>s.includes(query))))
 $('#count').textContent='共 '+list.length+' 篇'
 const pages=Math.ceil(list.length/pageSize)
 $('#results').replaceChildren(cards(list.slice(page*pageSize,(page+1)*pageSize),query,image))
 $('#results').insertAdjacentHTML('beforeend',
 (pages>1?`<div class="pager"><button ${page?'':'disabled'} data-flip="-1">上一页</button>　${page+1} / ${pages}　<button ${page+1===pages?'disabled':''} data-flip="1">下一页</button></div>`:'')+
 (route==='home'&&(!g||['全部','小雅'].includes(g))?`<details><summary>小雅 · 六笙诗（有目无辞）</summary>南陔　白华　华黍　由庚　崇丘　由仪<p>仅存篇名，不计入学习进度。</p></details>`:''))
}
function flip(n){page+=n;results();$('#tabs').scrollIntoView()}
function cards(list,q='',img=''){
 const grid=document.createElement(list.length?'div':'p')
 grid.className=list.length?'grid':'empty'
 if(!list.length)grid.textContent='暂无篇目'
 for(const p of list){
 const r=getRecord(p.id),a=chapters(p)
 let quote=excerpt(a[0])
 if(img)quote=a[p.hits[img][0]].split(/[。？！]/)[p.hits[img][1]]
 else if(q){const i=p.s.findIndex((s,j)=>normalize(s).includes(q)||normalize(p.t[j]).includes(q));if(i>=0){const k=Math.max(normalize(p.s[i]).indexOf(q),normalize(p.t[i]).indexOf(q));const start=k>6?Math.max(0,[...a[i]].findIndex((_,j)=>normalize([...a[i]].slice(0,j).join('')).length>=k)-2):0;quote=(start?'…':'')+[...a[i]].slice(start).join('')}}
 const card=$('#poem-card').content.firstElementChild.cloneNode(true)
 card.querySelector('a').href='#read/'+p.id
 card.querySelector('.meta').textContent=`${String(p.id).padStart(3,'0')}　${p.group} · ${p.section}`
 const heading=card.querySelector('h2'),tags=card.querySelector('.tags')
 heading.textContent=title(p)
 if(study[p.id])heading.append(Object.assign(document.createElement('em'),{textContent:'精读'}))
 card.querySelector('.quote').textContent=quote
 for(const textContent of p.themes)tags.append(Object.assign(document.createElement('span'),{textContent}))
 tags.append(Object.assign(document.createElement('small'),{className:'s'+r.state,textContent:states[r.state]}))
 card.insertAdjacentHTML('beforeend',star(p.id))
 grid.append(card)
 }
 return grid
}
let shelf='最近阅读'
function mine(){
 const count=n=>book.filter(p=>getRecord(p.id).state===n).length
 const list=book.filter(p=>{const r=getRecord(p.id);return shelf==='最近阅读'?r.time:shelf==='我的收藏'?r.star:shelf==='学习笔记'?r.note:r.state===states.indexOf(shelf)}).sort((a,b)=>getRecord(b.id).time-getRecord(a.id).time)
 main.innerHTML=`<div class="wrap panel"><h1>我的学习</h1><p>已掌握 ${count(2)} / ${book.length}　·　学习中 ${count(1)}　·　未学习 ${count(0)}</p><progress max="${book.length}" value="${count(2)}"></progress>
 <div class="actions"><button id="backup">导出备份</button><button id="import">导入备份</button><input hidden type="file" accept=".json" id="file"></div>
 <div class="tabs">${['最近阅读','我的收藏','学习笔记',...states].map(x=>`<button class="${shelf===x?'on':''}" data-shelf="${x}">${x}</button>`).join('')}</div><div id="shelfList"></div></div>`
 $('#shelfList').replaceWith(cards(list))
 $('#backup').onclick=backup
 $('#import').onclick=()=>$('#file').click()
 $('#file').onchange=e=>{restore(e.target.files[0]);e.target.value=''}
 $('.actions').after(recoveryMenu())
 $('.tabs').onclick=e=>{const el=e.target.closest('[data-shelf]');if(el){shelf=el.dataset.shelf;mine()}}
}
