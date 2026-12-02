// Shared Asia/Kolkata date helpers — server wall-clock time can't be trusted
// for "is it Monday in India" checks, so every day/week computation for POC
// delivery and Strategy download cycles goes through these.

function istParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  })
  return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]))
}

export function todayIST() {
  const p = istParts()
  return `${p.year}-${p.month}-${p.day}`
}

export function weekdayIST() {
  return istParts().weekday // 'Mon'..'Sun'
}

export function isMondayIST() {
  return weekdayIST() === 'Mon'
}

export function isWorkingDayIST() {
  const w = weekdayIST()
  return w !== 'Sat' && w !== 'Sun'
}

const WEEKDAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** How many working days (Mon–Fri) are left in the current week, counting
 * today — used to prorate a mid-week daily→weekly switch. */
export function remainingWorkingDaysThisWeekIST() {
  const idx = WEEKDAY_ORDER.indexOf(weekdayIST())
  if (idx < 0 || idx > 4) return 0 // already weekend
  return 5 - idx
}

export function nextMondayIST() {
  const p = istParts()
  const idx = WEEKDAY_ORDER.indexOf(p.weekday)
  const daysUntilMonday = idx === 0 ? 7 : (7 - idx)
  const base = new Date(`${p.year}-${p.month}-${p.day}T00:00:00Z`)
  base.setUTCDate(base.getUTCDate() + daysUntilMonday)
  return base.toISOString().slice(0, 10)
}

/** The Monday (YYYY-MM-DD) of the ISO week containing the given YYYY-MM-DD
 * date string — used to tell whether two dates fall in "the same week" for
 * weekly-cycle locks, without caring what day of the week `dateStr` itself is. */
export function mondayOfWeek(dateStr) {
  const base = new Date(`${dateStr}T00:00:00Z`)
  const dow = base.getUTCDay() // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? 6 : dow - 1
  base.setUTCDate(base.getUTCDate() - diffToMonday)
  return base.toISOString().slice(0, 10)
}
