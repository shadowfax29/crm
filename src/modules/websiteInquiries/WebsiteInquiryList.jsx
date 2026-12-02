import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Trash2, UserCheck } from 'lucide-react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { websiteInquiryApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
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
import { LEAD_CHANNEL_COLORS } from '../../constants/options'

// 'new' replaces the old 'processing'/'processed' pair now that conversion
// is a manual action, not something that happens inline with the submission
// — a row either hasn't been converted yet, has been, or the conversion
// attempt itself failed (see convertWebsiteInquiriesToLeads).
const STATUSES = ['new', 'converted', 'error']
const STATUS_COLORS = { new: 'blue', converted: 'green', error: 'red' }

export default function WebsiteInquiryList() {
  const toast = useToast()
  const navigate = useNavigate()
  const { can } = useAuth()
  const canConvert = can('websiteLeads', 'create')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [deleting, setDeleting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [converting, setConverting] = useState(false)
  const [convertConfirmOpen, setConvertConfirmOpen] = useState(false)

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
    from: from || undefined,
    to: to || undefined,
  })

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const res = await websiteInquiryApi.list({ page: p, pageSize: size, ...currentFilters() })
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

  useEffect(() => { load(1) }, [status, from, to])

  const doExport = async () => {
    setExporting(true)
    try {
      await websiteInquiryApi.export(currentFilters())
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
      const res = await websiteInquiryApi.removeMany([...selectedIds])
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

  const doConvert = async () => {
    setConverting(true)
    try {
      const res = await websiteInquiryApi.convert([...selectedIds])
      toast.success(res.message)
      setSelectedIds(new Set())
      setConvertConfirmOpen(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setConverting(false)
    }
  }

  const columns = [
    { key: '__select', header: (
      <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAllOnPage} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label="Select all rows on this page" />
    ), render: (r) => (
      <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleRow(r.id)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label={`Select ${r.id}`} />
    ) },
    { key: 'created_at', header: 'Submitted Date', render: (r) => formatDateTime(r.created_at) },
    { key: 'name', header: 'Name', render: (r) => (
      <div>
        <p className="font-semibold text-ink-900 dark:text-white">{r.first_name} {r.last_name}</p>
        <p className="text-xs text-ink-400">{r.email}</p>
      </div>
    ) },
    { key: 'company_name', header: 'Company / App', render: (r) => r.company_name || '—' },
    { key: 'hear_about_us', header: 'Where Heard About Us', render: (r) => r.hear_about_us || '—' },
    { key: 'source', header: 'Source', render: (r) => r.source || '—' },
    { key: 'country', header: 'Country', render: (r) => r.country || '—' },
    // Every website-originated Lead is created with channel='Inbound' and
    // lead_source='Website Form' unconditionally (see websiteIngestService.js)
    // — a fixed fact of this ingestion path, not something that varies per
    // row, so it's shown directly rather than joined from the leads table.
    { key: 'lead_type', header: 'Lead Type', render: (r) => (
      r.lead_id ? <Badge color={LEAD_CHANNEL_COLORS.Inbound}>Inbound</Badge> : '—'
    ) },
    { key: 'lead_source', header: 'Lead Source', render: (r) => (r.lead_id ? 'Website Form' : '—') },
    { key: 'mediation_platform', header: 'Current Mediation', render: (r) => r.mediation_platform || '—' },
    { key: 'monthly_ad_requests', header: 'Monthly Ad Requests', render: (r) => r.monthly_ad_requests || '—' },
    { key: 'integration_path', header: 'Integration Path', render: (r) => r.integration_path || '—' },
    { key: 'status', header: 'Status', render: (r) => (
      <div>
        <Badge color={STATUS_COLORS[r.status] || 'slate'}>{r.status}</Badge>
        {r.status === 'error' && r.error_message && <p className="mt-0.5 text-xs text-rose-500">{r.error_message}</p>}
      </div>
    ) },
    { key: 'lead_id', header: 'Lead', render: (r) => (
      r.lead_id ? (
        <button type="button" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400" onClick={(e) => { e.stopPropagation(); navigate(`/leads/${r.lead_id}`) }}>
          {r.lead_id}
        </button>
      ) : '—'
    ) },
  ]

  return (
    <div>
      <ListPageHeader
        title="Website Leads"
        subtitle="Every submission from dev.tapmind.com's &quot;Get Started&quot; form. Select rows and Convert to Lead to create the Company, Master Data, Contact, and Lead."
        count={total}
        onApply={() => load(1)}
        filters={[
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
              {canConvert && selectedIds.size > 0 && (
                <Button icon={UserCheck} onClick={() => setConvertConfirmOpen(true)}>
                  Convert to Lead ({selectedIds.size})
                </Button>
              )}
              {selectedIds.size > 0 && (
                <Button variant="danger" icon={Trash2} onClick={() => setConfirmOpen(true)}>
                  Delete ({selectedIds.size})
                </Button>
              )}
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} emptyTitle="No website inquiries yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete selected Website Leads?"
        description={`${selectedIds.size} row${selectedIds.size === 1 ? '' : 's'} will be permanently removed. This cannot be undone.`}
      />
      <ConfirmDialog
        open={convertConfirmOpen}
        onClose={() => setConvertConfirmOpen(false)}
        onConfirm={doConvert}
        loading={converting}
        title="Convert selected Website Leads?"
        description={`${selectedIds.size} row${selectedIds.size === 1 ? '' : 's'} will create a Company, Master Data row, Contact (if not already known), and Lead. Rows already converted are skipped automatically.`}
      />
    </div>
  )
}
