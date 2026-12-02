import React, { useEffect, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { publisherReferralApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Button from '../../components/ui/Button'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDateTime } from '../../utils/date'

export default function PublisherReferralList() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [deleting, setDeleting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const pageIds = rows.map((r) => r.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))
  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allPageSelected) pageIds.forEach((id) => next.delete(id))
      else pageIds.forEach((id) => next.add(id))
      return next
    })
  }

  const currentFilters = () => ({
    q: search || undefined,
    from: from || undefined,
    to: to || undefined,
  })

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const res = await publisherReferralApi.list({ page: p, pageSize: size, ...currentFilters() })
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [from, to])

  const doExport = async () => {
    setExporting(true)
    try {
      await publisherReferralApi.export(currentFilters())
      toast.success('Export downloaded.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExporting(false)
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      const res = await publisherReferralApi.removeMany([...selectedIds])
      toast.success(res.message)
      setSelectedIds(new Set())
      setConfirmOpen(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    { key: '__select', header: (
      <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAllOnPage} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label="Select all rows on this page" />
    ), render: (r) => (
      <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleRow(r.id)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label={`Select ${r.id}`} />
    ) },
    { key: 'created_at', header: 'Submitted Date', render: (r) => formatDateTime(r.created_at) },
    { key: 'referrer', header: 'Referred By', render: (r) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{r.referrer_first_name} {r.referrer_last_name}</p>
        <p className="text-xs text-ink-400">{r.referrer_email}</p>
      </div>
    ) },
    { key: 'publisher', header: 'Publisher', render: (r) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{r.publisher_name}</p>
        <p className="text-xs text-ink-400">{r.publisher_email}</p>
      </div>
    ) },
    { key: 'publisher_type', header: 'Publisher Type', render: (r) => r.publisher_type || '—' },
    { key: 'website_url', header: 'Website / App URL', render: (r) => (
      r.website_url ? <a href={r.website_url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline dark:text-brand-400" onClick={(e) => e.stopPropagation()}>{r.website_url}</a> : '—'
    ) },
    { key: 'message', header: 'Message', render: (r) => <span className="max-w-[260px] truncate block text-xs text-ink-500">{r.message || '—'}</span> },
    { key: 'source', header: 'Source', render: (r) => r.source || '—' },
  ]

  return (
    <div>
      <ListPageHeader
        title="Publisher Referral"
        subtitle="Root only — every submission from the &quot;Refer a Publisher&quot; form. Convert promising referrals into a Lead manually."
        count={total}
        onApply={() => load(1)}
        extraFilters={(
          <DateRangeFilter onChange={({ from: f, to: t }) => { setFrom(f); setTo(t); setPage(1) }} />
        )}
      />
      <Card>
        <TableToolbar
          search={search}
          onSearch={setSearch}
          onApply={() => load(1)}
          right={(
            <>
              <Button variant="secondary" icon={Download} loading={exporting} onClick={doExport}>Export</Button>
              {selectedIds.size > 0 && (
                <Button variant="danger" icon={Trash2} onClick={() => setConfirmOpen(true)}>
                  Delete ({selectedIds.size})
                </Button>
              )}
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} emptyTitle="No publisher referrals yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete selected Publisher Referrals?"
        description={`${selectedIds.size} row${selectedIds.size === 1 ? '' : 's'} will be permanently removed. This cannot be undone.`}
      />
    </div>
  )
}
