import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { masterLogApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import DateRangeFilter from '../../components/DateRangeFilter'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import { formatDate } from '../../utils/date'

function actionColor(action) {
  const a = String(action || '').toLowerCase()
  if (a.includes('fail') || a.includes('delete') || a === 'logout') return 'red'
  if (a.includes('create') || a === 'login' || a === 'exported') return 'green'
  if (a.includes('update') || a.includes('edit') || a.includes('assign')) return 'blue'
  return 'slate'
}

export default function MasterLogList() {
  const toast = useToast()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  // Server sends totalEstimated when an exact count over a huge filter was too slow.
  const [totalEstimated, setTotalEstimated] = useState(false)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [search, setSearch] = useState('')
  const [actorId, setActorId] = useState('')
  const [roleId, setRoleId] = useState('')
  const [module, setModule] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [facets, setFacets] = useState({ users: [], roles: [], modules: [], actions: [] })
  const [loading, setLoading] = useState(true)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const params = { page: p, pageSize: size }
      if (search) params.q = search
      if (actorId) params.actorId = actorId
      if (roleId) params.roleId = roleId
      if (module) params.module = module
      if (action) params.action = action
      if (from) params.from = from
      if (to) params.to = to
      const res = await masterLogApi.list(params)
      setRows(res.data || [])
      setTotal(res.total || 0)
      setTotalEstimated(!!res.totalEstimated)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
      if (res.facets) setFacets(res.facets)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(1)
  }, [actorId, roleId, module, action, from, to])

  const columns = [
    {
      key: 'created_at',
      header: 'Time',
      render: (r) => (
        <div>
          <p className="font-medium text-ink-800 dark:text-ink-100">{formatDate(r.created_at)}</p>
          <p className="text-[11px] text-ink-400">{r.created_at ? new Date(r.created_at).toLocaleTimeString() : '—'}</p>
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'User',
      render: (r) => (
        <div>
          <p className="font-semibold">{r.actor || '—'}</p>
          <p className="text-xs text-ink-400">{r.actor_email || r.actor_id || '—'}</p>
        </div>
      ),
    },
    {
      key: 'role_name',
      header: 'Role',
      render: (r) => r.role_name || r.actor_title || '—',
    },
    {
      key: 'module',
      header: 'Module',
      render: (r) => <Badge>{r.module}</Badge>,
    },
    {
      key: 'action',
      header: 'Activity',
      render: (r) => <Badge color={actionColor(r.action)}>{r.action}</Badge>,
    },
    {
      key: 'detail',
      header: 'Detail',
      render: (r) => (
        <div className="max-w-md">
          <p className="whitespace-pre-wrap break-words text-sm text-ink-700 dark:text-ink-200">{r.detail || "—"}</p>
          {r.record_label && (
            <p className="text-[11px] text-ink-400">{r.record_label} · {r.record_id}</p>
          )}
        </div>
      ),
    },
  ]

  return (
    <div>
      <ListPageHeader
        title="Master Log"
        subtitle="Root only — all non-view actions with user, role, module, and time."
        count={total}
        onApply={() => load(1)}
        filters={[
          {
            key: 'user',
            label: 'User',
            value: actorId,
            options: (facets.users || []).map((u) => ({ value: u.id, label: `${u.name} (${u.email})` })),
            onChange: (v) => { setActorId(v); setPage(1) },
          },
          {
            key: 'role',
            label: 'User role',
            value: roleId,
            options: (facets.roles || []).map((r) => ({ value: r.id, label: r.name })),
            onChange: (v) => { setRoleId(v); setPage(1) },
          },
          {
            key: 'module',
            label: 'Module',
            value: module,
            options: facets.modules || [],
            onChange: (v) => { setModule(v); setPage(1) },
          },
          {
            key: 'action',
            label: 'Activity',
            value: action,
            options: facets.actions || [],
            onChange: (v) => { setAction(v); setPage(1) },
          },
        ]}
        extraFilters={(
          <DateRangeFilter
            onChange={({ from: f, to: t }) => { setFrom(f); setTo(t); setPage(1) }}
          />
        )}
      />

      <Card>
        <TableToolbar search={search} onSearch={setSearch} onApply={() => load(1)} />
        <TableLoadingBar loading={loading} />
        <Table columns={columns} data={rows} emptyTitle="No activity logged yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} estimated={totalEstimated} pageSize={pageSize} onChange={(p) => load(p)} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
      </Card>
    </div>
  )
}
