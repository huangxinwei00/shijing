import {loadData} from '../core/data.js'
import {normalize as clean} from '../core/recite.js'

function createMatcher(index) {
  const variants = new Map()
  function root(char) {
    let found = char
    while (variants.has(found) && variants.get(found)!==found) found=variants.get(found)
    return found
  }
  function learn(pair) {
    const simple = [...clean(pair?.s)]
    const traditional = [...clean(pair?.t)]
    if (simple.length!==traditional.length) return
    for(let i=0;i<simple.length;i++){
      const s=root(simple[i]),t=root(traditional[i])
      if(s!==t)variants.set(t,s)
    }
  }
  for(const poem of index){
    learn(poem.title)
    for(const chapter of poem.chapters)learn(chapter.text)
  }
  return value => [...clean(value)].map(root).join('')
}

export async function renderSearch(ui) {
  const index = await loadData('search-index.json')
  const normalize = createMatcher(index)
  const q = ui.params.get('q') || ''
  const field = ui.params.get('field') || 'all'
  const needle = normalize(q)
  const $ = selector=>document.querySelector(selector)
  const names = {title:'篇名',text:'诗句',notes:'译注',classicalNotes:'古注'}
  ui.panel('全文检索',`<form class="tools-row" action="search.html"><label>关键词 <input id="query" name="q" type="search" maxlength="100" required value="${ui.escape(q)}"></label>
  <label>范围 <select id="field" name="field"><option value="all">全部</option>${Object.entries(names).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
  <button class="primary">搜索</button></form><div id="search-results"></div>`)
  $('#field').value = Object.hasOwn(names,field)?field:'all'
  if(!needle) return
  const matches = []
  for(const poem of index) {
    const title = ui.formString(poem.title)
    if((field==='all'||field==='title') && normalize(title).includes(needle)){
      matches.push({id:poem.id,key:'title',value:title,chapter:0})
    }
    for(const chapter of poem.chapters) {
      for(const key of ['text','notes','classicalNotes']) {
        if(field!=='all'&&field!==key) continue
        const value=ui.formString(chapter[key])
        if(normalize(value).includes(needle)) matches.push({id:poem.id,key,value,chapter:chapter.index})
      }
    }
  }
  function highlight(value) {
    const chars=[...value]
    const map=[]
    for(let i=0;i<chars.length;i++)if(normalize(chars[i]))map.push(i)
    const norm=[...normalize(value)]
    const token=[...needle]
    const startIndex=norm.findIndex((_,i)=>norm.slice(i,i+token.length).join('')===needle)
    if(startIndex<0)return ui.escape(chars.slice(0,140).join(''))
    const start=map[startIndex],end=map[startIndex+token.length-1]+1
    const left=Math.max(0,start-28),right=Math.min(chars.length,end+58)
    return (left?'…':'')+ui.escape(chars.slice(left,start).join(''))+
      '<mark>'+ui.escape(chars.slice(start,end).join(''))+'</mark>'+ui.escape(chars.slice(end,right).join(''))+(right<chars.length?'…':'')
  }
  let shown = 0
  const root=$('#search-results')
  root.innerHTML = '<p>共 '+matches.length+' 处匹配</p><ul class="result-list"></ul>'
  const list=root.querySelector('ul')
  const more=document.createElement('button')
  more.textContent='加载更多结果'
  more.className='primary'
  function append() {
    list.insertAdjacentHTML('beforeend',matches.slice(shown,shown+35).map(match=>`<li><h2><a href="${ui.link(match.id,match.chapter)}">${ui.text(ui.byId.get(match.id)?.title)} · 第 ${match.chapter+1} 章</a></h2>
      <div class="meta">${names[match.key]}</div><div>${highlight(match.value)}</div></li>`).join(''))
    shown+=35
    more.hidden=shown>=matches.length
  }
  more.onclick=append
  root.append(more)
  append()
}

export async function renderGlossary(ui) {
  const data=await loadData('glossary.json')
  const poemId=ui.params.get('poem')
  ui.panel('名物图谱',`<div class="tools-row"><label>分类 <select id="gloss-category"><option value="">全部</option>${[...new Set(data.map(term=>term.category))].map(c=>`<option>${ui.escape(c)}</option>`).join('')}</select></label>
  <label>词条 <input id="gloss-query" type="search"></label>
  ${poemId?'<a href="glossary.html">查看全书名物</a>':''}</div><div id="gloss-results"></div>`)
  const $=selector=>document.querySelector(selector)
  function show() {
    const category=$('#gloss-category').value
    const q=clean($('#gloss-query').value).toLowerCase()
    const list=data.filter(term=>(!category||term.category===category) && (!poemId||term.occurrences.some(o=>o.poemId===poemId)) &&
      (!q||[term.name?.s,term.name?.t,term.pinyin,ui.formString(term.modernName)].some(s=>clean(s).toLowerCase().includes(q))))
    $('#gloss-results').innerHTML=ui.rows(list.map(term=>`<li><h2>${ui.text(term.name)} <small class="meta">${ui.escape(term.category)}</small></h2>
    <p>${ui.escape(term.pinyin||'')}　${ui.text(term.modernName)}</p><p>${ui.text(term.summary)}</p>
    <details><summary>出现篇章（${term.occurrences.length}）</summary>
    ${term.occurrences.filter(o=>!poemId||o.poemId===poemId).map(o=>`<p><a href="${ui.link(o.poemId,o.chapterIndex)}">${ui.text(ui.byId.get(o.poemId)?.title)} · 第 ${o.chapterIndex+1} 章</a>　${ui.text(o.text||o.quote)}</p>`).join('')}</details></li>`))
  }
  $('#gloss-category').onchange=show
  $('#gloss-query').oninput=show
  show()
}
