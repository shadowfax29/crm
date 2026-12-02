import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Users } from 'lucide-react'
import { strategyApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import ActivityTimeline from '../../components/ActivityTimeline'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import ColumnPicker, { useColumnVisibility } from '../../components/ColumnPicker'
import StarRating from '../../components/ui/StarRating'
import PlatformTag, { OsTypeTag } from '../../components/ui/PlatformTag'
import CompanyLogo from '../../components/ui/CompanyLogo'
import { formatDate } from '../../utils/date'
import { formatCompactNumber } from '../../utils/format'

export default function StrategyDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const [strategy, setStrategy] = useState(null)
  const [activities, setActivities] = useState([])
  const [contactsView, setContactsView] = useState(null)
  // The full match list already arrives in one response (strategy results
  // are bounded, nowhere near Master Data's 50k+ scale) — paginated
  // entirely client-side by slicing what's already in memory, no extra
  // round trip needed.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  useEffect(() => {
    strategyApi.get(id)
      .then((res) => {
        setStrategy(res.strategy)
        setActivities(
          (res.activities || []).map((a) => ({
            ...a,
            createdAt: a.createdAt || a.created_at,
          }))
        )
      })
      .catch((err) => toast.error(err.message))
  }, [id])

  // Must stay above the early-return below so these hooks always run in the
  // same order regardless of loading state (Rules of Hooks) — this is what
  // was causing the blank-page crash when opening a strategy from the table.
  const columns = useMemo(() => [
    { key: 'seller_name', header: 'Company', main: true, render: (c) => (
      <div className="flex items-center gap-2">
        <CompanyLogo website={c.app_website} name={c.seller_name} />
        <div><span className="font-medium">{c.seller_name}</span><span className="block text-xs text-ink-400">{c.id}</span></div>
      </div>
    ) },
    { key: 'created_at', header: 'Uploaded', main: true, render: (c) => formatDate(c.created_at) },
    { key: 'status', header: 'Status', main: true, render: (c) => <Badge>{c.status}</Badge> },
    { key: 'app_name', header: 'App Name', main: true, render: (c) => c.app_name || '—' },
    { key: 'inventory_type', header: 'Inventory', main: true, render: (c) => c.inventory_type || '—' },
    { key: 'app_type', header: 'OS Type', main: true, render: (c) => <OsTypeTag value={c.app_type} /> },
    { key: 'gam_partner', header: 'GAM Partner', main: true, render: (c) => c.gam_partner || '—' },
    { key: 'publisher_country', header: 'HQ Country', main: true, render: (c) => c.publisher_country || '—' },
    { key: 'tier', header: 'Tier', main: true, render: (c) => c.tier || '—' },
    { key: 'category', header: 'Category', main: true, render: (c) => c.category || '—' },
    { key: 'contact_count', header: 'Contacts', main: true, render: (c) => (
      (c.contacts?.length ?? c.contact_count ?? 0) > 0 ? (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setContactsView(c) }}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
        >
          <Users size={13} /> {c.contacts?.length ?? c.contact_count} contact{(c.contacts?.length ?? c.contact_count) === 1 ? '' : 's'}
        </button>
      ) : '—'
    ) },
    { key: 'property_count', header: 'Properties', main: true, render: (c) => c.property_count ?? 0 },
    { key: 'domain_bundle_id', header: 'Domain / Bundle', main: true, render: (c) => c.domain_bundle_id || '—' },
    { key: 'dau', header: 'DAU', main: true, render: (c) => formatCompactNumber(c.dau) },
    { key: 'mau', header: 'MAU', main: true, render: (c) => formatCompactNumber(c.mau) },
    { key: 'mediation', header: 'Mediation Platform', main: true, render: (c) => <PlatformTag value={c.mediation} /> },
    { key: 'sdk_adapters', header: 'ThirdParty SDK', main: true, render: (c) => <PlatformTag value={c.sdk_adapters} variant="sdk" /> },
    { key: 'installs', header: 'LifeTime Installs', main: true, render: (c) => formatCompactNumber(c.installs) },
    { key: 'rating', header: 'Rating', main: true, render: (c) => <StarRating value={c.rating} /> },
    { key: 'app_website', header: 'Website', main: true, render: (c) => c.app_website || '—' },
    { key: 'developer_company_url', header: 'Developer URL', main: false, render: (c) => <span className="max-w-[180px] truncate text-xs block">{c.md_developer_company_url || c.developer_company_url || '—'}</span> },
    { key: 'top_3_countries', header: 'Top 3 Countries', main: false, render: (c) => c.top_3_countries || '—' },
    { key: 'reviews', header: 'Reviews', main: false, render: (c) => formatCompactNumber(c.reviews) },
    { key: 'content_rating', header: 'Content Rating', main: false, render: (c) => c.content_rating || '—' },
    { key: 'in_app_purchase', header: 'In-App Purchase', main: false, render: (c) => c.in_app_purchase || '—' },
    { key: 'contains_ads', header: 'Contains Ads', main: false, render: (c) => c.contains_ads || '—' },
    { key: 'using_gam', header: 'Using GAM', main: false, render: (c) => c.using_gam || '—' },
    { key: 'md_active_status', header: 'Active Status', main: false, render: (c) => c.md_active_status || '—' },
    { key: 'last_30_days_downloads', header: 'Last 30 Days Downloads', main: false, render: (c) => c.last_30_days_downloads || '—' },
    { key: 'lead_assigned_by', header: 'Lead Assigned By', main: false, render: (c) => c.lead_assigned_by || '—' },
    { key: 'provided_to', header: 'Provided To', main: false, render: (c) => c.provided_to || '—' },
    { key: 'ads_txt_url', header: 'Ads.txt URL', main: false, render: (c) => <span className="max-w-[180px] truncate text-xs block">{c.ads_txt_url || '—'}</span> },
    { key: 'date_of_lead_provided', header: 'Lead Provided Date', main: false, render: (c) => formatDate(c.date_of_lead_provided) },
  ], [])

  const { visibleColumns, extra, toggle, selectAll, clearAll, allColumns: cols } = useColumnVisibility('strategy-companies', columns)

  if (!strategy) return <p className="p-6 text-sm text-ink-500">Loading strategy…</p>

  const companies = strategy.liveCompanies || []
  const filters = strategy.filters || {}

  return (
    <div>
      <button type="button" onClick={() => navigate('/strategies')} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-brand-600">
        <ArrowLeft size={14} /> Strategy
      </button>

      <div className="mb-5">
        <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{strategy.name}</h1>
        <p className="mt-1 text-xs text-ink-400">{strategy.id}</p>
        <p className="mt-2 text-sm text-ink-500">
          Created by {strategy.exported_by_name}
          {strategy.exported_by_team ? ` · ${strategy.exported_by_team}` : ''}
          {' · '}
          {formatDate(strategy.created_at)}
          {' · '}
          {strategy.frequency === 'weekly' ? `Weekly (${strategy.weeklyTarget}/week)` : `Daily (${strategy.dailyTarget}/day)`}
        </p>
        {!strategy.canEdit && strategy.lockMessage && (
          <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400">{strategy.lockMessage}</p>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Download history" subtitle="Only updated when the Download button in the table is used" />
          <CardBody className="space-y-2 text-sm">
            <p><span className="text-ink-400">Companies downloaded (last cycle):</span> {strategy.company_count || 0}</p>
            <p><span className="text-ink-400">File:</span> {strategy.file_name || '— not downloaded yet —'}</p>
            {/* The full company list already appears properly, paginated, in
                the "Matching companies" table below — repeating it here as a
                raw unstyled ID list added nothing and was unreadable past a
                few dozen rows. */}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Filters used" />
          <CardBody>
            {(() => {
              const hasValue = (v) => (Array.isArray(v) ? v.length > 0 : !!v)
              const active = Object.entries(filters).filter(([, v]) => hasValue(v))
              if (!active.length) return <p className="text-sm text-ink-400">No filters — matches every company</p>
              return (
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  {active.map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs uppercase text-ink-400">{k}</dt>
                      <dd className="font-medium text-ink-800 dark:text-ink-100">{Array.isArray(v) ? v.join(', ') : String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )
            })()}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader
          title="Matching companies"
          subtitle={`${strategy.matchCount ?? companies.length} companies currently match these filters — live, shown whether or not this strategy has been downloaded`}
          action={<ColumnPicker allColumns={cols} extra={extra} toggle={toggle} selectAll={selectAll} clearAll={clearAll} />}
        />
        <CardBody className="overflow-x-auto p-0">
          <Table
            columns={visibleColumns}
            data={companies.slice((page - 1) * pageSize, page * pageSize)}
            emptyTitle="No companies match these filters"
            fixedHeight
            visibleRows={10}
          />
          <Pagination
            page={page}
            pageCount={Math.max(1, Math.ceil(companies.length / pageSize))}
            total={companies.length}
            pageSize={pageSize}
            onChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
          />
        </CardBody>
      </Card>

      {user?.isRoot && (
        <div className="mt-5">
          <ActivityTimeline activities={activities} />
        </div>
      )}

      <Modal
        open={!!contactsView}
        onClose={() => setContactsView(null)}
        title={contactsView?.seller_name}
        subtitle={`${contactsView?.contacts?.length ?? 0} contact(s) — viewable here without downloading`}
      >
        <div className="space-y-2">
          {(contactsView?.contacts || []).map((ct) => (
            <div key={ct.id} className="rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2.5">
              <p className="font-semibold text-ink-900 dark:text-white">{ct.first_name} {ct.last_name || ''}</p>
              <p className="text-xs text-ink-400">{ct.designation || '—'}{ct.department ? ` · ${ct.department}` : ''}</p>
              <div className="mt-1.5 grid grid-cols-1 gap-1 text-sm text-ink-700 dark:text-ink-200 sm:grid-cols-2">
                <p><span className="text-ink-400">Email:</span> {ct.email || '—'}</p>
                <p><span className="text-ink-400">Phone:</span> {ct.country_code ? `${ct.country_code} ` : ''}{ct.contact_no || '—'}</p>
                <p><span className="text-ink-400">Country:</span> {ct.poc_country || '—'}</p>
                <p><span className="text-ink-400">LinkedIn:</span> {ct.linkedin_id || '—'}</p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  )
}
