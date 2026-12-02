import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Download, Eye, Plus, Pencil, Lock } from 'lucide-react'
import { strategyApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card, CardBody } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Button from '../../components/ui/Button'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Modal from '../../components/ui/Modal'
import MultiSelect from '../../components/ui/MultiSelect'
import NumericFilter from '../../components/ui/NumericFilter'
import { formatDate, formatDateTime } from '../../utils/date'
import { formatCompactNumber } from '../../utils/format'

function downloadCsv(fileName, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

const EMPTY_FACETS = {
  inventoryTypes: [], appTypes: [], gamPartners: [], countries: [], tiers: [], statuses: [], categories: [],
  contactCategories: ['Qualified', 'Generic'], pocCountries: [], designations: [],
  companies: [], appNames: [], mediations: [], sdkAdapters: [], daus: [], maus: [], installsList: [], ratings: [],
  domainBundleIds: [], websites: [], contacts: [],
  leadAssignedBys: [], providedTos: [], adsTxtUrls: [], developerCompanyUrls: [], last30DaysDownloadsList: [],
  top3Countries: [], inAppPurchases: [], containsAdsList: [], activeStatuses: [], reviewsList: [], contentRatings: [], usingGams: [],
}

const MULTI_FILTER_KEYS = [
  'companyId', 'contactId', 'inventoryType', 'appType', 'gamPartner', 'country', 'tier', 'status',
  'companyCategory', 'contactCategory', 'pocCountry', 'designation', 'appName', 'domainBundleId',
  'mediation', 'sdkAdapters', 'website', 'leadAssignedBy', 'providedTo', 'adsTxtUrl',
  'developerCompanyUrl', 'top3Countries', 'inAppPurchase', 'containsAds',
  'activeStatus', 'reviews', 'contentRating', 'usingGam',
]

// DAU/MAU/Last 30 Days Download/LifeTime Installs/Rating are numeric-
// operator filters (Equals/Greater Than/Between/Top 10), same component and
// param shape ({key}Op/{key}Value/{key}Value2) as Master Data and Company.
const NUMERIC_FILTER_KEYS = ['dau', 'mau', 'last30DaysDownloads', 'installs', 'rating']

const emptyFilters = () => ({
  ...Object.fromEntries(MULTI_FILTER_KEYS.map((k) => [k, []])),
  ...Object.fromEntries(NUMERIC_FILTER_KEYS.map((k) => [k, null])),
  dateOfLeadProvidedFrom: '', dateOfLeadProvidedTo: '',
})

// Grouped so 30+ filters stay scannable instead of one giant wall of pickers.
// `options` resolves a facets object -> the array MultiSelect needs; numeric
// facets (dau/installs) get compact-formatted labels via `format`.
const FILTER_GROUPS = [
  // Company and Master Data used to be two separate groups here, but
  // Company's own columns are just a snapshot of the same concepts Master
  // Data already tracks per property (inventory type, GAM partner, etc.) —
  // combined into one group, nothing lost.
  {
    title: 'Company / Master Data',
    fields: [
      { key: 'companyId', label: 'Seller / Company', facet: 'companies' },
      { key: 'inventoryType', label: 'Inventory', facet: 'inventoryTypes' },
      { key: 'appType', label: 'OS Type', facet: 'appTypes' },
      { key: 'country', label: 'HQ Country', facet: 'countries' },
      { key: 'tier', label: 'Tier', facet: 'tiers' },
      { key: 'companyCategory', label: 'Category', facet: 'categories' },
      { key: 'status', label: 'Status', facet: 'statuses' },
      { key: 'dau', label: 'DAU', numeric: true },
      { key: 'mau', label: 'MAU', numeric: true },
      { key: 'last30DaysDownloads', label: 'Last 30 Days Download', numeric: true },
      { key: 'mediation', label: 'Mediation Platform', facet: 'mediations' },
      { key: 'sdkAdapters', label: 'ThirdParty SDK', facet: 'sdkAdapters' },
      { key: 'top3Countries', label: 'Top 3 Countries', facet: 'top3Countries' },
      { key: 'inAppPurchase', label: 'In App Purchase', facet: 'inAppPurchases' },
      { key: 'containsAds', label: 'Contains Ads', facet: 'containsAdsList' },
      { key: 'activeStatus', label: 'Active Status', facet: 'activeStatuses' },
      { key: 'installs', label: 'LifeTime Installs', numeric: true },
      { key: 'rating', label: 'Rating', numeric: true },
      { key: 'usingGam', label: 'Using GAM', facet: 'usingGams' },
      { key: 'gamPartner', label: 'GAM Partner', facet: 'gamPartners' },
      { key: 'developerCompanyUrl', label: 'Developer Company URL', facet: 'developerCompanyUrls' },
      { key: 'appName', label: 'App Name', facet: 'appNames' },
      { key: 'domainBundleId', label: 'Domain / Bundle', facet: 'domainBundleIds' },
      { key: 'website', label: 'Website', facet: 'websites' },
      { key: 'reviews', label: 'Reviews', facet: 'reviewsList' },
      { key: 'contentRating', label: 'Content Rating', facet: 'contentRatings' },
    ],
  },
  {
    title: 'Contact / POC',
    fields: [
      { key: 'contactId', label: 'Contact', facet: 'contacts' },
      { key: 'contactCategory', label: 'Contact Category', facet: 'contactCategories' },
      { key: 'pocCountry', label: 'POC Country', facet: 'pocCountries' },
      { key: 'designation', label: 'Designation', facet: 'designations' },
    ],
  },
  {
    title: 'Lead Ops',
    fields: [
      { key: 'leadAssignedBy', label: 'Lead Assigned By', facet: 'leadAssignedBys' },
      { key: 'providedTo', label: 'Provided To', facet: 'providedTos' },
      { key: 'adsTxtUrl', label: 'Ads.txt URL', facet: 'adsTxtUrls' },
    ],
  },
]

function FilterPanel({ state, setState, facets }) {
  const set = (k) => (v) => setState((f) => ({ ...f, [k]: v }))
  return (
    <div className="space-y-3">
      {FILTER_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-400 dark:text-ink-500">{group.title}</p>
          <div className="flex flex-wrap gap-2">
            {group.fields.map((f) => {
              if (f.numeric) {
                return <NumericFilter key={f.key} label={f.label} value={state[f.key]} onChange={set(f.key)} />
              }
              const rawOptions = facets[f.facet] || []
              const options = f.format ? rawOptions.map((v) => (typeof v === 'object' ? v : { value: v, label: f.format(v) })) : rawOptions
              return (
                <MultiSelect key={f.key} label={f.label} value={state[f.key] || []} options={options} onChange={set(f.key)} />
              )
            })}
          </div>
        </div>
      ))}
      <div>
        <p className="mb-1.5 font-secondary text-[10.5px] font-semibold uppercase tracking-[0.2em] text-ink-400 dark:text-ink-500">Date of Lead Provided</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={state.dateOfLeadProvidedFrom || ''} onChange={(e) => set('dateOfLeadProvidedFrom')(e.target.value)} className="w-40" />
          <span className="text-xs text-ink-400">to</span>
          <Input type="date" value={state.dateOfLeadProvidedTo || ''} onChange={(e) => set('dateOfLeadProvidedTo')(e.target.value)} className="w-40" />
        </div>
      </div>
    </div>
  )
}

export default function StrategyList() {
  const { can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [listSearch, setListSearch] = useState('')
  const [facets, setFacets] = useState(EMPTY_FACETS)

  const [strategyName, setStrategyName] = useState('')
  const [frequency, setFrequency] = useState('daily')
  const [filters, setFilters] = useState(emptyFilters())
  const [matchCount, setMatchCount] = useState(null)
  const [creating, setCreating] = useState(false)
  const [downloadingId, setDownloadingId] = useState(null)
  const [exportedById, setExportedById] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [savedFacets, setSavedFacets] = useState({ exporters: [] })

  const [editOpen, setEditOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editFrequency, setEditFrequency] = useState('daily')
  const [editFilters, setEditFilters] = useState(emptyFilters())
  const [saving, setSaving] = useState(false)
  const [listLoading, setListLoading] = useState(true)

  const loadList = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setListLoading(true)
    try {
      const res = await strategyApi.list({
        page: p, pageSize: size, q: listSearch || undefined,
        exportedById: exportedById || undefined, from: dateFrom || undefined, to: dateTo || undefined,
      })
      setRows(res.data || [])
      setTotal(res.total || 0)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
      if (res.facets) setSavedFacets(res.facets)
    } finally {
      setListLoading(false)
    }
  }

  // NumericFilter's state shape ({op,value,value2}) is only for the UI —
  // the backend (and a saved strategy's stored `filters` JSON) expects the
  // flat {key}Op/{key}Value/{key}Value2 params, same as Master Data/Company.
  const serializeFilters = (f) => {
    const out = { ...f }
    for (const k of NUMERIC_FILTER_KEYS) {
      const nf = f[k]
      delete out[k]
      if (nf?.op) {
        out[`${k}Op`] = nf.op
        if (nf.value !== undefined && nf.value !== '') out[`${k}Value`] = nf.value
        if (nf.value2 !== undefined && nf.value2 !== '') out[`${k}Value2`] = nf.value2
      }
    }
    return out
  }

  const loadPreview = async (filterState) => {
    const res = await strategyApi.preview(serializeFilters(filterState))
    setMatchCount(res.matchCount ?? null)
  }

  useEffect(() => {
    loadPreview(filters).catch(() => {})
  }, [filters])

  // Filter picker options — fetched once on mount, not rebuilt on every
  // filter click. Used to come bundled with every preview call (~30
  // parallel DISTINCT scans per keystroke), which was the worst offender
  // for "Failed to fetch" under load. See getStrategyFacets in
  // strategyController.js.
  useEffect(() => {
    strategyApi.facets().then((res) => { if (res.facets) setFacets((f) => ({ ...f, ...res.facets })) }).catch((e) => toast.error(e.message))
  }, [])

  useEffect(() => { loadList(1).catch((e) => toast.error(e.message)) }, [exportedById, dateFrom, dateTo])

  const doCreate = async () => {
    if (!can('strategies', 'create')) {
      toast.error('You do not have permission to create a strategy.')
      return
    }
    if (!strategyName.trim()) {
      toast.error('Strategy name is required.')
      return
    }
    setCreating(true)
    try {
      const res = await strategyApi.create({ name: strategyName.trim(), filters: serializeFilters(filters), frequency })
      toast.success(res.message)
      setStrategyName('')
      setFilters(emptyFilters())
      setFrequency('daily')
      await loadList(1)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCreating(false)
    }
  }

  // A strategy saved before filters became multi-select stored plain scalar
  // values (e.g. gamPartner: "AdMob") — coerce those into single-item arrays
  // so MultiSelect's value.includes(...) never sees a non-array.
  const toArr = (v) => (Array.isArray(v) ? v : v ? [v] : [])
  // Mirror image of serializeFilters — turns a saved strategy's flat
  // {key}Op/{key}Value/{key}Value2 params back into NumericFilter's
  // {op,value,value2} shape for editing.
  const coerceFilters = (f = {}) => {
    const base = {
      ...emptyFilters(),
      ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, MULTI_FILTER_KEYS.includes(k) ? toArr(v) : v])),
    }
    for (const k of NUMERIC_FILTER_KEYS) {
      const op = f[`${k}Op`]
      base[k] = op ? { op, value: f[`${k}Value`] ?? '', value2: f[`${k}Value2`] ?? '' } : null
    }
    return base
  }

  const openEdit = (r) => {
    setEditingId(r.id)
    setEditName(r.name)
    setEditFrequency(r.frequency || 'daily')
    setEditFilters(coerceFilters(r.filters))
    setEditOpen(true)
  }

  const saveEdit = async () => {
    if (!editName.trim()) {
      toast.error('Strategy name is required.')
      return
    }
    setSaving(true)
    try {
      const res = await strategyApi.update(editingId, { name: editName.trim(), filters: serializeFilters(editFilters), frequency: editFrequency })
      toast.success(res.message)
      setEditOpen(false)
      setEditingId(null)
      await loadList(page)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Data lock: downloading a strategy's data claims those companies for 14
  // days, so the person doing it has to say what they're using the data for
  // — that reason is logged against every claim row and the activity trail.
  const [downloadTarget, setDownloadTarget] = useState(null)
  const [downloadAction, setDownloadAction] = useState('')

  const openDownload = (e, r) => {
    e.stopPropagation()
    setDownloadAction('')
    setDownloadTarget(r)
  }

  const confirmDownload = async () => {
    if (!downloadAction.trim()) {
      toast.error('Please enter the action you’re taking with this data.')
      return
    }
    const r = downloadTarget
    setDownloadingId(r.id)
    try {
      const res = await strategyApi.download(r.id, { action: downloadAction.trim() })
      downloadCsv(res.fileName, res.csv)
      toast.success(res.message || 'Download started')
      setDownloadTarget(null)
      await loadList(page)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDownloadingId(null)
    }
  }

  const frequencyLabel = (r) => (r.frequency === 'weekly' ? `Weekly · ${r.weeklyTarget}/week` : `Daily · ${r.dailyTarget}/day`)

  const columns = [
    { key: 'name', header: 'Strategy Name', render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: 'frequency', header: 'Frequency', render: (r) => (
      <div>
        <p>{frequencyLabel(r)}</p>
        {!r.canEdit && r.lockMessage && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"><Lock size={11} /> Locked for editing</p>
        )}
      </div>
    ) },
    { key: 'match_count', header: 'Companies', render: (r) => (
      <div>
        <p>{r.matchCount ?? 0} matching</p>
        {r.company_count > 0 && <p className="text-xs text-ink-400">{r.company_count} downloaded so far</p>}
      </div>
    ) },
    { key: 'exported_by_name', header: 'Created by', render: (r) => `${r.exported_by_name}${r.exported_by_team ? ` · ${r.exported_by_team}` : ''}` },
    { key: 'updated_by_name', header: 'Updated by', render: (r) => r.updated_by_name || '—' },
    { key: 'updated_at', header: 'Updated At', render: (r) => (r.updated_at ? formatDateTime(r.updated_at) : '—') },
    { key: 'created_at', header: 'Created At', render: (r) => formatDate(r.created_at) },
    { key: 'actions', header: 'Action', render: (r) => (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          title="View"
          onClick={() => navigate(`/strategies/${r.id}`)}
          className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800"
        >
          <Eye size={15} />
        </button>
        <button
          type="button"
          title={r.canEdit ? 'Edit' : r.lockMessage || 'Locked until next cycle'}
          disabled={!r.canEdit}
          onClick={() => openEdit(r)}
          className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-400"
        >
          <Pencil size={15} />
        </button>
        <button
          type="button"
          title={r.canDownload ? `Download (~${r.downloadTarget} companies)` : r.lockMessage || 'Not available right now'}
          disabled={downloadingId === r.id || !r.canDownload}
          onClick={(e) => openDownload(e, r)}
          className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 disabled:opacity-40"
        >
          <Download size={15} />
        </button>
      </div>
    ) },
  ]

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Strategy</h1>
        <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
          Set filters and a data frequency, name it, then download from the table below.
        </p>
      </div>

      <Card className="mb-6">
        <CardBody className="space-y-4">
          <FilterPanel state={filters} setState={setFilters} facets={facets} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Data Frequency" required hint="Weekly can only be set Mon–Wed">
              <Select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </Select>
            </FormField>
            <FormField label="Strategy name" required hint="Required before create">
              <Input value={strategyName} onChange={(e) => setStrategyName(e.target.value)} placeholder="e.g. India Tier-1 Gaming Q3" />
            </FormField>
          </div>
          {matchCount != null && (
            <p className="text-xs text-ink-500 dark:text-ink-400">{matchCount} companies currently match these filters.</p>
          )}
          {can('strategies', 'create') && (
            <div className="flex justify-end">
              <Button icon={Plus} loading={creating} onClick={doCreate}>
                Create
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <ListPageHeader
        title="Saved strategies"
        subtitle="Open a strategy to see its last downloaded data"
        count={total}
        onApply={() => loadList(1)}
        filters={[
          { key: 'exportedById', label: 'Created by', value: exportedById, options: savedFacets.exporters || [], onChange: setExportedById },
        ]}
        extraFilters={(
          <DateRangeFilter onChange={({ from: f, to: t }) => { setDateFrom(f); setDateTo(t) }} />
        )}
      />

      <Card>
        <TableToolbar search={listSearch} onSearch={setListSearch} onApply={() => loadList(1)} />
        <TableLoadingBar loading={listLoading} />
        <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/strategies/${r.id}`)} emptyTitle="No strategies created yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onChange={(p) => loadList(p)} onPageSizeChange={(size) => { setPageSize(size); loadList(1, size) }} />
      </Card>

      <Modal
        open={editOpen}
        onClose={() => { setEditOpen(false); setEditingId(null) }}
        size="xl"
        title="Edit Strategy"
        subtitle="Change filters, frequency, or the name — disabled once this cycle's data has been downloaded."
        footer={(
          <>
            <Button variant="secondary" onClick={() => { setEditOpen(false); setEditingId(null) }}>Cancel</Button>
            <Button loading={saving} onClick={saveEdit}>Save changes</Button>
          </>
        )}
      >
        <div className="space-y-4">
          <FilterPanel state={editFilters} setState={setEditFilters} facets={facets} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Data Frequency" required hint="Weekly can only be set Mon–Wed">
              <Select value={editFrequency} onChange={(e) => setEditFrequency(e.target.value)}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </Select>
            </FormField>
            <FormField label="Strategy name" required>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </FormField>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!downloadTarget}
        onClose={() => setDownloadTarget(null)}
        title="Confirm data usage"
        subtitle={`Downloading "${downloadTarget?.name}" claims these companies for you for 14 days.`}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setDownloadTarget(null)}>Cancel</Button>
            <Button icon={Download} loading={downloadingId === downloadTarget?.id} onClick={confirmDownload}>Download</Button>
          </>
        )}
      >
        <FormField label="What are you going to do with this data?" required hint="Logged against every company you download, for the audit trail.">
          <Textarea
            value={downloadAction}
            onChange={(e) => setDownloadAction(e.target.value)}
            placeholder="e.g. Cold outreach via email this week"
            rows={3}
          />
        </FormField>
      </Modal>
    </div>
  )
}
