import React, { useEffect, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { newsletterApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDateTime } from '../../utils/date'

const STATUSES = ['subscribed', 'unsubscribed']
const TYPES = ['Publisher Yield Notes', 'Newsletter']

export default function NewsletterSubscriberList() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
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
    status: status || undefined,
    type: type || undefined,
    from: from || undefined,
    to: to || undefined,
  })

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const res = await newsletterApi.list({ page: p, pageSize: size, ...currentFilters() })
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

  useEffect(() => { load(1) }, [status, type, from, to])

  const doExport = async () => {
    setExporting(true)
    try {
      await newsletterApi.export(currentFilters())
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
      const res = await newsletterApi.removeMany([...selectedIds])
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
    { key: 'subscribed_at', header: 'Submitted Date', render: (r) => formatDateTime(r.subscribed_at) },
    { key: 'email', header: 'Email', render: (r) => <span className="font-semibold text-ink-900 dark:text-white">{r.email}</span> },
    { key: 'type', header: 'Type', render: (r) => <Badge color={r.type === 'Publisher Yield Notes' ? 'purple' : 'blue'}>{r.type || 'Newsletter'}</Badge> },
    { key: 'status', header: 'Status', render: (r) => <Badge color={r.status === 'unsubscribed' ? 'slate' : 'green'}>{r.status}</Badge> },
    { key: 'source', header: 'Source', render: (r) => r.source || '—' },
  ]

  return (
    <div>
      <ListPageHeader
        title="Newsletter Sign-ups"
        subtitle="Root only — everyone who submitted an email via the site's newsletter forms (Publisher Yield Notes and Newsletter)."
        count={total}
        onApply={() => load(1)}
        filters={[
          { key: 'type', label: 'Type', value: type, options: TYPES, onChange: (v) => { setType(v); setPage(1) } },
          { key: 'status', label: 'Status', value: status, options: STATUSES, onChange: (v) => { setStatus(v); setPage(1) } },
        ]}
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
        <Table columns={columns} data={rows} emptyTitle="No newsletter submissions yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete selected Newsletter sign-ups?"
        description={`${selectedIds.size} row${selectedIds.size === 1 ? '' : 's'} will be permanently removed. This cannot be undone.`}
      />
    </div>
  )
}
