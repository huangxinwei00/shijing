import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDue, localDate, newReview, schedule, validDate } from '../js/core/sm2.js'

test('记得时按章安排复习，跨月和闰日保持日历日期', () => {
  let entry = newReview('2028-02-28')
  assert.equal(isDue(entry, '2028-02-27'), false)
  assert.equal(isDue(entry, '2028-02-28'), true)
  entry = schedule(entry, 2, '2028-02-28')
  assert.deepEqual(entry, { reps: 1, interval: 1, ease: 2.5, due: '2028-02-29', lastGrade: 2 })
  entry = schedule(entry, 2, '2028-02-29')
  assert.equal(entry.interval, 6)
  assert.equal(entry.due, '2028-03-06')
  assert.equal(schedule(entry, 2, entry.due).interval, 15)
})

test('四档的间隔和难度有区别，忘记后重置', () => {
  const entry = { reps: 3, interval: 8, ease: 2.5 }
  const results = [0, 1, 2, 3].map(grade => schedule(entry, grade, '2026-12-15'))
  assert.deepEqual(results.map(item => item.reps), [0, 2, 4, 4])
  assert.deepEqual(results.map(item => item.interval), [1, 6, 20, 24])
  assert.deepEqual(results.map(item => item.ease), [2.3, 2.35, 2.5, 2.65])
  assert.deepEqual(results.map(item => item.lastGrade), [0, 1, 2, 3])
  assert.equal(schedule({ ...entry, ease: 1.3 }, 0, '2026-12-15').ease, 1.3)
  assert.equal(schedule({ ...entry, ease: 3, interval: 3650 }, 3, '2026-12-15').interval, 3650)
})

test('日期按本地日历计算，拒绝无效日期和评分', () => {
  assert.equal(localDate(new Date(2026, 0, 1, 0, 30)), '2026-01-01')
  assert.equal(validDate('2026-02-29'), false)
  assert.equal(validDate('2028-02-29'), true)
  assert.equal(validDate('2026-2-09'), false)
  assert.throws(() => schedule(null, 4, '2026-12-15'))
  assert.throws(() => newReview('2026-02-29'))
})
