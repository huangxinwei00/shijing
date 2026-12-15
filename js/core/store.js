import { defaultPrefs, validPreference } from './prefs.js'
import { newReview, schedule, validDate } from './sm2.js'

export const STORAGE_KEY = 'shijing-v2'
const LEGACY_KEY = 'shijing-v1'
const BACKUP_LIMIT = 5
const emptyRecord = Object.freeze({
  star: false, note: '', state: 0, pos: 0, practicePos: null, updatedAt: 0,
})
const emptyData = () => ({ version: 2, prefs: { ...defaultPrefs }, items: {}, srs: {} })
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const validTime = value => Number.isFinite(value) && value >= 0

function poemId(value) {
  const text = String(value)
  if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > 305) {
    throw new RangeError('无效的篇目编号')
  }
  return text.padStart(3, '0')
}

function validRecordField(key, value, chapterCount) {
  if (key === 'star') return typeof value === 'boolean'
  if (key === 'note') return typeof value === 'string'
  if (key === 'state') return [0, 1, 2].includes(value)
  if (key === 'updatedAt') return validTime(value)
  if (key === 'practicePos' && value === null) return true
  return (key === 'pos' || key === 'practicePos')
    && Number.isInteger(value) && value >= 0 && value < chapterCount
}

function decode(raw, chapterCounts) {
  const data = emptyData()
  if (raw === null) return { data, damaged: false, migrated: false }
  const src = JSON.parse(raw)
  if (!isObject(src) || ![1, 2].includes(src.version) || !isObject(src.items)) {
    throw new TypeError('无法识别学习记录版本或结构')
  }
  const migrated = src.version === 1
  let damaged = false
  const preferences = migrated ? src : src.prefs
  const preferenceFields = migrated ? ['trad', 'vertical'] : Object.keys(defaultPrefs)
  for (const field of preferenceFields) {
    const value = preferences?.[field]
    if (validPreference(field, value)) data.prefs[field] = value
    else damaged = true
  }
  for (const [key, item] of Object.entries(src.items)) {
    let id
    try {
      id = poemId(key)
    } catch {
      damaged = true
      continue
    }
    const expectedKey = migrated ? String(Number(id)) : id
    const count = chapterCounts.get(id)
    if (key !== expectedKey || !count || !isObject(item)) {
      damaged = true
      continue
    }
    const record = { ...emptyRecord }
    for (const field of Object.keys(record)) {
      const srcField = migrated && field === 'updatedAt' ? 'time' : field
      const value = item[srcField]
      if (validRecordField(field, value, count)) record[field] = value
      else if (field !== 'practicePos' || srcField in item) damaged = true
    }
    data.items[id] = record
  }
  if (!migrated) {
    if (!isObject(src.srs)) damaged = true
    else for (const [key, value] of Object.entries(src.srs)) {
      const match = /^(\d{3}):(0|[1-9]\d*)$/.exec(key)
      if (!match || !(Number(match[2]) < chapterCounts.get(match[1])) || !isObject(value)) {
        damaged = true
        continue
      }
      const { reps, interval, ease, due, lastGrade } = value
      if (!Number.isSafeInteger(reps) || reps < 0 || !Number.isSafeInteger(interval)
          || interval < 0 || interval > 3650 || !Number.isFinite(ease) || ease < 1.3 || ease > 3
          || !validDate(due) || ![null, 0, 1, 2, 3].includes(lastGrade)
          || (lastGrade === null && (reps !== 0 || interval !== 0))
          || (lastGrade !== null && interval === 0)
          || (lastGrade === 0 && reps !== 0)) {
        damaged = true
        continue
      }
      data.srs[key] = { reps, interval, ease, due, lastGrade }
    }
  }
  return { data, damaged, migrated }
}

export function downloadJson(raw, filename) {
  const anchor = document.createElement('a')
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  anchor.href = url
  anchor.download = filename.endsWith('.json') ? filename : filename + '.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function createStore(catalog, options = {}) {
  const chapterCounts = new Map(catalog.map(poem => [
    poemId(poem.id), poem.chapterCount ?? poem.chapter_count ?? poem.count ?? poem.chapters?.length ?? poem.chapters,
  ]))
  let data = emptyData()
  let blocked = false
  let message = ''
  let original = null
  let originalKey = STORAGE_KEY
  let queue = Promise.resolve()
  const listeners = new Set()
  const pending = []

  const getStorage = () => options.storage ?? globalThis.localStorage
  const locks = options.locks === undefined ? globalThis.navigator?.locks : options.locks
  const eventTarget = options.eventTarget ?? globalThis.window
  const getRecord = id => data.items[poemId(id)] ?? emptyRecord

  function notify(reason) {
    listeners.forEach(listener => listener(data, reason))
  }

  // Order operations inside one tab even in browsers without Web Locks.
  function serial(work) {
    const task = queue.then(() => locks ? locks.request(STORAGE_KEY, work) : work())
    queue = task.catch(() => {})
    return task
  }

  // Keep a bounded number of backups per label so they cannot fill the quota.
  function pruneBackups(label) {
    const storage = getStorage()
    const prefix = `${STORAGE_KEY}-${label}-`
    const names = []
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i)
      if (name?.startsWith(prefix)) names.push(name)
    }
    names.sort().reverse()
    for (const name of names.slice(BACKUP_LIMIT - 1)) storage.removeItem(name)
  }

  function archive(raw, label) {
    const storage = getStorage()
    pruneBackups(label)
    const suffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
    const name = `${STORAGE_KEY}-${label}-${Date.now()}-${suffix}`
    storage.setItem(name, raw)
    if (storage.getItem(name) !== raw) throw new Error('备份写入失败')
    return name
  }

  function existingBackups() {
    const storage = getStorage()
    const backups = []
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i)
      if (name?.startsWith(STORAGE_KEY + '-') || name?.startsWith(LEGACY_KEY + '-')) {
        const raw = storage.getItem(name)
        if (raw !== null) backups.push({ name, raw })
      }
    }
    return backups.sort((a, b) => b.name.localeCompare(a.name))
  }

  function protect() {
    blocked = true
    message = '学习记录暂时无法安全写入。可在「我的学习」导出本次记录和可用的原始备份。'
    if (original === null) return
    try {
      const alreadyArchived = existingBackups().some(backup => backup.raw === original
        && backup.name.includes('-broken-'))
      if (!alreadyArchived) archive(original, 'broken')
    } catch {
      // The original storage entry is untouched if the backup fails.
    }
  }

  function readLatest(initialize = false) {
    const storage = getStorage()
    originalKey = STORAGE_KEY
    original = storage.getItem(originalKey)
    if (original === null) {
      originalKey = LEGACY_KEY
      original = storage.getItem(originalKey)
    }
    const { data: next, damaged, migrated } = decode(original, chapterCounts)
    if (initialize) data = next
    if (damaged) {
      archive(original, 'broken')
      message = '部分学习记录字段已修复。原始数据可在「我的学习」导出。'
    }
    if (damaged || migrated) storage.setItem(STORAGE_KEY, JSON.stringify(next))
    return next
  }

  function applyPending(base) {
    data = pending.reduce((next, change) => change.apply(next), base)
  }

  function finishPending(change) {
    const index = pending.indexOf(change)
    if (index !== -1) pending.splice(index, 1)
  }

  function commit(change) {
    data = change.apply(data)
    pending.push(change)
    return serial(() => {
      finishPending(change)
      if (blocked) return
      try {
        const current = readLatest()
        if (change.note && change.note.base !== (current.items[change.id]?.note ?? '')
            && change.note.value !== (current.items[change.id]?.note ?? '')) {
          archive(JSON.stringify(current), 'conflict')
          message = '另一标签页也修改了这条笔记。冲突前的版本可在「我的学习」导出。'
        }
        const next = change.apply(current)
        getStorage().setItem(STORAGE_KEY, JSON.stringify(next))
        applyPending(next)
      } catch {
        protect()
      }
    }).catch(() => {
      finishPending(change)
      protect()
    }).then(() => notify('local'))
  }

  function updateRecord(value, patch, { baseNote } = {}) {
    const id = poemId(value)
    const count = chapterCounts.get(id)
    if (!count || Object.entries(patch).some(([key, input]) => !validRecordField(key, input, count))) {
      throw new RangeError('无效的学习记录')
    }
    const note = Object.hasOwn(patch, 'note') ? { base: baseNote ?? getRecord(id).note, value: patch.note } : null
    return commit({
      id, note,
      apply: current => ({
        ...current, items: { ...current.items, [id]: { ...emptyRecord, ...current.items[id], ...patch } },
      }),
    })
  }

  function setPrefs(patch) {
    if (Object.entries(patch).some(([key, value]) => !validPreference(key, value))) {
      throw new RangeError('无效的阅读偏好')
    }
    return commit({ apply: current => ({ ...current, prefs: { ...current.prefs, ...patch } }) })
  }

  function reviewKey(value, chapter) {
    const id = poemId(value)
    if (!Number.isInteger(chapter) || chapter < 0 || !(chapter < chapterCounts.get(id))) {
      throw new RangeError('无效的复习章节')
    }
    return id + ':' + chapter
  }

  function setReview(key, update) {
    return commit({ apply: current => {
      const srs = { ...current.srs }
      const next = update(srs[key])
      if (next) srs[key] = next
      else delete srs[key]
      return { ...current, srs }
    } })
  }

  async function importBackup(raw) {
    if (typeof raw !== 'string') throw new TypeError('备份数据不完整或格式无效')
    const { data: next, damaged } = decode(raw, chapterCounts)
    if (damaged) throw new TypeError('备份数据不完整或格式无效')
    await serial(() => {
      try {
        const storage = getStorage()
        const previous = storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_KEY)
        if (previous !== null) archive(previous, 'before-import')
        storage.setItem(STORAGE_KEY, JSON.stringify(next))
        blocked = false
        message = ''
        applyPending(next)
      } catch (error) {
        protect()
        throw error
      }
    })
    notify('import')
  }

  function onStorage(event) {
    if (blocked || (event.key !== STORAGE_KEY && event.key !== null)) return
    serial(() => applyPending(readLatest())).catch(protect).then(() => notify('remote'))
  }

  await serial(() => { readLatest(true) }).catch(protect)
  eventTarget?.addEventListener('storage', onStorage)
  return {
    get data() { return data },
    get blocked() { return blocked },
    get message() { return message },
    getRecord, updateRecord, setPrefs, importBackup,
    addReview(value, chapter, date = new Date()) {
      const record = newReview(date)
      return setReview(reviewKey(value, chapter), current => current ?? record)
    },
    removeReview(value, chapter) {
      return setReview(reviewKey(value, chapter), () => null)
    },
    grade(value, chapter, grade, date = new Date()) {
      const day = newReview(date).due
      if (![0, 1, 2, 3].includes(grade)) throw new RangeError('无效的复习评分')
      return setReview(reviewKey(value, chapter), current => schedule(current, grade, day))
    },
    exportBackup() { return JSON.stringify(data) },
    backups() {
      const available = blocked && original !== null ? [{ name: originalKey + '-原始记录', raw: original }] : []
      try { available.push(...existingBackups()) } catch { /* Can still download memory data. */ }
      return available
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close() {
      eventTarget?.removeEventListener('storage', onStorage)
      listeners.clear()
    },
  }
}
