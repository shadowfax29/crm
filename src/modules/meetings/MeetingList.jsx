import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Trash2, Plus, CalendarDays, Table2, CalendarClock, XCircle } from 'lucide-react'
import { meetingApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Pagination from '../../components/ui/Pagination'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import MeetingForm from './MeetingForm'
import { RescheduleMeetingModal, CancelMeetingDialog, canRescheduleMeeting, canCancelMeeting } from './MeetingActionDialogs'
import CalendarGrid from '../calendar/CalendarGrid'
import { formatDateTime } from '../../utils/date'
import { MEETING_STATUSES, MEETING_TYPES, MEETING_VARIANTS } from '../../constants/options'

export default function MeetingList() {
  const { user, can } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [meetingType, setMeetingType] = useState('')
  const [meetingVariant, setMeetingVariant] = useState('')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [mainView, setMainView] = useState('table')

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    setLoading(true)
    try {
      const res = await meetingApi.list({
        page: p, pageSize: size, q: search || undefined,
        status: status || undefined, meetingType: meetingType || undefined, meetingVariant: meetingVariant || undefined,
      })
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

  useEffect(() => { load(1).catch(() => {}) }, [status, meetingType, meetingVariant])

  const [rescheduleTarget, setRescheduleTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)

  const handleCreate = async (data, opts = {}) => {
    try {
      await meetingApi.create(data)
      toast.success(`Meeting "${data.title}" created.`)
      if (!opts.keepOpen) setFormOpen(false)
      await load(1)
      return true
    } catch (err) {
      toast.error(err.message)
      return false
    }
  }

  const handleDelete = async () => {
    try {
      await meetingApi.remove(deleteTarget.id)
      toast.success('Meeting deleted.')
      setDeleteTarget(null)
      await load(page)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const columns = [
    { key: 'title', header: 'Meeting', render: (r) => (
      <p className="font-semibold text-ink-900 dark:text-white">{r.title}</p>
    ) },
    { key: 'id', header: 'Meeting ID', render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'lead_name', header: 'Lead', render: (r) => r.lead_name || '—' },
    { key: 'poc', header: 'POC', render: (r) => (
      r.poc_first_name ? (
        <div>
          <p>{r.poc_first_name} {r.poc_last_name || ''}</p>
          <p className="text-xs text-ink-400">{r.poc_country || '—'}</p>
        </div>
      ) : '—'
    ) },
    { key: 'meeting_type', header: 'Purpose', render: (r) => r.meeting_type || '—' },
    { key: 'meeting_variant', header: 'Variant', render: (r) => r.meeting_variant || '—' },
    { key: 'assignee_names', header: 'Assigned To', render: (r) => r.assignee_names || '—' },
    { key: 'created_by_name', header: 'Created by', render: (r) => r.created_by_name || '—' },
    { key: 'date_time', header: 'Date & Time', render: (r) => formatDateTime(r.date_time) },
    { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
    { key: 'actions', header: 'Action', render: (r) => (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button title="View" onClick={() => navigate(`/meetings/${r.id}`)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 dark:hover:text-brand-400"><Eye size={15} /></button>
        {can('meetings', 'edit') && canRescheduleMeeting(r) && (
        <button title="Reschedule" onClick={() => setRescheduleTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600 dark:hover:text-brand-400"><CalendarClock size={15} /></button>
        )}
        {can('meetings', 'edit') && canCancelMeeting(r) && (
        <button title="Cancel meeting" onClick={() => setCancelTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"><XCircle size={15} /></button>
        )}
        {can('meetings', 'delete') && (
        <button title="Delete" onClick={() => setDeleteTarget(r)} className="rounded-md p-1.5 text-ink-400 dark:text-ink-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"><Trash2 size={15} /></button>
        )}
      </div>
    ) },
  ]

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">
            Meetings <span className="ml-1 font-secondary text-base font-medium normal-case tracking-normal text-ink-400 dark:text-ink-500">({total})</span>
          </h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Interactions between our team and lead POCs</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            icon={mainView === 'table' ? CalendarDays : Table2}
            onClick={() => setMainView((v) => (v === 'table' ? 'calendar' : 'table'))}
            title={mainView === 'table' ? 'Calendar View' : 'Table View'}
          >
            {mainView === 'table' ? 'Calendar View' : 'Table View'}
          </Button>
          {can('meetings', 'create') && <Button icon={Plus} onClick={() => setFormOpen(true)}>Add Meeting</Button>}
        </div>
      </div>

      {mainView === 'calendar' ? (
        <CalendarGrid onChanged={() => load(page)} />
      ) : (
        <>
          <ListPageHeader
            title="Scheduled Meetings"
            filters={[
              { key: 'status', label: 'Status', value: status, options: MEETING_STATUSES, onChange: (v) => { setStatus(v); setPage(1) } },
              { key: 'type', label: 'Purpose', value: meetingType, options: MEETING_TYPES, onChange: (v) => { setMeetingType(v); setPage(1) } },
              { key: 'variant', label: 'Variant', value: meetingVariant, options: MEETING_VARIANTS, onChange: (v) => { setMeetingVariant(v); setPage(1) } },
            ]}
          />
          <Card>
            <TableToolbar search={search} onSearch={setSearch} onApply={() => load(1)} />
            <TableLoadingBar loading={loading} />
            <Table columns={columns} data={rows} onRowClick={(r) => navigate(`/meetings/${r.id}`)} emptyTitle="No meetings found" fixedHeight visibleRows={10} />
            <Pagination page={page} pageCount={pageCount} onChange={(p) => load(p)} total={total} pageSize={pageSize} onPageSizeChange={(size) => { setPageSize(size); load(1, size) }} />
          </Card>
        </>
      )}

      <MeetingForm open={formOpen} onClose={() => setFormOpen(false)} onSubmit={handleCreate} user={user} />
      <RescheduleMeetingModal open={!!rescheduleTarget} meeting={rescheduleTarget} onClose={() => setRescheduleTarget(null)} onDone={() => load(page)} />
      <CancelMeetingDialog open={!!cancelTarget} meeting={cancelTarget} onClose={() => setCancelTarget(null)} onDone={() => load(page)} onReschedule={(m) => setRescheduleTarget(m)} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} title="Delete this meeting?" description={`"${deleteTarget?.title}" will be permanently removed.`} />
    </div>
  )
}
