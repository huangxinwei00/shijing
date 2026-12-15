import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore, STORAGE_KEY } from '../js/core/store.js'

const catalog = [{ id: '001', chapterCount: 3 }, { id: '002', chapterCount: 2 }]
const defaultV1 = () => ({
  version: 1, trad: true, vertical: true,
  items: { 1: { star: true, note: '兴', pos: 1, practicePos: 2, state: 2, time: 3777 } },
})

class MemoryStorage {
  #entries = new Map()
  get length() { return this.#entries.size }
  key(index) { return [...this.#entries.keys()][index] ?? null }
  getItem(key) { return this.#entries.get(key) ?? null }
  setItem(key, value) { this.#entries.set(key, String(value)) }
  removeItem(key) { this.#entries.delete(key) }
}

function options(storage = new MemoryStorage(), locks = null) {
  return { storage, locks, eventTarget: new EventTarget() }
}

function lockQueue() {
  let tail = Promise.resolve()
  return { request(_key, callback) { tail = tail.then(callback); return tail } }
}

test('同一来源自动迁移 v1 收藏、笔记、章节、复习位置和最近阅读时间', async () => {
  const o = options()
  const original = JSON.stringify(defaultV1())
  o.storage.setItem('shijing-v1', original)
  const store = await createStore(catalog, o)
  assert.deepEqual(store.getRecord('001'), {
    star: true, note: '兴', pos: 1, practicePos: 2, state: 2, updatedAt: 3777,
  })
  assert.equal(store.data.prefs.trad, true)
  assert.equal(store.data.prefs.vertical, true)
  assert.equal(o.storage.getItem('shijing-v1'), original)
  assert.equal(JSON.parse(o.storage.getItem(STORAGE_KEY)).version, 2)
})

test('支持导入其他来源的 v1 文件，并在替换前保存 v2 数据', async () => {
  const store = await createStore(catalog, options())
  await store.updateRecord('002', { note: '原有记录' })
  const previous = store.exportBackup()
  await store.importBackup(JSON.stringify(defaultV1()))
  assert.equal(store.getRecord('001').note, '兴')
  assert.equal(store.getRecord('002').note, '')
  assert(store.backups().some(x => x.name.includes('-before-import-') && x.raw === previous))
  const damaged = defaultV1()
  damaged.items[1].practicePos = 99
  await assert.rejects(store.importBackup(JSON.stringify(damaged)))
  assert.equal(store.getRecord('001').practicePos, 2)
})

test('损坏字段先备份再修复，无法解析的 v2 暂停写入', async () => {
  const o = options()
  const old = defaultV1()
  old.items[1].pos = 999
  o.storage.setItem('shijing-v1', JSON.stringify(old))
  const fixed = await createStore(catalog, o)
  assert.equal(fixed.getRecord(1).pos, 0)
  assert.equal(fixed.getRecord(1).note, '兴')
  assert(fixed.backups().some(x => x.name.includes('-broken-')))

  o.storage.setItem(STORAGE_KEY, '{broken')
  const blocked = await createStore(catalog, o)
  assert.equal(blocked.blocked, true)
  await blocked.updateRecord(1, { note: '本次笔记' })
  assert.equal(blocked.getRecord(1).note, '本次笔记')
  assert.equal(o.storage.getItem(STORAGE_KEY), '{broken')
  assert(blocked.backups().some(x => x.raw === '{broken'))
  await blocked.importBackup(JSON.stringify(defaultV1()))
  assert.equal(blocked.blocked, false)
})

test('Web Locks 内合并各标签页字段并保存笔记冲突前版本', async () => {
  const o = options(new MemoryStorage(), lockQueue())
  const a = await createStore(catalog, o)
  const b = await createStore(catalog, o)
  await Promise.all([
    a.updateRecord(1, { star: true, note: '甲' }),
    b.updateRecord(1, { pos: 2, note: '乙' }),
  ])
  assert.equal(b.getRecord(1).star, true)
  assert.equal(b.getRecord(1).pos, 2)
  assert.equal(b.getRecord(1).note, '乙')
  assert(b.backups().some(x => x.name.includes('-conflict-') && x.raw.includes('甲')))
})

test('章级复习独立保存，重复添加保留进度', async () => {
  const o = options()
  const store = await createStore(catalog, o)
  await store.addReview(1, 1, '2026-12-15')
  await store.grade(1, 1, 3, '2026-12-15')
  await store.addReview(1, 1, '2026-12-16')
  await store.addReview(1, 0, '2026-12-16')
  const reopened = await createStore(catalog, o)
  assert.equal(reopened.data.srs['001:1'].due, '2026-12-17')
  assert.equal(reopened.data.srs['001:0'].lastGrade, null)
  assert.throws(() => reopened.addReview(1, 9))
  await reopened.removeReview(1, 0)
  assert.deepEqual(Object.keys(reopened.data.srs), ['001:1'])
})

test('备份按类别限量保留，非字符串导入直接拒绝', async () => {
  const o = options()
  const store = await createStore(catalog, o)
  for (let i = 0; i < 7; i++) await store.importBackup(JSON.stringify(defaultV1()))
  assert.equal(store.backups().filter(x => x.name.includes('-before-import-')).length, 5)
  await assert.rejects(store.importBackup(null))
  await assert.rejects(store.importBackup({ version: 2 }))
  assert.equal(store.getRecord('001').note, '兴')
})
