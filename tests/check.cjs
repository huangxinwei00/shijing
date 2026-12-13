// 可选开发检查，不参与网站运行。
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const ctx=vm.createContext({})
for(const path of ['data/poems/book','data/annotations/study','data/catalog','js/recite']){
 vm.runInContext(fs.readFileSync(__dirname+'/../'+path+'.js','utf8'),ctx)
}
const {book,study,compare,clean,normalize}=vm.runInContext('({book,study,compare,clean,normalize})',ctx)
assert.equal(book.length,305)
assert.equal(new Set(book.map(p=>p.source)).size,book.length)
assert.equal(new Set(book.map(p=>clean(p.s.join('')))).size,book.length)
assert.equal(Object.keys(study).length,10)
for(const [k,v] of Object.entries({国风:160,小雅:74,大雅:31,颂:40}))assert.equal(book.filter(p=>p.group===k).length,v)
// 古汉语本字在其他语境也可能是简化字。丰、据只放行经核对的原句。
const exceptions=new Set('于云修几台后尸席干并御恒旗栗洒游溯群苹蒙谷辟采里')
const simplified=new Set('浅黾丧静娈贻炜说怿扬闻岂鱼鲂齐鲤鹊谁鹢筑屡冯兴胜愠陨问兑维质则监兹仪训赋缵纳发刚鲜举爱衮职阙补韩觐锡绥错钩镂钖黄鹭乐极声灵寿宁断迁闲寝')
for(const p of book)for(const [j,s] of p.s.entries()){
 const t=[...p.t[j]]
 ;[...s].forEach((ch,k)=>{if(t[k]!==ch)simplified.add(ch)})
}
for(const [i,p] of book.entries()){
 assert.equal(p.id,i+1)
 assert(p.themes.length,p.name)
 assert(p.s.length&&p.s.length===p.t.length,p.name)
 for(const [j,s] of p.s.entries()){
  const location=`${p.id} ${p.name} 第${j+1}章`
  const text=p.t[j].replace('子之丰兮','').replace('予手拮据','')
  for(const ch of text)assert(!simplified.has(ch)||exceptions.has(ch),`${location} 疑似简体 ${ch}`)
  assert(!/[\u{10000}-\u{10FFFF}]/u.test(p.display[j]+p.t[j]),location)
  assert(compare(p.display[j],p.t[j],s,s).every(x=>!x[0]),location)
  assert(clean(s)&&[...clean(s)].length===[...clean(p.t[j])].length,p.name)
  assert(!/[<>]|一作|【|�/.test(s+p.t[j]),p.name)
  assert(compare(s,p.t[j],p.t[j]).every(x=>!x[0]),p.name)
 }
 const a=study[p.id]
 if(a){
  assert.equal(a.ch.length,p.s.length,p.name)
  assert(a.art&&a.bg&&a.alt&&a.ch.every(c=>c.length===4&&c.every(Boolean)),p.name)
 }
}
for(const [input,type] of [['甲丙','漏'],['甲乙乙丙','多'],['甲己丙','错']])assert(compare('甲乙丙','甲乙丙',input).some(r=>r[0]===type))


assert.equal(normalize('關关雎鸠'),normalize('关关雎鳩'))
assert(!book[2].hits.天象&&!book[47].hits.天象)
assert(book[89].hits.天象&&book[92].hits.天象)
assert(book[27].hits.动物)
assert(book[1].display.join('').includes('絺'))
assert(book[259].t[5].includes('德輶如毛'))

for(const file of ['index.html','js/app.js','js/catalog.js','js/reader.js','js/recite.js']){
 assert(!/\son(?:click|input|change|submit)\s*=/i.test(fs.readFileSync(__dirname+'/../'+file,'utf8')),file)
}
console.log('通过：305 篇，'+book.reduce((n,p)=>n+p.s.length,0)+' 章，10 篇精读，繁简及默写核对')
