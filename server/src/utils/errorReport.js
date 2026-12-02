function csvEscape(v) {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Builds a downloadable "Row,Reason" CSV from an upload's combined
 * parse/validation/insert errors, so a rejected upload isn't just a toast
 * message — the user gets an exact list of which rows failed and why. */
export function buildErrorCsv(errors) {
  const header = 'Row,Reason'
  const lines = errors.map((e) => `${csvEscape(e.row)},${csvEscape(e.message)}`)
  return [header, ...lines].join('\n')
}
