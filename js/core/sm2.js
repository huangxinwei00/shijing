const DAY_MS = 86_400_000
const MAX_INTERVAL = 3650

export function localDate(date = new Date()) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

// Interpret stored dates as calendar days so crossing a DST boundary has no effect.
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value + 'T')
}

function dateString(date) {
  const value = date instanceof Date ? localDate(date) : date
  if (!validDate(value)) throw new RangeError('无效的复习日期')
  return value
}

export function newReview(date = new Date()) {
  return { reps: 0, interval: 0, ease: 2.5, due: dateString(date), lastGrade: null }
}

export function isDue(record, date = new Date()) {
  return record.due <= dateString(date)
}

export function schedule(record, grade, date = new Date()) {
  if (![0, 1, 2, 3].includes(grade)) throw new RangeError('无效的复习评分')
  const today = dateString(date)
  const current = record ?? newReview(today)
  const ease = Math.max(1.3, Math.min(3.0, current.ease + [-0.20, -0.15, 0, 0.15][grade]))
  let reps = 0
  let interval = 1
  if (grade === 1) {
    reps = Math.max(0, current.reps - 1)
    interval = Math.max(1, Math.floor(current.interval * 0.75))
  } else if (grade >= 2) {
    reps = Math.min(Number.MAX_SAFE_INTEGER, current.reps + 1)
    if (reps === 1) interval = grade === 3 ? 2 : 1
    else if (reps === 2) interval = grade === 3 ? 7 : 6
    else interval = Math.round(current.interval * ease * (grade === 3 ? 1.15 : 1))
  }
  interval = Math.min(MAX_INTERVAL, Math.max(1, interval))
  const due = new Date(Date.parse(today + 'T00:00:00Z') + interval * DAY_MS).toISOString().slice(0, 10)
  return { reps, interval, ease: Math.round(ease * 100) / 100, due, lastGrade: grade }
}
