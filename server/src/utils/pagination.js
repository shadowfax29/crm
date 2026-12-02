/** Safe pagination integers from request query. Cap matches the largest
 * "Rows per page" option offered in the UI (src/components/ui/Pagination.jsx)
 * — raised from the old 100 so that option isn't silently clamped back down
 * at real scale (150k-200k+ rows), where paging through at 100/page would
 * take thousands of clicks. */
export function parsePagination(query = {}, defaultSize = 10) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
  const pageSize = Math.min(5000, Math.max(5, Number.parseInt(query.pageSize, 10) || defaultSize))
  const offset = (page - 1) * pageSize
  return { page, pageSize, offset }
}

export function paginationMeta(total, page, pageSize) {
  const pageCount = Math.max(1, Math.ceil((total || 0) / pageSize))
  return { total: Number(total || 0), page, pageSize, pageCount }
}

/** When an exact count was too slow (cachedCount returned null): enough to
 * page forward — "this page plus one more" while pages keep coming back full. */
export function estimateTotal(offset, rowsOnPage, pageSize) {
  return offset + rowsOnPage + (rowsOnPage >= pageSize ? pageSize : 0)
}

/** paginationMeta, falling back to an estimate when the exact total is unknown. */
export function pageMeta(total, page, pageSize, offset, rowsOnPage) {
  if (total === null || total === undefined) {
    return { ...paginationMeta(estimateTotal(offset, rowsOnPage, pageSize), page, pageSize), totalEstimated: true }
  }
  return paginationMeta(total, page, pageSize)
}
