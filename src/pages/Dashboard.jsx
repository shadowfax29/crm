import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Database, Building2, Contact2, Upload, ArrowUpRight, CalendarClock, RefreshCw } from 'lucide-react'
import { dashboardApi } from '../api/client'
import { useAuth } from '../context/AuthContext'
import StatCard from '../components/StatCard'
import DateRangeFilter from '../components/DateRangeFilter'
import Button from '../components/ui/Button'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import { formatDate } from '../utils/date'

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [range, setRange] = useState({ from: '', to: '' })
  const [refreshing, setRefreshing] = useState(false)

  const load = () => dashboardApi.get({ from: range.from, to: range.to }).then(setData).catch(() => setData(null))

  useEffect(() => { load() }, [range.from, range.to])

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      await load()
    } finally {
      setRefreshing(false)
    }
  }

  const m = data?.metrics || {}

  return (
    <div className="tm-bg tm-bg--qualify">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Welcome, {user?.name?.split(' ')[0]}</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Uploaded Master Data, Companies and Contacts overview.</p>
        </div>
        <div className="flex items-center gap-2">
          <DateRangeFilter onChange={setRange} />
          <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={onRefresh}>Refresh</Button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Master Data rows" value={m.masterDataRows ?? '—'} icon={Database} tint="brand" hint="Uploaded Excel rows" />
        <StatCard label="Companies" value={m.companies ?? '—'} icon={Building2} tint="violet" hint="Unique Seller Names" />
        <StatCard label="Contacts" value={m.contacts ?? '—'} icon={Contact2} tint="emerald" hint="Linked to companies" />
        <StatCard label="Leads" value={m.leads ?? 0} icon={ArrowUpRight} tint="amber" hint="From company conversion" />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Accounts" value={m.accounts ?? 0} icon={Building2} tint="violet" />
        <StatCard label="Deals" value={m.deals ?? 0} icon={ArrowUpRight} tint="emerald" />
        <StatCard label="Insertion Orders" value={m.insertionOrders ?? 0} icon={Upload} tint="amber" hint="Created with deals" />
        <StatCard label="Meetings" value={m.meetings ?? 0} icon={CalendarClock} tint="brand" hint="Logged in the selected range" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent uploads" subtitle="Bulk upload batches" />
          <CardBody>
            {!data?.recentBatches?.length ? (
              <p className="text-sm text-ink-400">No uploads yet. Go to Master Data → Bulk Upload.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.recentBatches.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2 border-b border-ink-100 dark:border-white/10 pb-2">
                    <div>
                      <p className="font-medium">{b.file_name || b.id}</p>
                      <p className="text-xs text-ink-400">{b.uploaded_by_name} · {b.success_rows}/{b.total_rows} rows</p>
                    </div>
                    <span className="text-xs text-ink-400">{formatDate(b.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => navigate('/master-data')} className="mt-3 text-xs font-semibold text-brand-600 hover:underline">
              Open Master Data →
            </button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Latest Master Data" />
          <CardBody>
            {!data?.recentMaster?.length ? (
              <p className="text-sm text-ink-400">Nothing uploaded yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.recentMaster.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <div>
                      <p className="font-medium">{r.seller_name}</p>
                      <p className="text-xs text-ink-400">{r.app_name || r.inventory_type || '—'}</p>
                    </div>
                    <button type="button" className="text-xs text-brand-600" onClick={() => navigate(`/companies/${r.company_id}`)}>
                      Company
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
