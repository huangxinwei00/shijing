let mode='口头背诵',hint=true
const exercises=new Map()
let activeExercise
function practiceIndex(){return activeExercise.index}
function exercise(){
 const k=poemId+'/'+practiceIndex()
 if(!exercises.has(k))exercises.set(k,{shown:0,draft:'',checked:false})
 return exercises.get(k)
}
function practice(p){
 if(activeExercise?.id!==p.id){
  const r=getRecord(p.id)
  activeExercise={id:p.id,index:r.practicePos??r.pos}
 }
 const i=practiceIndex()
 main.innerHTML=`<div class="wrap panel"><a href="#read/${poemId}">‹ 返回阅读</a><h1>${title(p)} · 背诵练习</h1>
 <div class="actions"><select aria-label="练习章节" id="practicePos">${p.s.map((_,j)=>`<option value="${j}" ${j===i?'selected':''}>第 ${j+1} 章</option>`).join('')}</select>
 ${['口头背诵','默写练习'].map(m=>`<button class="${mode===m?'primary':''}" data-mode="${m}">${m}</button>`).join('')}</div>
 ${mode==='口头背诵'?`<div class="poem" id="oral"></div><div class="actions"><button id="hint"></button><button id="next">揭晓下一句</button><button id="restart">重新背诵</button></div>`:`<textarea id="answer" aria-label="默写内容" placeholder="默写本章，标点和空格不计…"></textarea><button class="primary" id="check">核对原文</button><div id="diff" aria-live="polite"></div>`}
 <hr>${progressMenu()}</div>`
 bindProgress()
 const state=exercise()
 $('#practicePos').onchange=e=>{activeExercise.index=+e.target.value;updateRecord(poemId,{practicePos:activeExercise.index});practice(p)}
 main.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;practice(p)})
 if($('#oral')){
  $('#hint').onclick=()=>{hint=!hint;reveal()}
  $('#next').onclick=()=>{state.shown++;reveal()}
  $('#restart').onclick=()=>{state.shown=0;reveal()}
  reveal()
 }else{
  $('#answer').value=state.draft
  $('#answer').oninput=e=>{state.draft=e.target.value;state.checked=false;$('#diff').replaceChildren()}
  $('#check').onclick=()=>{state.checked=true;check()}
  if(state.checked)check()
 }
}
function reveal(){
 const {shown}=exercise()
 const list=lines(chapters(book[poemId-1])[practiceIndex()])
 $('#oral').replaceChildren(...list.flatMap((s,i)=>[i<shown?s:(hint?[...s][0]:'')+' · · ·',document.createElement('br')]))
 $('#hint').textContent=hint?'全文遮挡':'句首提示';$('#next').disabled=shown>=list.length
}
// 编辑距离按 Unicode 码点计算，繁简只接受本位置的两种字形。
function compare(s,t,input,original=s){
 const raw=[...clean(original)],a=[...clean(s)],b=[...clean(t)],v=[...clean(input)]
 const equal=(i,j)=>a[i]===v[j]||b[i]===v[j]||raw[i]===v[j]
 const d=Array.from({length:a.length+1},()=>new Uint16Array(v.length+1))
 for(let i=0;i<=a.length;i++)for(let j=0;j<=v.length;j++){
  d[i][j]=!i?j:!j?i:equal(i-1,j-1)?d[i-1][j-1]:1+Math.min(d[i-1][j],d[i][j-1],d[i-1][j-1])
 }
 let i=a.length,j=v.length,out=[]
 while(i||j){
  if(i&&j&&equal(i-1,j-1)){out.push(['',v[--j]]);i--}
  else if(i&&j&&d[i][j]===1+d[i-1][j-1])out.push(['错',v[--j]+'→'+a[--i]])
  else if(i&&d[i][j]===1+d[i-1][j])out.push(['漏',a[--i]])
  else out.push(['多',v[--j]])
 }
 return out.reverse()
}
function check(){
 const p=book[poemId-1],i=practiceIndex(),v=$('#answer').value,target=$('#diff')
 if(v.length>10000){target.textContent='请输入单章内容（最多一万字符）';return}
 const out=compare(chapters(p)[i],db.trad?p.display[i]:p.t[i],v,p.s[i])
 target.textContent=out.some(x=>x[0])?'核对结果　':'全部正确！　'
 for(const [type,value] of out){
  const node=document.createElement(type?'mark':'span')
  node.textContent=type?'【'+type+'：'+value+'】':value
  target.append(node)
 }
}

