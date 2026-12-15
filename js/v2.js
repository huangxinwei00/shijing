import {loadData, loadPoem} from './core/data.js'
import {createStore, downloadJson} from './core/store.js'
import {applyPreferences} from './core/prefs.js'
import {isDue} from './core/sm2.js'
import {registerPwa, getOfflineStatus, downloadOfflineBook, clearOfflineBook} from './core/pwa.js'
import {renderPoem} from './pages/poem.js'
import {renderSearch, renderGlossary} from './pages/explore.js'

const main = document.querySelector('#main')
const page = document.body.dataset.page
const params = new URLSearchParams(location.search)
const $ = (selector, root = document) => root.querySelector(selector)
const all = (selector, root = document) => [...root.querySelectorAll(selector)]
const escape = text => String(text ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char])
const link = (id, chapter, mode) => 'poem.html?' + new URLSearchParams({
  id, ...(chapter == null ? {} : {ch:chapter}), ...(mode ? {mode} : {})
})
const groups = ['全部','国风','小雅','大雅','颂']
const settings = () => store.data.prefs
const formString = value => typeof value === 'string' ? value : value?.[settings().trad ? 't' : 's'] ?? value?.s ?? ''
const hasText = value => Boolean(value && (typeof value === 'string' ? value : value.s || value.t))
const text = value => escape(formString(value))
const status = message => { const node = $('#status'); if (node) node.textContent = message }
const panel = (title, content) => { main.innerHTML = '<div class="wrap panel"><h1>'+title+'</h1>'+content+'<p id="status" role="status"></p></div>' }
let catalog, store, byId, renderer, refresh
const progressNames = ['未学习','学习中','已掌握']
const dueList = () => Object.entries(store.data.srs).filter(([,r]) => isDue(r))
  .sort(([,a],[,b]) => a.due.localeCompare(b.due))
function paintPrefs() {
  const prefs = settings()
  applyPreferences(prefs)
  document.documentElement.style.setProperty('--verse-size', ({sm:'1.15rem',md:'1.42rem',lg:'1.72rem',xl:'2rem'})[prefs.fontSize] || '1.42rem')
  $('#script').textContent = prefs.trad ? '繁 / 简' : '简 / 繁'
  $('#script').setAttribute('aria-pressed', prefs.trad)
  $('#theme').textContent = prefs.dark ? '浅色' : '深色'
  $('#warning').textContent = store.message || ''
}
function control(selector, fn) {
  const button = $(selector)
  if (button) button.onclick = fn
}
function badge(poem) {
  if (poem.reviewed) return '已有精读'
  return ({draft:'AI 初稿待校对',partial:'部分译注待校对',original:'原文已收录'})[poem.contentStatus] || '原文已收录'
}
function card(poem) {
  const record = store.getRecord(poem.id)
  return `<article><a href="${link(poem.id)}"><div class="meta">${escape(poem.category)} · ${escape(poem.section)}</div>
  <h2>${text(poem.title)}</h2><div class="quote">${text(poem.firstLine)}</div>
  <div class="tags">${(poem.themes || []).slice(0,3).map(t=>'<span>'+escape(t)+'</span>').join('')}
  <small>${record.star?'已收藏 · ':''}${progressNames[record.state] || progressNames[0]}</small></div></a>
  <button class="star" title="${record.star?'取消收藏':'收藏'}" aria-pressed="${Boolean(record.star)}" data-star="${poem.id}">${record.star?'◆':'◇'}</button></article>`
}
function hookStars(root = document) {
  all('[data-star]',root).forEach(button => button.onclick = async () => {
    const id = button.dataset.star
    const star = !store.getRecord(id).star
    await store.updateRecord(id,{star})
    button.textContent = star ? '◆' : '◇'
    button.title = star ? '取消收藏' : '收藏'
    button.setAttribute('aria-pressed', star)
    refresh?.()
  })
}
const options = (values, chosen) => values.map(v => '<option'+(v===chosen?' selected':'')+'>'+escape(v)+'</option>').join('')
const rows = (list, empty='暂无结果') => list.length ? '<ul class="result-list">'+list.join('')+'</ul>' : '<p>'+empty+'</p>'
let dayOffset = 0
let filter = {group:'全部', section:'全部分卷', theme:'全部主题', focus:'全部篇目', page:0}
async function home() {
  const day = new Date()
  const rand = Math.floor(Date.UTC(day.getFullYear(),day.getMonth(),day.getDate())/86400000)
  const poem = catalog[(rand + dayOffset) % catalog.length]
  const recent = Object.entries(store.data.items).filter(([,r])=>r.updatedAt).sort(([,a],[,b])=>b.updatedAt-a.updatedAt)[0]
  main.innerHTML = `<section class="hero"><div class="wrap"><h1>诗经全览</h1>
    <form class="search" action="search.html"><input type="search" name="q" aria-label="检索篇名、诗句、译注" placeholder="检索篇名、诗句、译注…"><button type="submit">搜索</button></form>
    <div class="tools-row"><a href="${link(poem.id)}">每日一诗 · ${text(poem.title)} ›</a><button id="next-daily">换一首</button>
    <a href="review.html">今日待复习 ${dueList().length} 章 ›</a>
    ${recent ? '<a href="'+link(recent[0],recent[1].pos)+'">继续阅读 ›</a>' : ''}</div></div></section>
    <div class="wrap"><div class="tabs" id="groups">${groups.map(g => '<button data-group="'+g+'" class="'+(g===filter.group?'on':'')+'">'+g+' <small>'+catalog.filter(p=>g==='全部'||p.category===g).length+'</small></button>').join('')}</div>
    <div id="tools"></div><div id="results"></div><details><summary>六笙诗（有目无辞）</summary><p id="shengshi"></p></details></div>`
  control('#next-daily', () => { dayOffset++; home() })
  all('[data-group]').forEach(b => b.onclick = () => {filter.group=b.dataset.group; filter.section='全部分卷'; filter.page=0;home()})
  const group = catalog.filter(p=>filter.group==='全部'||p.category===filter.group)
  $('#tools').innerHTML = `<label>分卷 <select id="sections">${options(['全部分卷',...new Set(group.map(p=>p.section))],filter.section)}</select></label>
  <label>主题 <select id="themes">${options(['全部主题',...new Set(catalog.flatMap(p=>p.themes||[]))],filter.theme)}</select></label>
  <label>内容 <select id="focus">${options(['全部篇目','已有精读','已收藏'],filter.focus)}</select></label><span id="count"></span>`
  for (const [selector,key] of [['#sections','section'],['#themes','theme'],['#focus','focus']]) {
    $(selector).onchange = event => { filter[key]=event.target.value; filter.page=0; show() }
  }
  function show() {
    const list = group.filter(p=>(filter.section==='全部分卷'||p.section===filter.section)&&
      (filter.theme==='全部主题'||p.themes.includes(filter.theme))&&
      (filter.focus==='全部篇目'||(filter.focus==='已有精读'?p.reviewed:store.getRecord(p.id).star)))
    const pages = Math.ceil(list.length/12)
    filter.page = Math.min(filter.page,Math.max(0,pages-1))
    $('#count').textContent = '共 '+list.length+' 篇'
    $('#results').innerHTML = list.length ? '<div class="grid">'+list.slice(filter.page*12,filter.page*12+12).map(card).join('')+'</div>' +
      (pages>1?`<div class="pager"><button data-offset="-1" ${filter.page===0?'disabled':''}>上一页</button>
      <span>${filter.page+1} / ${pages}</span><button data-offset="1" ${filter.page+1===pages?'disabled':''}>下一页</button></div>`:'') :
      '<p class="empty">暂无符合条件的诗篇</p>'
    hookStars($('#results'))
    all('[data-offset]').forEach(b=>b.onclick=()=>{filter.page+=Number(b.dataset.offset);show();$('#groups').scrollIntoView()})
  }
  refresh = show
  show()
  const node = $('#shengshi')
  node.textContent = (await loadData('shengshi.json')).map(p=>formString(p.title)).join('　')
}
let initialReview
async function review() {
  const due = dueList()
  const fresh = due.filter(([,entry])=>entry.lastGrade==null)
  const ready = due.filter(([,entry])=>entry.lastGrade!=null)
  const queue = [...ready,...fresh]
  const key = initialReview || queue[0]?.[0]
  panel('章级复习',`<p>今日到期 ${ready.length} 章 · 新加入 ${fresh.length} 章</p>
  <div class="tools-row"><label>选诗 <select id="review-poem">${catalog.map(p=>`<option value="${p.id}">${text(p.title)} · ${escape(p.section)}</option>`).join('')}</select></label>
  <label>章节 <select id="review-chapter"></select></label><button id="schedule-chapter">加入新学队列</button></div>
  <div id="review-frame"></div><h2>今日队列</h2><div id="queue"></div>`)
  const select = $('#review-poem')
  select.value = key?.split(':')[0] || catalog[0].id
  function showChapters() {
    $('#review-chapter').innerHTML = Array.from({length:byId.get(select.value).chapterCount},(_,i)=>`<option value="${i}">第 ${i+1} 章</option>`).join('')
  }
  select.onchange = showChapters
  showChapters()
  control('#schedule-chapter',async()=>{
    const id=select.value,n=Number($('#review-chapter').value)
    await store.addReview(id,n)
    initialReview=id+':'+n
    await review()
    status('章节已加入复习计划')
  })
  $('#queue').innerHTML = rows(queue.map(([k,entry])=>{
    const [id,c]=k.split(':')
    return `<li><button data-review="${k}">${text(byId.get(id).title)} · 第 ${Number(c)+1} 章</button>
    <span class="meta">${entry.lastGrade==null?'新学':'到期 '+escape(entry.due)}</span></li>`
  }),'今天的队列为空。可选一章开始，或在阅读页加入复习。')
  all('[data-review]').forEach(button=>button.onclick=()=>{initialReview=button.dataset.review;review()})
  if(!key)return
  const [id,chapter]=key.split(':')
  const poem=await loadPoem(id)
  const entry = store.data.srs[key]
  if (!entry) return
  let revealed=false, hints=false
  const frame=$('#review-frame')
  const lines=poem.chapters[Number(chapter)].lines.map(formString)
  function paint() {
    frame.className='review-frame'
    frame.innerHTML=`<h2>${text(poem.title)} · 第 ${+chapter+1} 章</h2>
    <div class="poem">${lines.map(line=>revealed?escape(line):(hints?escape([...line][0]):'')+' · · ·').join('<br>')}</div>
    <div class="tools-row"><button id="review-hint" ${revealed?'disabled':''}>${hints?'隐藏提示':'显示句首'}</button><button id="reveal">${revealed?'重新遮挡':'翻看原文'}</button>
    <a href="${link(id,chapter,'recite')}">背诵练习 ›</a><button id="remove-review">移出复习</button></div>
    <div class="review-grade">${['忘了','模糊','记得','熟练'].map((label,i)=>`<button class="primary" data-grade="${i}" ${revealed?'':'disabled'}>${label}</button>`).join('')}</div>`
    control('#review-hint',()=>{hints=!hints;paint()})
    control('#reveal',()=>{revealed=!revealed;paint()})
    control('#remove-review',async()=>{
      await store.removeReview(id,Number(chapter));initialReview=null;await review()
    })
    all('[data-grade]').forEach(button=>button.onclick=async()=>{
      all('[data-grade]').forEach(b=>b.disabled=true)
      await store.grade(id,Number(chapter),Number(button.dataset.grade))
      initialReview=null
      await review()
      status('已评分，下次复习 '+(store.data.srs[key]?.due || '日期待更新'))
    })
  }
  paint()
}

let studyTab = '最近阅读'
async function study() {
  const entries = Object.entries(store.data.items)
  const count = state=>entries.filter(([,r])=>r.state===state).length
  const tasks = Object.values(store.data.srs)
  panel('我的学习',`<p>已掌握 ${count(2)} / 305 篇 · 学习中 ${count(1)} 篇 · 已安排复习 ${tasks.length} 章 · 今日到期 ${dueList().length} 章</p>
  <progress max="305" value="${count(2)}" aria-label="掌握篇数"></progress>
  <div class="actions"><button id="export">导出记录</button><button id="import">导入记录</button><input id="file" type="file" hidden accept=".json,application/json"></div>
  <div id="recovery"></div>
  <details><summary>整本离线使用</summary><p id="offline-status" role="status">正在检查缓存…</p>
  <progress hidden id="offline-progress" aria-label="离线下载进度"></progress>
  <div class="actions"><button id="offline-download" disabled>下载全书</button><button id="offline-clear" disabled>清除全书缓存</button></div></details>
  <div class="tabs">${['最近阅读','我的收藏','学习笔记','已掌握'].map(t=>`<button class="${studyTab===t?'on':''}" data-tab="${t}">${t}</button>`).join('')}</div><div id="shelf"></div>`)
  const list = entries.filter(([,r])=>studyTab==='我的收藏'?r.star:studyTab==='学习笔记'?r.note:studyTab==='已掌握'?r.state===2:r.updatedAt)
  list.sort(([,a],[,b]) => b.updatedAt-a.updatedAt)
  $('#shelf').innerHTML = rows(list.map(([id,r])=>`<li><h2><a href="${link(id,r.pos)}">${text(byId.get(id).title)} · 第 ${r.pos+1} 章</a></h2>
  ${studyTab==='学习笔记'?'<p class="study-note">'+escape(r.note)+'</p>':''}
  <span class="meta">${progressNames[r.state]}${r.star?' · 已收藏':''}</span></li>`))
  all('[data-tab]').forEach(button=>button.onclick=()=>{studyTab=button.dataset.tab;study()})
  control('#export',()=>downloadJson(store.exportBackup(),'诗经学习记录'))
  control('#import',()=>$('#file').click())
  $('#file').onchange=async event=>{
    const input=event.target
    const file=input.files[0]
    input.value=''
    if(!file)return
    if(!confirm('导入后将替换当前学习记录，继续吗？'))return
    try{
      await store.importBackup(await file.text())
      await study()
      status('学习记录已导入')
    }catch{status('备份无法导入，请检查文件格式和浏览器存储。')}
  }
  const backups = store.backups()
  if(backups.length){
    $('#recovery').innerHTML='<details><summary>恢复备份</summary><div class="actions">'+backups.map((b,i)=>`<button data-backup="${i}">${escape(b.name)}</button>`).join('')+'</div></details>'
    all('[data-backup]').forEach(button=>button.onclick=()=>{
      const backup=backups[Number(button.dataset.backup)]
      downloadJson(backup.raw,backup.name)
    })
  }
  setupOffline()
}

async function setupOffline() {
  const area=$('#offline-status'), download=$('#offline-download'), clear=$('#offline-clear'), bar=$('#offline-progress')
  function describe(progress) {
    area.textContent=progress.complete?'全书与索引已缓存，可以离线使用。':`已缓存 ${progress.downloaded} / ${progress.total} 项。`
  }
  async function update() {
    const progress=await getOfflineStatus()
    describe(progress)
    download.disabled=progress.complete
    clear.disabled=progress.downloaded===0
  }
  try {
    if(!await pwa)throw new Error()
    await update()
  }catch{
    area.textContent='离线缓存暂不可用。请从 HTTPS 或 localhost 打开，并检查浏览器支持。'
    return
  }
  download.onclick=async()=>{
    download.disabled=clear.disabled=true
    bar.hidden=false
    try{await downloadOfflineBook(progress=>{
      if(typeof progress==='object'){
        bar.max=progress.total || 307
        bar.value=progress.downloaded ?? progress.done ?? 0
        area.textContent=`正在缓存 ${bar.value} / ${bar.max} 项…`
      }
    });await update()}
    catch{download.disabled=clear.disabled=false;area.textContent='下载中断，可重新下载并继续补齐缓存。'}
    finally{bar.hidden=true}
  }
  clear.onclick=async()=>{
    download.disabled=clear.disabled=true
    try{await clearOfflineBook();await update()}
    catch{clear.disabled=false;area.textContent='无法清除缓存。'}
  }
}

function about() {
  panel('版本与出处',`<p>三百零五篇有辞作品按《诗经》通行目录编次，六首笙诗单列。</p>
  <p>原文主要据<a href="https://zh.wikisource.org/wiki/詩經">维基文库《诗经》</a>，《鸤鸠》采用 <a href="https://github.com/chinese-poetry/chinese-poetry">chinese-poetry 电子本</a>。分章、标点与简体经过整理，篇末可打开原文底本。</p>
  <p>注音按现代普通话展示，部分破读采用词表修订。带有待校对提示的译注供学习参考。</p>
  <p>学勘古注时请查阅标注的版本。《毛诗注疏》与《诗经集传》的电子版本可参见 <a href="https://github.com/kanripo/KR1c0004">Kanripo KR1c0004</a> 和 <a href="https://github.com/kanripo/KR1c0015">Kanripo KR1c0015</a>。</p>
  <p><a href="LICENSE">代码许可</a> · <a href="DATA_LICENSE.md">数据许可与署名</a> · <a href="offline.html">V1 本地版</a></p>`)
}

let pwa
async function start() {
  catalog = await loadData('index.json')
  byId = new Map(catalog.map(p=>[p.id,p]))
  store = await createStore(catalog)
  const ui = {params,store,panel,text,escape,formString,status,link,badge,hasText,byId,rows}
  renderer = ({index:home,poem:()=>renderPoem(ui),review,glossary:()=>renderGlossary(ui),
    search:()=>renderSearch(ui),study,about})[page]
  all('nav a').find(a=>a.getAttribute('href')===page+'.html')?.setAttribute('aria-current','page')
  store.subscribe(paintPrefs)
  control('#script', async () => {
    const old = document.activeElement
    await store.setPrefs({trad:!settings().trad})
    paintPrefs()
    await renderer()
    old?.focus()
  })
  control('#theme', async () => {await store.setPrefs({dark:!settings().dark});paintPrefs()})
  paintPrefs()
  pwa = registerPwa().catch(()=>null)
  await renderer()
}
start().catch(error => {
  console.error(error)
  panel('页面暂不可用','<p>'+escape(error.message)+'。如果正在离线浏览，请先联网下载全书，或使用 <a href="offline.html">V1 本地版</a>。</p>')
})
