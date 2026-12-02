import React, { useEffect, useMemo, useRef, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Download, Upload, FileDown, Trash2 } from 'lucide-react'
import { companyApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import MultiSelect from '../../components/ui/MultiSelect'
import NumericFilter from '../../components/ui/NumericFilter'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Pagination from '../../components/ui/Pagination'
import PlatformTag, { OsTypeTag } from '../../components/ui/PlatformTag'
import CompanyLogo from '../../components/ui/CompanyLogo'
import CompanyForm from './CompanyForm'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDate } from '../../utils/date'
import { formatCompactNumber } from '../../utils/format'
import { downloadCsv } from '../../utils/csv'

// Mirrors COMPANY_DIRECT_FILTERS + COMPANY_MD_FILTERS in
// server/src/controllers/masterController.js exactly (param name + label) —
// every column shown in the Company table is filterable here, multi-select.
const FILTER_DEFS = [
  { key: 'companyId', label: 'Seller / Company' },
  { key: 'inventoryType', label: 'Inventory' },
  { key: 'appType', label: 'OS Type' },
  { key: 'country', label: 'HQ Country' },
  { key: 'tier', label: 'Tier' },
  { key: 'category', label: 'Category' },
  { key: 'mediation', label: 'Mediation Platform' },
  { key: 'sdkAdapters', label: 'ThirdParty SDK' },
  { key: 'top3Countries', label: 'Top 3 Countries' },
  { key: 'inAppPurchase', label: 'In App Purchase' },
  { key: 'containsAds', label: 'Contains Ads' },
  { key: 'activeStatus', label: 'Active Status' },
  { key: 'usingGam', label: 'Using GAM' },
  { key: 'gamPartner', label: 'GAM Partners' },
  { key: 'developerCompanyUrl', label: 'Developer Company URL' },
  { key: 'leadAssignedBy', label: 'Lead Assigned By' },
  { key: 'uploadedBy', label: 'Uploaded By' },
  { key: 'status', label: 'Status' },
]
const NUMERIC_FILTER_DEFS = [
  { key: 'dau', label: 'DAU' },
  { key: 'mau', label: 'MAU' },
  { key: 'last30DaysDownloads', label: 'Last 30 Days Download' },
  { key: 'installs', label: 'LifeTime Installs' },
  { key: 'rating', label: 'Rating' },
]
const emptyFilters = () => Object.fromEntries(FILTER_DEFS.map((f) => [f.key, []]))
const emptyFacets = () => Object.fromEntries(FILTER_DEFS.map((f) => [f.key, []]))
const emptyNumericFilters = () => Object.fromEntries(NUMERIC_FILTER_DEFS.map((f) => [f.key, null]))

export default function CompanyList() {
  const navigate = useNavigate()
  const toast = useToast()
  const { can } = useAuth()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  // Server sends totalEstimated when an exact count over a huge filter was too slow.
  const [totalEstimated, setTotalEstimated] = useState(false)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [facets, setFacets] = useState(emptyFacets())
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters())
  const [numericFilters, setNumericFilters] = useState(emptyNumericFilters())
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [bulkCreating, setBulkCreating] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [duplicate, setDuplicate] = useState(null)
  // Persists across page changes (not cleared on filter/page navigation) —
  // lets someone pick specific companies across several searches/pages
  // before exporting just those, rather than only "this page" or "everything".
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [exportingSelected, setExportingSelected] = useState(false)
  const canDelete = can('companies', 'delete')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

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

  // Company List is intentionally locked to these 12 columns — everything
  // Master Data uploaded is still available via the Export button and the
  // company's own detail page, just not surfaced in this table.
  const columns = useMemo(() => [
    // Checkboxes only matter for Export Selected, which is BA-only — no
    // point showing them to a role that can't act on a selection anyway.
    ...(can('companies', 'create') || canDelete ? [{ key: '__select', header: (
      <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAllOnPage} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label="Select all companies on this page" />
    ), render: (r) => (
      <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleRow(r.id)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label={`Select ${r.seller_name}`} />
    ) }] : []),
    { key: 'id', header: 'Company ID', render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'created_at', header: 'Uploaded Date', render: (r) => formatDate(r.created_at) },
    { key: 'seller_name', header: 'Company / Seller Name', render: (r) => (
      <div className="flex items-center gap-2">
        <CompanyLogo website={r.app_website} name={r.seller_name} />
        <p className="font-semibold text-ink-900 dark:text-white">{r.seller_name}</p>
      </div>
    ) },
    { key: 'status', header: 'Status', render: (r) => (
      <div>
        <Badge>{r.status}</Badge>
        {r.status === 'Converted to Lead' && (
          <p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">Blocked for outreach — converted to Lead</p>
        )}
      </div>
    ) },
    { key: 'lead_count', header: 'Lead Present', render: (r) => r.lead_count > 0 ? `${r.lead_count}` : '—' },
    { key: 'contact_count', header: 'Contacts', render: (r) => r.contact_count ?? 0 },
    { key: 'created_by_name', header: 'Uploaded By', render: (r) => r.created_by_name || '—' },
    { key: 'inventory_type', header: 'Inventory Type', render: (r) => r.inventory_type || '—' },
    { key: 'dau', header: 'Total DAU', render: (r) => formatCompactNumber(r.dau) },
    { key: 'mau', header: 'Total MAU', render: (r) => formatCompactNumber(r.mau) },
    { key: 'category', header: 'Category', render: (r) => r.category || '—' },
    { key: 'publisher_country', header: 'HQ Country', render: (r) => r.publisher_country || '—' },
    { key: 'property_count', header: 'Properties', render: (r) => r.property_count ?? 0 },
    { key: 'gam_partner', header: 'GAM Partners', render: (r) => r.gam_partner || '—' },
    { key: 'mediation', header: 'Mediation Platform', render: (r) => <PlatformTag value={r.mediation} /> },
    { key: 'sdk_adapters', header: 'ThirdParty SDK', render: (r) => <PlatformTag value={r.sdk_adapters} variant="sdk" /> },
    { key: 'lead_assigned_by', header: 'Lead Assigned By', render: (r) => r.lead_assigned_by || '—' },
    { key: 'actions', header: 'Action', render: (r) => (
      <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/companies/${r.id}`) }} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800">
        <Eye size={15} />
      </button>
    ) },
  ], [navigate, selectedIds, allPageSelected, rows, can, canDelete])

  const currentFilters = () => {
    const numeric = {}
    for (const f of NUMERIC_FILTER_DEFS) {
      const nf = numericFilters[f.key]
      if (nf?.op) {
        numeric[`${f.key}Op`] = nf.op
        if (nf.value !== undefined && nf.value !== '') numeric[`${f.key}Value`] = nf.value
        if (nf.value2 !== undefined && nf.value2 !== '') numeric[`${f.key}Value2`] = nf.value2
      }
    }
    return {
      q: search || undefined,
      from: from || undefined,
      to: to || undefined,
      ...filters,
      ...numeric,
    }
  }

  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }))

  // Guards against a slower, older request's response landing AFTER a newer
  // one's and overwriting the table with stale/mismatched rows — e.g.
  // switching pageSize to 5000 then immediately changing page: the first
  // (slow) response must not clobber the second (fast) one just because it
  // resolves later.
  const requestSeq = useRef(0)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    const seq = ++requestSeq.current
    setLoading(true)
    try {
      const res = await companyApi.list({ page: p, pageSize: size, ...currentFilters() })
      if (seq !== requestSeq.current) return
      setRows(res.data || [])
      setTotal(res.total || 0)
      setTotalEstimated(!!res.totalEstimated)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
    } catch (err) {
      if (seq !== requestSeq.current) return
      toast.error(err.message)
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [filters, numericFilters, from, to])

  // Filter picker options — fetched once on mount (and again after a bulk
  // create/update, which can introduce new distinct values), not on every
  // page/filter change. See getCompanyFacets in masterController.js.
  const loadFacets = async (fresh = false) => {
    try {
      const res = await companyApi.facets(fresh)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      toast.error(err.message)
    }
  }
  useEffect(() => { loadFacets() }, [])

  const doExport = async () => {
    setExporting(true)
    try {
      const res = await companyApi.export(currentFilters())
      toast.success(res.message)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExporting(false)
    }
  }

  const doExportSelected = async () => {
    setExportingSelected(true)
    try {
      const res = await companyApi.export({ companyIds: [...selectedIds] })
      toast.success(res.message)
      setSelectedIds(new Set())
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExportingSelected(false)
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      if (deleteTarget === 'selected') {
        const res = await companyApi.removeMany([...selectedIds])
        toast.success(res.message)
        setSelectedIds(new Set())
      } else {
        const res = await companyApi.remove(deleteTarget.id)
        toast.success(res.message)
      }
      setDeleteTarget(null)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDeleting(false)
    }
  }

  const onBulkUpdateFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const res = await companyApi.bulkUpdate(file)
      toast.success(res.message)
      if (res.errorCsv) downloadCsv(res.errorFileName || 'upload-errors.csv', res.errorCsv)
      await load(page)
      // New uploads can add new filter values — rebuild them in the background.
      loadFacets(true)
    } catch (err) {
      toast.error(err.message)
      if (err.data?.errorCsv) downloadCsv(err.data.errorFileName || 'upload-errors.csv', err.data.errorCsv)
    } finally {
      setUploading(false)
    }
  }

  const onBulkCreateFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBulkCreating(true)
    try {
      const res = await companyApi.bulkCreate(file)
      toast.success(res.message || `${res.created} companies created.`)
      if (res.errorCsv) downloadCsv(res.errorFileName || 'bulk-create-errors.csv', res.errorCsv)
      await load(1)
      // New uploads can add new filter values — rebuild them in the background.
      loadFacets(true)
    } catch (err) {
      toast.error(err.message)
      if (err.data?.errorCsv) downloadCsv(err.data.errorFileName || 'bulk-create-errors.csv', err.data.errorCsv)
    } finally {
      setBulkCreating(false)
    }
  }

  const openCreate = () => {
    setDuplicate(null)
    setFormOpen(true)
  }

  const submitCreate = async (form) => {
    try {
      const res = await companyApi.create(form)
      toast.success(`Company "${res.company.seller_name}" created.`)
      setFormOpen(false)
      setDuplicate(null)
      await load(1)
    } catch (err) {
      if (err.status === 409 && err.data?.existingCompany) {
        setDuplicate(err.data.existingCompany)
      } else {
        toast.error(err.message)
      }
    }
  }

  return (
    <div>
      <ListPageHeader
        title="Company"
        subtitle="Export, edit the properties you need to change, then re-upload the same file to update them in bulk."
        count={total}
        onAdd={can('companies', 'create') ? openCreate : undefined}
        addLabel="Add Company"
        onApply={() => load(1)}
        extraFilters={(
          <>
            <DateRangeFilter onChange={({ from: f, to: t }) => { setFrom(f); setTo(t); setPage(1) }} />
            {FILTER_DEFS.map((f) => {
              const rawOptions = facets[f.key] || []
              const options = f.format ? rawOptions.map((v) => ({ value: v, label: f.format(v) })) : rawOptions
              return <MultiSelect key={f.key} label={f.label} value={filters[f.key] || []} options={options} onChange={(v) => { setFilter(f.key)(v); setPage(1) }} />
            })}
            {NUMERIC_FILTER_DEFS.map((f) => (
              <NumericFilter
                key={f.key}
                label={f.label}
                value={numericFilters[f.key]}
                onChange={(v) => { setNumericFilters((nf) => ({ ...nf, [f.key]: v })); setPage(1) }}
              />
            ))}
          </>
        )}
      />
      <Card>
        <TableToolbar
          search={search}
          onSearch={setSearch}
          onApply={() => load(1)}
          right={(
            <>
              {/* Export / Download Template / Bulk Create / Bulk Update are
                  BA-only now (companies.create — only BA and Root have it) —
                  everyone else gets View + Add Contact and nothing else here. */}
              {can('companies', 'create') && selectedIds.size > 0 && (
                <Button icon={Download} loading={exportingSelected} onClick={doExportSelected}>
                  Export Selected ({selectedIds.size})
                </Button>
              )}
              {can('companies', 'create') && (
                <>
                  <Button variant="secondary" icon={Download} loading={exporting} onClick={doExport}>Export</Button>
                  <Button variant="secondary" icon={FileDown} onClick={companyApi.downloadCreateTemplate}>Bulk Create Template</Button>
                  <label className="inline-flex cursor-pointer items-center">
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onBulkCreateFile} disabled={bulkCreating} />
                    <span className="inline-flex h-10 items-center gap-2 border border-ink-300 dark:border-white/10 bg-transparent px-3.5 text-xs font-bold uppercase tracking-wide text-ink-700 dark:text-ink-200 transition-colors hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400">
                      <Upload size={15} className="text-brand-500" /> {bulkCreating ? 'Creating…' : 'Bulk Create'}
                    </span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center">
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onBulkUpdateFile} disabled={uploading} />
                    <span className="inline-flex h-10 items-center gap-2 border border-ink-300 dark:border-white/10 bg-transparent px-3.5 text-xs font-bold uppercase tracking-wide text-ink-700 dark:text-ink-200 transition-colors hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400">
                      <Upload size={15} className="text-brand-500" /> {uploading ? 'Updating…' : 'Bulk Update'}
                    </span>
                  </label>
                </>
              )}
              {canDelete && selectedIds.size > 0 && (
                <Button variant="danger" icon={Trash2} onClick={() => setDeleteTarget('selected')}>
                  Delete ({selectedIds.size})
                </Button>
              )}
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/companies/${r.id}`)} emptyTitle="No companies yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} estimated={totalEstimated} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <CompanyForm
        open={formOpen}
        onClose={() => { setFormOpen(false); setDuplicate(null) }}
        onSubmit={submitCreate}
        duplicate={duplicate}
        onDismissDuplicate={(dup) => {
          if (dup) {
            setFormOpen(false)
            navigate(`/companies/${dup.id}`)
          }
          setDuplicate(null)
        }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete selected Companies?"
        description={`${selectedIds.size} compan${selectedIds.size === 1 ? 'y' : 'ies'} — and everything wired to them (Master Data, Contacts, and any Lead, Account, or Deal) — will be permanently removed. This cannot be undone.`}
      />
    </div>
  )
}
