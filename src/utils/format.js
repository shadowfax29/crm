// Compact display for large counts (DAU, Installs, Reviews, Downloads): the
// raw numeric value is what's stored/uploaded (e.g. "5000", "100000+"), this
// only affects how it's *shown* — 5000 -> "5k", 1000000 -> "1M". A trailing
// "+" (Play-Store-style "100000+") is preserved since it changes the meaning.
export function formatCompactNumber(raw) {
  if (raw == null || raw === '') return '—'
  const str = String(raw).trim()
  const hasPlus = /\+\s*$/.test(str)
  const num = Number(str.replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(num)) return str

  const withSuffix = (value, divisor, suffix) => {
    const n = value / divisor
    const rounded = Number.isInteger(n) ? String(n) : n.toFixed(1)
    return `${rounded}${suffix}`
  }

  let out
  if (num >= 1_000_000_000) out = withSuffix(num, 1_000_000_000, 'B')
  else if (num >= 1_000_000) out = withSuffix(num, 1_000_000, 'M')
  else if (num >= 1_000) out = withSuffix(num, 1_000, 'k')
  else out = String(num)

  return hasPlus ? `${out}+` : out
}
