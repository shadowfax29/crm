import { hasFulltext } from './schemaFeatures.js'

// Same word rules InnoDB full-text uses: letters, digits and "_" form words;
// everything else (spaces, ".", "-", "@", "/") separates them. Words shorter
// than innodb_ft_min_token_size (3) aren't in the index.
const SPLIT_RE = /[^\p{L}\p{N}_]+/u
const MIN_TOKEN = 3
const MAX_TOKEN = 84

/** "+nimbus* +gam*" for "Nimbus Gam" — every word must appear (as a word prefix). */
export function booleanPrefixQuery(q) {
  const tokens = [...new Set(String(q || '').toLowerCase().split(SPLIT_RE))]
    .filter((t) => t.length >= MIN_TOKEN && t.length <= MAX_TOKEN)
  return tokens.length ? tokens.map((t) => `+${t}*`).join(' ') : null
}

/**
 * Text-search condition that stays fast at millions of rows.
 *
 * With the full-text index present and at least one 3+ character word in the
 * search, the index narrows the rows first (MATCH ... AGAINST), and the
 * original "contains" check (LIKE '%q%') then runs only on that small set —
 * so results are exactly what the old search returned, except a match that
 * only exists in the middle of a word (e.g. "imbus" for "Nimbus"), which is
 * how normal search boxes behave.
 *
 * Without the index, or for a search made only of 1-2 character words, it
 * falls back to the plain LIKE scan (still protected by the query time cap).
 *
 * @param {object} o
 * @param {string} o.index       full-text index name (e.g. 'ft_md_search')
 * @param {string} o.matchCols   the index's columns, alias-qualified: 'm.a, m.b'
 * @param {string[]} o.likeCols  columns the original search checked
 * @param {string} o.q           user's search text
 * @param {object} o.params      named params object to add to
 * @param {string} o.key         unique param name prefix
 */
export function searchCondition({ index, matchCols, likeCols, q, params, key }) {
  params[key] = `%${q}%`
  const like = likeCols.map((c) => `${c} LIKE :${key}`).join(' OR ')
  const ft = hasFulltext(index) ? booleanPrefixQuery(q) : null
  if (!ft) return `(${like})`
  params[`${key}Ft`] = ft
  return `(MATCH(${matchCols}) AGAINST(:${key}Ft IN BOOLEAN MODE) AND (${like}))`
}
