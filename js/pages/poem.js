import {loadPoem} from '../core/data.js'
import {compare} from '../core/recite.js'

let disposeSpeech
let flushNote
window.addEventListener('pagehide', () => flushNote?.())

export async function renderPoem(ui) {
  flushNote?.()
  flushNote = undefined
  disposeSpeech?.()
  disposeSpeech = undefined
  const {params, store, panel, text, escape, formString, status, link} = ui
  const id = String(params.get('id') || '').padStart(3,'0')
  const poem = await loadPoem(id)
  const record = store.getRecord(id)
  const mode = params.get('mode') === 'recite' ? 'recite' : 'read'
  const requested = params.get('ch')
  const saved = (mode === 'read' ? record.pos : record.practicePos ?? record.pos) || 0
  const chapterNo = requested !== null && /^\d+$/.test(requested) && poem.chapters[Number(requested)] ? Number(requested) : saved
  const chapter = poem.chapters[chapterNo] || poem.chapters[0]
  const n = chapter.index
  const prefs = store.data.prefs
  const gloss = poem.glossaryIds || []
  const $ = selector => document.querySelector(selector)
  const content = (heading, value) => ui.hasText(value) ? `<h4>${heading}</h4><p>${text(value)}</p>` : ''
  const chapterLinks = poem.chapters.map((_,i) => `<a href="${link(id,i,mode)}" ${i===n?'aria-current="page"':''}>第 ${i+1} 章</a>`).join('')
  const noteLinks = (chapter.notes || []).map(note=>`<li><strong>${text(note.word)}</strong> ${escape(note.pinyin||'')}　${text(note.meaning)}</li>`).join('')
  const classicalSources = {maoZhuan:'毛传',zhengJian:'郑笺',zhuXi:'朱熹《诗经集传》',v1Summary:'第一版古注节意'}
  function citedNote(label, note, source) {
    if (!ui.hasText(note)) return ''
    const url = source?.url || source
    const citation = /^https:\/\//.test(url || '') ? ` <small><a href="${escape(url)}">查看出处</a></small>` : ''
    return `<section><h4>${escape(label)}${citation}</h4><p>${text(note)}</p></section>`
  }
  const classical = Object.entries(chapter.classicalNotes || {}).map(([key,note]) => {
    const source = chapter.classicalSources?.[key]
    return citedNote(source?.label || classicalSources[key] || '古注', note, source)
  }).join('')
  const preface = citedNote('毛诗序', poem.prefaces?.maoXu, poem.sourceNotes?.maoXu)
  const sourceUrl = /^https:\/\//.test(poem.source?.url || '') ? escape(poem.source.url) : 'about.html'
  panel(text(poem.title),`<p class="meta">${escape(poem.category)} · ${escape(poem.section)} · 共 ${poem.chapters.length} 章</p>
    <p class="content-badge">${ui.badge(poem)}</p><div class="toc" aria-label="章节">${chapterLinks}</div>
    <div class="actions sticky chapter-controls">
      <a class="primary" href="${link(id,n,mode==='read'?'recite':'read')}">${mode==='read'?'背诵练习':'返回阅读'}</a>
      <button id="add-review">加入复习</button><button id="favorite">${record.star?'取消收藏':'收藏'}</button>
      ${mode==='read'?'<button id="pinyin">拼音</button><button id="vertical">横竖排</button><label>字号 <select id="font"><option value="sm">小</option><option value="md">中</option><option value="lg">大</option><option value="xl">特大</option></select></label>':''}
    </div>
    <section class="chapter v2-chapter"><div>
    <h2>第 ${n+1} 章</h2>
    ${mode==='read'?'<div id="speech"></div><div id="verse" class="poem v2-verse"></div>':'<div id="recite"></div>'}
    </div>
    ${mode==='read'?`<aside><details open><summary>译文与字词</summary>${content('逐章今译',chapter.translation)}${content('原有字词注',chapter.legacyNotes)}${noteLinks?'<ul>'+noteLinks+'</ul>':''}${!ui.hasText(chapter.translation)&&!noteLinks&&!ui.hasText(chapter.legacyNotes)?'<p>本章译注待整理。</p>':''}</details>
    <details><summary>古代注疏</summary>${preface}${classical||'<p>本章古注待整理。</p>'}</details></aside>`:''}</section>
    ${mode==='read'?`<details><summary>背景与赏析</summary>${content('背景',poem.background)}${content('赏析',poem.appreciation)}${content('异说与训诂',poem.variantNotes)}${!ui.hasText(poem.background)&&!ui.hasText(poem.appreciation)?'<p>本篇背景与赏析待整理。</p>':''}</details>
    ${gloss.length?'<a href="glossary.html?poem='+id+'">查阅本篇名物 ›</a>':''}
    <p><a href="${sourceUrl}">查阅原文底本</a></p><label for="note">学习笔记</label><textarea id="note" maxlength="20000"></textarea>`:''}
    <label>掌握程度 <select id="progress">${['未学习','学习中','已掌握'].map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>
    <dialog id="word-note"><div></div><form method="dialog"><button>关闭</button></form></dialog>`)
  $('#progress').value = record.state
  $('#progress').onchange = event => store.updateRecord(id,{state:Number(event.target.value)})
  $('#favorite').onclick = async () => {
    const star = !store.getRecord(id).star
    await store.updateRecord(id,{star})
    $('#favorite').textContent = star?'取消收藏':'收藏'
  }
  $('#add-review').onclick = async () => {
    await store.addReview(id,n)
    status('第 '+(n+1)+' 章已加入复习')
  }
  function verse() {
    const root = $('#verse')
    root.classList.toggle('vertical',store.data.prefs.vertical)
    root.replaceChildren()
    const usedNotes = chapter.notes || []
    chapter.lines.forEach((line,i) => {
      const row = document.createElement('div')
      row.className = 'verse'
      const chars = [...formString(line)]
      const notes = new Map(usedNotes.filter(note=>note.lineIndex===i).map(note=>[note.start,note]))
      for (let j=0;j<chars.length;) {
        const note = notes.get(j)
        const end = note ? j+note.length : j+1
        const target = note ? document.createElement('button') : row
        if (note) {
          target.className = 'term'
          target.type = 'button'
          target.onclick = () => {
            const dialog = $('#word-note')
            $('dialog div').textContent = formString(note.word)+' '+(note.pinyin||'')+'　'+formString(note.meaning)
            dialog.showModal()
          }
        }
        for (;j<end&&j<chars.length;j++) {
          const sound = line.pinyin?.[j]
          if (store.data.prefs.showPinyin && sound) {
            const ruby = document.createElement('ruby')
            const rt = document.createElement('rt')
            rt.textContent = sound
            ruby.append(chars[j],rt)
            target.append(ruby)
          } else target.append(chars[j])
        }
        if (note) row.append(target)
      }
      root.append(row)
    })
    $('#pinyin').setAttribute('aria-pressed',store.data.prefs.showPinyin)
    $('#vertical').setAttribute('aria-pressed',store.data.prefs.vertical)
  }
  if (mode==='read') {
    await store.updateRecord(id,{pos:n, updatedAt:Date.now(), ...(!record.state&&!record.updatedAt?{state:1}:{})})
    $('#progress').value = store.getRecord(id).state
    const note = $('#note')
    let baseNote = record.note
    note.value = baseNote
    // Debounce writes so each keystroke does not serialize the whole store.
    let noteTimer
    const saveNote = () => {
      clearTimeout(noteTimer)
      const value = note.value
      if (baseNote === value) return
      store.updateRecord(id,{note:value},{baseNote})
      baseNote = value
    }
    note.oninput = () => { clearTimeout(noteTimer); noteTimer = setTimeout(saveNote, 400) }
    note.onblur = saveNote
    flushNote = saveNote
    $('#pinyin').onclick = async () => {await store.setPrefs({showPinyin:!store.data.prefs.showPinyin});verse()}
    $('#vertical').onclick = async () => {await store.setPrefs({vertical:!store.data.prefs.vertical});verse()}
    $('#font').value = prefs.fontSize
    $('#font').onchange = event => store.setPrefs({fontSize:event.target.value})
    verse()
    speech(chapter.lines.map(formString),status)
  } else {
    await store.updateRecord(id,{practicePos:n})
    practice(chapter,ui)
  }
}

function practice(chapter,ui) {
  const root = document.querySelector('#recite')
  const lines = chapter.lines.map(ui.formString)
  const modes = ['口头背诵','填空','默写']
  let mode = 0, shown = 0, hint = true
  function paint() {
    root.innerHTML = '<div class="actions">'+modes.map((m,i)=>`<button data-mode="${i}" aria-pressed="${mode===i}">${m}</button>`).join('')+'</div>'
    root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = Number(b.dataset.mode); paint() })
    const box = document.createElement('div')
    root.append(box)
    if (mode===0) {
      box.innerHTML = `<div class="poem">${lines.map((line,i)=>i<shown?ui.escape(line):ui.escape(hint?[...line][0]:'')+' · · ·').join('<br>')}</div>
      <div class="actions"><button id="next-line" ${shown===lines.length?'disabled':''}>揭晓下一句</button><button id="hint">${hint?'全文遮挡':'句首提示'}</button><button id="restart">重新练习</button></div>`
      box.querySelector('#next-line').onclick = () => { shown++; paint(); (root.querySelector('#next-line:enabled')||root.querySelector('#restart')).focus() }
      box.querySelector('#hint').onclick = () => { hint=!hint; paint(); root.querySelector('#hint').focus() }
      box.querySelector('#restart').onclick = () => { shown=0; paint(); root.querySelector('#restart').focus() }
    }
    if (mode===1) {
      const gaps = []
      const blanks = chapter.lines.map(line => {
        const chars = [...ui.formString(line)]
        const j = chars.findIndex((char,i) => i>0 && /\p{Script=Han}/u.test(char))
        if (j<0) return ui.escape(chars.join(''))
        const i = gaps.push([[...line.s][j],[...line.t][j],chars[j]])-1
        return ui.escape(chars.slice(0,j).join(''))+
          `<input maxlength="2" size="1" data-gap="${i}" aria-label="第 ${i+1} 个空">`+ui.escape(chars.slice(j+1).join(''))
      })
      box.innerHTML = '<div class="poem">'+blanks.join('<br>')+'</div><button id="check-gaps" class="primary">核对填空</button><p id="gap-result" aria-live="polite"></p>'
      box.querySelector('#check-gaps').onclick = () => {
        const misses = [...box.querySelectorAll('[data-gap]')].flatMap((input,i) =>
          gaps[i].slice(0,2).includes(input.value.trim()) ? [] : ['第 '+(i+1)+' 空 '+gaps[i][2]])
        box.querySelector('#gap-result').textContent = misses.length ? misses.join('；') : '全部正确'
      }
    }
    if (mode===2) {
      box.innerHTML = '<textarea id="answer" maxlength="4000" aria-label="默写内容" placeholder="写出本章原文，核对时自动忽略标点和空白"></textarea><button id="check-writing" class="primary">核对原文</button><div id="diff" aria-live="polite"></div>'
      box.querySelector('#check-writing').onclick = () => {
        const results = compare(chapter.lines.map(l=>l.s).join(''),chapter.lines.map(l=>l.t).join(''),box.querySelector('textarea').value)
        const diff = box.querySelector('#diff')
        diff.textContent = results.some(r=>r.type) ? '核对结果　' : '全部正确　'
        for(const result of results) {
          const node = document.createElement(result.type?'mark':'span')
          node.textContent = result.type ? '【'+result.type+' '+result.text+'】' : result.text
          diff.append(node)
        }
      }
    }
  }
  paint()
}

function speech(lines,status) {
  const root = document.querySelector('#speech')
  if(!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    root.textContent = '当前浏览器不支持语音朗读。'
    return
  }
  const synth = window.speechSynthesis
  root.className = 'tools-row'
  root.innerHTML = '<button id="play">朗读</button><button id="stop-speech">停止</button><label>语音 <select id="voice"></select></label><label>语速 <select id="speed"><option>0.75</option><option selected>1</option><option>1.25</option></select></label>'
  const voice = root.querySelector('#voice')
  let voices = []
  function listVoices() {
    const chosen = voice.value
    voices = synth.getVoices().filter(v=>v.lang.toLowerCase().startsWith('zh')).sort((a,b)=>Number(b.localService)-Number(a.localService))
    voice.replaceChildren(new Option('系统默认',''),...voices.map(v=>new Option(v.name+(v.localService?' · 本机':''),v.voiceURI)))
    voice.value = voices.some(v=>v.voiceURI===chosen)?chosen:voices[0]?.voiceURI||''
  }
  listVoices()
  synth.addEventListener('voiceschanged',listVoices)
  let current = null
  const play = root.querySelector('#play')
  const stop = () => {
    current = null
    synth.cancel()
    document.querySelector('.spoken')?.classList.remove('spoken')
    play.textContent = '朗读'
  }
  function speak(i) {
    if(i===lines.length) { stop();return }
    const line = document.querySelectorAll('#verse > .verse')[i]
    document.querySelector('.spoken')?.classList.remove('spoken')
    line?.classList.add('spoken')
    line?.scrollIntoView({block:'nearest',inline:'nearest'})
    const utterance = new SpeechSynthesisUtterance(lines[i])
    utterance.voice = voices.find(v=>v.voiceURI===voice.value) || null
    utterance.lang = utterance.voice?.lang || 'zh-CN'
    utterance.rate = Number(root.querySelector('#speed').value)
    current = utterance
    utterance.onend = () => { if(current===utterance)speak(i+1) }
    utterance.onerror = () => { if(current===utterance){stop();status('朗读失败，请检查系统中文语音。')} }
    synth.speak(utterance)
  }
  play.onclick = () => {
    if (current && synth.paused) {synth.resume();play.textContent='暂停'}
    else if (current) {synth.pause();play.textContent='继续'}
    else {play.textContent='暂停';speak(0)}
  }
  root.querySelector('#stop-speech').onclick = stop
  disposeSpeech = () => {
    stop()
    synth.removeEventListener('voiceschanged',listVoices)
    window.removeEventListener('pagehide',disposeSpeech)
  }
  window.addEventListener('pagehide',disposeSpeech,{once:true})
}
