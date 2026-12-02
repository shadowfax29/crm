export const nowIso = () => new Date().toISOString()

const pad2 = (n) => String(n).padStart(2, '0')
const toDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const addDays = (d, n) => { const c = new Date(d); c.setDate(c.getDate() + n); return c }
const startOfWeek = (d) => { const c = new Date(d); const day = (c.getDay() + 6) % 7; return addDays(c, -day) } // Monday start

export const DATE_RANGE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last7', label: 'Last 7 days' },
  { key: 'thisWeek', label: 'This week' },
  { key: 'lastWeek', label: 'Last week' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'custom', label: 'Custom range' },
]

/** Resolve a preset key to {from, to} date strings (YYYY-MM-DD). Returns null for 'custom' (caller supplies from/to). */
export function resolveDateRangePreset(key) {
  const today = new Date()
  switch (key) {
    case 'today':
      return { from: toDateStr(today), to: toDateStr(today) }
    case 'yesterday': {
      const y = addDays(today, -1)
      return { from: toDateStr(y), to: toDateStr(y) }
    }
    case 'last7':
      return { from: toDateStr(addDays(today, -6)), to: toDateStr(today) }
    case 'thisWeek':
      return { from: toDateStr(startOfWeek(today)), to: toDateStr(today) }
    case 'lastWeek': {
      const startThis = startOfWeek(today)
      const startLast = addDays(startThis, -7)
      return { from: toDateStr(startLast), to: toDateStr(addDays(startLast, 6)) }
    }
    case 'thisMonth':
      return { from: toDateStr(new Date(today.getFullYear(), today.getMonth(), 1)), to: toDateStr(today) }
    case 'lastMonth': {
      const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const lastMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0)
      return { from: toDateStr(lastMonthStart), to: toDateStr(lastMonthEnd) }
    }
    default:
      return null
  }
}

export const formatDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const formatDateTime = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export const timeAgo = (iso) => {
  if (!iso) return '—'
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days}d ago`
  return formatDate(iso)
}
