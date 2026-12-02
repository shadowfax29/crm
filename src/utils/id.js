let counter = Math.floor(Math.random() * 1000)

export const nextSeq = () => (++counter)

// Prefixed, human-readable, Zoho-style record IDs e.g. LEAD-1042
export const genId = (prefix) => {
  const ts = Date.now().toString(36).toUpperCase().slice(-4)
  const rand = Math.random().toString(36).toUpperCase().slice(2, 5)
  return `${prefix}-${ts}${rand}`
}
