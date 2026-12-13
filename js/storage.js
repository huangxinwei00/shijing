const key='shijing-v1'
const blank=()=>({version:1,trad:false,vertical:false,items:{}})
const emptyRecord=Object.freeze({star:false,note:'',pos:0,practicePos:null,time:0,state:0})
const getRecord=id=>db.items[id]||emptyRecord
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const notices=new Set()
function warn(message){
 notices.add(message)
 const banner=document.querySelector('#warning')
 banner.textContent=[...notices].join('　')
 const dismiss=document.createElement('button')
 dismiss.textContent='　关闭提示'
 dismiss.onclick=()=>{notices.clear();banner.replaceChildren()}
 banner.append(dismiss)
}
function decode(raw){
 if(raw===null)return {data:blank(),damaged:false}
 const src=JSON.parse(raw)
 if(!object(src)||src.version!==1||!object(src.items))throw Error('无法识别记录版本或结构')
 const data=blank()
 let damaged=false
 for(const field of ['trad','vertical']){
  if(typeof src[field]==='boolean')data[field]=src[field]
  else damaged=true
 }
 for(const [id,item] of Object.entries(src.items)){
  const poem=book[Number(id)-1]
  if(!poem||String(poem.id)!==id||!object(item)){damaged=true;continue}
  const validPos=n=>Number.isInteger(n)&&n>=0&&n<poem.t.length
  const checks={star:typeof item.star==='boolean',note:typeof item.note==='string',
   pos:validPos(item.pos),practicePos:item.practicePos===null||validPos(item.practicePos),
   time:Number.isFinite(item.time)&&item.time>=0,state:[0,1,2].includes(item.state)}
  const row={...emptyRecord}
  for(const [k,valid] of Object.entries(checks)){
   if(valid)row[k]=item[k]
   else if(k!=='practicePos'||k in item)damaged=true
  }
  if(Object.keys(row).some(k=>row[k]!==emptyRecord[k]))data.items[id]=row
 }
 return {data,damaged}
}
let db=blank(),blocked=false,original=null
const pending=[]
function archive(raw,label){
 const name=`${key}-${label}-${Date.now()}-${crypto.randomUUID()}`
 localStorage.setItem(name,raw)
 if(localStorage.getItem(name)!==raw)throw Error('备份失败')
 return name
}
function loadLocal(){
 const raw=localStorage.getItem(key)
 original=raw
 const {data,damaged}=decode(raw)
 if(damaged){
  const name=archive(raw,'broken')
  warn('部分字段已修复，原始记录已保存为 '+name+'，可在「我的学习」导出。')
  localStorage.setItem(key,JSON.stringify(data))
 }
 return data
}
function protect(){
 blocked=true
 warn('本地记录不可读或无法安全写入，已暂停自动保存。请到「我的学习」导出本次记录和原始数据。')
}
// 在锁内读取最新快照，只应用此次操作涉及的字段。
function applyChange(data,change){
 if(change.replace)return structuredClone(change.replace)
 if(!change.id)Object.assign(data,change.patch)
 else data.items[change.id]={...emptyRecord,...data.items[change.id],...change.patch}
 return data
}
function locked(fn){
 // 旧浏览器仍逐字段合并，但无法保证同时写入时的互斥。
 try{if(navigator.locks)return navigator.locks.request(key,fn).catch(protect)}catch{protect()}
 return fn()
}
function commit(change){
 if(!change.replace)db=applyChange(db,change)
 pending.push(change)
 return locked(()=>{
  pending.shift()
  if(blocked&&!change.replace)return
  try{
   let current
   if(change.replace){
    const raw=localStorage.getItem(key)
    if(raw!==null)archive(raw,'before-import')
    current=blank()
   }else current=loadLocal()
   if(change.patch?.note!==undefined){
    const other=current.items[change.id]?.note||''
    if(other!==change.base&&other!==change.patch.note){
     archive(JSON.stringify(current),'conflict')
     warn('另一标签页也修改了笔记，已保留冲突前的版本，可在「我的学习」导出。')
    }
   }
   const next=applyChange(current,change)
   localStorage.setItem(key,JSON.stringify(next))
   blocked=false
   db=pending.reduce(applyChange,next)
  }catch{protect()}
 })
}
function updateRecord(id,patch,base){return commit({id,patch,base})}
function preference(patch){return commit({patch})}
function syncLocal(){
 if(blocked)return
 try{
  db=pending.reduce(applyChange,loadLocal())
  if(typeof refreshRecords==='function')refreshRecords()
 }catch{protect()}
}
try{
 original=localStorage.getItem(key)
 const initial=decode(original)
 db=initial.data
 if(initial.damaged)queueMicrotask(()=>locked(syncLocal))
}catch{
 // 无法解码时绝不以空模型覆盖原值。即使备份空间不足也保留原键。
 if(original!==null){
  try{if(!Object.keys(localStorage).some(k=>k.startsWith(key+'-broken-')&&localStorage.getItem(k)===original))archive(original,'broken')}catch{}
 }
 protect()
}
window.addEventListener('storage',event=>{
 if(event.key===key||event.key===null)locked(syncLocal)
})
function download(raw,name){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}))
 link.download=name+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
function backup(){download(JSON.stringify(db),'诗经学习记录')}
function recoveryMenu(){
 const box=document.createElement('div')
 box.className='recovery'
 function add(name,raw){
  const button=document.createElement('button')
  button.textContent='导出 '+name
  button.onclick=()=>download(raw,name)
  box.append(button)
 }
 if(blocked&&original!==null)add('原始记录',original)
 try{
  for(const name of Object.keys(localStorage).sort().reverse()){
   if(name.startsWith(key+'-'))add(name,localStorage.getItem(name))
  }
 }catch{protect()}
 return box
}
async function restore(file){
 if(!file)return
 try{
  const {data,damaged}=decode(await file.text())
  if(damaged)throw Error()
  if(!confirm('用备份替换当前全部学习记录和偏好？'))return
  await commit({replace:data})
  if(blocked)warn('导入失败，已保留原记录。')
  render()
 }catch{alert('备份格式无效，原记录已保留。')}
}
