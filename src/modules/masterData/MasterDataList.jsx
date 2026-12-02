import React, { useEffect, useMemo, useRef, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Upload, RefreshCw, Download, Copy, Check, Trash2 } from 'lucide-react'
import { masterApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import ColumnPicker, { useColumnVisibility } from '../../components/ColumnPicker'
import MultiSelect from '../../components/ui/MultiSelect'
import NumericFilter from '../../components/ui/NumericFilter'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Pagination from '../../components/ui/Pagination'
import StarRating from '../../components/ui/StarRating'
import PlatformTag, { OsTypeTag } from '../../components/ui/PlatformTag'
import CompanyLogo from '../../components/ui/CompanyLogo'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDate } from '../../utils/date'
import { formatCompactNumber } from '../../utils/format'
import { downloadCsv } from '../../utils/csv'

// Mirrors MASTER_DATA_FILTERS in server/src/controllers/masterController.js
// exactly (param name + label) — every column shown in the table is
// filterable here, multi-select.
const FILTER_DEFS = [
  { key: 'companyId', label: 'Seller / Company' },
  { key: 'leadAssignedBy', label: 'Uploaded By' },
  { key: 'appName', label: 'App Name' },
  { key: 'inventoryType', label: 'Inventory' },
  { key: 'appType', label: 'OS Type' },
  { key: 'gamPartner', label: 'GAM Partner' },
  { key: 'domainBundleId', label: 'Domain / Bundle' },
  { key: 'appWebsite', label: 'Website' },
  { key: 'adsTxtUrl', label: 'ads.txt URL' },
  { key: 'developerCompanyUrl', label: 'Developer Company URL' },
  { key: 'country', label: 'HQ Country' },
  { key: 'mediation', label: 'Mediation Platform' },
  { key: 'sdkAdapters', label: 'ThirdParty SDK' },
  { key: 'top3Countries', label: 'Top 3 Countries' },
  { key: 'inAppPurchase', label: 'In App Purchase' },
  { key: 'containsAds', label: 'Contains Ads' },
  { key: 'category', label: 'Category' },
  { key: 'activeStatus', label: 'Active Status' },
  { key: 'tier', label: 'Tier' },
  { key: 'reviews', label: 'Reviews', format: formatCompactNumber },
  { key: 'contentRating', label: 'Content Rating' },
  { key: 'usingGam', label: 'Using GAM' },
]
// DAU/MAU/Last 30 Days Download/LifeTime Installs/Rating — numeric
// comparison filters (Equals/Greater Than/Between/Top 10…), not pickers;
// see NumericFilter.jsx. Mirrors NUMERIC_FILTER_COLUMNS server-side.
const NUMERIC_FILTER_DEFS = [
  { key: 'dau', label: 'DAU' },
  { key: 'mau', label: 'MAU' },
  { key: 'last30DaysDownloads', label: 'Last 30 Days Download' },
  { key: 'installs', label: 'LifeTime Installs' },
  { key: 'rating', label: 'Rating' },
]
const emptyFilters = () => Object.fromEntries(FILTER_DEFS.map((f) => [f.key, []]))
const emptyNumericFilters = () => Object.fromEntries(NUMERIC_FILTER_DEFS.map((f) => [f.key, null]))
const emptyFacets = () => Object.fromEntries(FILTER_DEFS.map((f) => [f.key, []]))

function CopyId({ id }) {
  const [copied, setCopied] = useState(false)
  const copy = async (e) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(id)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard unavailable */ }
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-secondary text-xs text-ink-600 dark:text-ink-300">
      {id}
      <button type="button" onClick={copy} className="rounded p-0.5 text-ink-400 hover:bg-ink-100 hover:text-brand-600 dark:hover:bg-ink-800" title="Copy ID">
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </span>
  )
}

export default function MasterDataList() {
  const { can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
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
  const [uploading, setUploading] = useState(false)
  const [downloadingTemplate, setDownloadingTemplate] = useState(false)
  const [exporting, setExporting] = useState(false)
  // Persists across page/filter changes, same as Company's own checkbox
  // export — lets BA pick specific rows across several searches/pages
  // before deleting/downloading just those.
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const canDelete = can('masterData', 'delete')

  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allColumns = useMemo(() => [
    ...(canDelete ? [{ key: '__select', header: (
      <input type="checkbox" checked={rows.length > 0 && rows.every((r) => selectedIds.has(r.id))} onChange={() => {
        const pageIds = rows.map((r) => r.id)
        const allSelected = pageIds.every((id) => selectedIds.has(id))
        setSelectedIds((prev) => {
          const next = new Set(prev)
          if (allSelected) pageIds.forEach((id) => next.delete(id))
          else pageIds.forEach((id) => next.add(id))
          return next
        })
      }} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label="Select all rows on this page" />
    ), main: true, render: (r) => (
      <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleRow(r.id)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 rounded border-ink-300 dark:border-white/10 text-brand-600 focus-ring" aria-label={`Select ${r.id}`} />
    ) }] : []),
    { key: 'created_at', header: 'Uploaded Date', main: true, render: (r) => formatDate(r.created_at) },
    { key: 'id', header: 'Master Data ID', main: true, render: (r) => <CopyId id={r.id} /> },
    { key: 'seller_name', header: 'Seller / Company', main: true, render: (r) => (
      <button type="button" className="flex items-center gap-2 text-left" onClick={() => navigate(`/companies/${r.company_id}`)}>
        <CompanyLogo website={r.app_website} name={r.seller_name} />
        <p className="font-semibold text-ink-900 dark:text-white hover:text-brand-600">{r.seller_name}</p>
      </button>
    ) },
    { key: 'company_id', header: 'Company ID', main: true, render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.company_id}</span> },
    { key: 'lead_assigned_by', header: 'Uploaded By', main: true, render: (r) => r.lead_assigned_by || '—' },
    { key: 'app_name', header: 'App Name', main: true, render: (r) => r.app_name || '—' },
    { key: 'inventory_type', header: 'Inventory', main: true },
    { key: 'app_type', header: 'OS Type', main: true, render: (r) => <OsTypeTag value={r.app_type} /> },
    { key: 'gam_partner', header: 'GAM Partner', main: true, render: (r) => r.gam_partner || '—' },
    { key: 'publisher_country', header: 'HQ Country', main: true },
    { key: 'contact_count', header: 'Contacts', main: true, render: (r) => r.contact_count ?? 0 },
    { key: 'domain_bundle_id', header: 'Domain / Bundle', main: true, render: (r) => <span className="text-xs">{r.domain_bundle_id || '—'}</span> },
    { key: 'tier', header: 'Tier', main: true, render: (r) => r.tier || '—' },
    { key: 'category', header: 'Category', main: true, render: (r) => r.category || '—' },
    { key: 'dau', header: 'DAU', main: true, render: (r) => formatCompactNumber(r.dau) },
    { key: 'mau', header: 'MAU', main: true, render: (r) => formatCompactNumber(r.mau) },
    { key: 'last_30_days_downloads', header: 'Last 30 Days Downloads', main: true, render: (r) => formatCompactNumber(r.last_30_days_downloads) },
    { key: 'mediation', header: 'Mediation Platform', main: true, render: (r) => <PlatformTag value={r.mediation} /> },
    { key: 'sdk_adapters', header: 'ThirdParty SDK', main: true, render: (r) => <PlatformTag value={r.sdk_adapters} variant="sdk" /> },
    { key: 'top_3_countries', header: 'Top 3 Countries', main: true, render: (r) => r.top_3_countries || '—' },
    { key: 'in_app_purchase', header: 'In App Purchase', main: true, render: (r) => r.in_app_purchase || '—' },
    { key: 'contains_ads', header: 'Contains Ads', main: true, render: (r) => r.contains_ads || '—' },
    { key: 'active_status', header: 'Active Status', main: true, render: (r) => r.active_status || '—' },
    { key: 'installs', header: 'LifeTime Installs', main: true, render: (r) => formatCompactNumber(r.installs) },
    { key: 'rating', header: 'Rating', main: true, render: (r) => <StarRating value={r.rating} /> },
    { key: 'reviews', header: 'Reviews', main: true, render: (r) => formatCompactNumber(r.reviews) },
    { key: 'content_rating', header: 'Content Rating', main: true, render: (r) => r.content_rating || '—' },
    { key: 'using_gam', header: 'Using GAM', main: true, render: (r) => r.using_gam || '—' },
    { key: 'app_website', header: 'Website', main: true, render: (r) => r.app_website || '—' },
    { key: 'ads_txt_url', header: 'ads.txt URL', main: true, render: (r) => r.ads_txt_url || '—' },
    { key: 'developer_company_url', header: 'Developer Company URL', main: true, render: (r) => r.developer_company_url || '—' },
  ], [navigate, canDelete, rows, selectedIds])

  const { visibleColumns, extra, toggle, selectAll, clearAll, allColumns: cols } = useColumnVisibility('master-data', allColumns)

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
      const params = { page: p, pageSize: size, ...filters }
      if (search) params.q = search
      if (from) params.from = from
      if (to) params.to = to
      for (const f of NUMERIC_FILTER_DEFS) {
        const nf = numericFilters[f.key]
        if (nf?.op) {
          params[`${f.key}Op`] = nf.op
          if (nf.value !== undefined && nf.value !== '') params[`${f.key}Value`] = nf.value
          if (nf.value2 !== undefined && nf.value2 !== '') params[`${f.key}Value2`] = nf.value2
        }
      }
      const res = await masterApi.list(params)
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

  // Filter picker options — fetched once on mount (and again after an
  // upload, which can introduce new distinct values), not on every
  // page/filter change. See getMasterDataFacets in masterController.js for
  // why bundling these into every list call was the actual cause of
  // "Failed to fetch" at real data scale.
  const loadFacets = async (fresh = false) => {
    try {
      const res = await masterApi.facets(fresh)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      toast.error(err.message)
    }
  }
  useEffect(() => { loadFacets() }, [])

  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }))

  const applySearch = () => load(1)

  const currentFilters = () => {
    const f = { ...filters }
    if (search) f.q = search
    if (from) f.from = from
    if (to) f.to = to
    for (const nf of NUMERIC_FILTER_DEFS) {
      const v = numericFilters[nf.key]
      if (v?.op) {
        f[`${nf.key}Op`] = v.op
        if (v.value !== undefined && v.value !== '') f[`${nf.key}Value`] = v.value
        if (v.value2 !== undefined && v.value2 !== '') f[`${nf.key}Value2`] = v.value2
      }
    }
    return f
  }

  const doExport = async () => {
    setExporting(true)
    try {
      const res = await masterApi.export(
        selectedIds.size ? { masterDataIds: [...selectedIds] } : currentFilters()
      )
      toast.success(res.message)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExporting(false)
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      if (deleteTarget === 'selected') {
        const res = await masterApi.removeMany([...selectedIds])
        toast.success(res.message)
        setSelectedIds(new Set())
      } else {
        const res = await masterApi.remove(deleteTarget.id)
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

  const onDownloadTemplate = async () => {
    setDownloadingTemplate(true)
    try {
      await masterApi.downloadTemplate()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const res = await masterApi.upload(file)
      toast.success(res.message || 'Upload complete')
      if (res.errorCsv) downloadCsv(res.errorFileName || 'upload-errors.csv', res.errorCsv)
      await load(1)
      // New uploads can add new filter values — rebuild them in the background.
      loadFacets(true)
    } catch (err) {
      toast.error(err.message)
      if (err.data?.errorCsv) downloadCsv(err.data.errorFileName || 'upload-errors.csv', err.data.errorCsv)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="tm-bg tm-bg--source">
      <ListPageHeader
        title="Master Data"
        subtitle="Uploaded rows are locked. Every column is filterable (multi-select) — Pagination + Columns (Select all) supported."
        count={total}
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
          onApply={applySearch}
          right={(
            <>
              <ColumnPicker allColumns={cols} extra={extra} toggle={toggle} selectAll={selectAll} clearAll={clearAll} />
              <Button variant="secondary" icon={RefreshCw} onClick={() => load()}>Refresh</Button>
              {can('masterData', 'create') && (
                <Button variant="secondary" icon={Download} loading={downloadingTemplate} onClick={onDownloadTemplate}>
                  Download Template
                </Button>
              )}
              {can('masterData', 'create') && (
                <Button variant="secondary" icon={Download} loading={exporting} onClick={doExport}>
                  {selectedIds.size > 0 ? `Bulk Download (${selectedIds.size})` : 'Bulk Download'}
                </Button>
              )}
              {canDelete && selectedIds.size > 0 && (
                <Button variant="danger" icon={Trash2} onClick={() => setDeleteTarget('selected')}>
                  Delete ({selectedIds.size})
                </Button>
              )}
              {can('masterData', 'create') && (
                <label className="inline-flex cursor-pointer items-center">
                  <input type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} disabled={uploading} />
                  <span className="inline-flex h-10 items-center gap-2 border border-brand-600 bg-brand-600 px-3.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-transparent hover:text-brand-600 dark:hover:text-brand-400">
                    <Upload size={15} /> {uploading ? 'Uploading…' : 'Bulk Upload'}
                  </span>
                </label>
              )}
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={visibleColumns} data={rows} emptyTitle="No master data yet — upload an Excel file" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} estimated={totalEstimated} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete selected Master Data rows?"
        description={`${selectedIds.size} row${selectedIds.size === 1 ? '' : 's'} will be permanently removed. This cannot be undone.`}
      />
    </div>
  )
}
