import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Info, Building2, Contact2, CalendarClock, FileSignature, Radio, UserPlus } from 'lucide-react'
import { dealApi, meetingApi, insertionOrderApi, liveAccountApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Breadcrumbs from '../../components/ui/Breadcrumbs'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { InfoGrid } from '../../components/DetailSection'
import RelatedList from '../../components/RelatedList'
import ActivityTimeline from '../../components/ActivityTimeline'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DealForm from './DealForm'
import MeetingForm from '../meetings/MeetingForm'
import InsertionOrderForm from '../insertionOrders/InsertionOrderForm'
import AssignDialog from '../../components/AssignDialog'
import EmailThread from '../../components/EmailThread'
import SigningProcedure from '../../components/SigningProcedure'
import NotFound from '../../pages/NotFound'
import { formatDate, formatDateTime } from '../../utils/date'

const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

export default function DealDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const toast = useToast()
  const [deal, setDeal] = useState(null)
  const [primaryContact, setPrimaryContact] = useState(null)
  const [activities, setActivities] = useState([])
  const [meetings, setMeetings] = useState([])
  const [ios, setIos] = useState([])
  const [liveAccount, setLiveAccount] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [version, setVersion] = useState(0)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [meetingOpen, setMeetingOpen] = useState(false)
  const [ioOpen, setIoOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)

  const load = async () => {
    try {
      const res = await dealApi.get(id)
      setDeal(res.deal)
      setPrimaryContact(res.primaryContact || null)
      setActivities(res.activities || [])
      if (res.deal?.lead_id) {
        const meetingsRes = await meetingApi.list({ leadId: res.deal.lead_id, pageSize: 100 })
        setMeetings(meetingsRes.data || [])
      } else {
        setMeetings([])
      }
      const [iosRes, liveRes] = await Promise.all([
        insertionOrderApi.list({ dealId: res.deal.id, pageSize: 100 }).catch(() => ({ data: [] })),
        liveAccountApi.list({ pageSize: 500 }).catch(() => ({ data: [] })),
      ])
      setIos(iosRes.data || [])
      setLiveAccount((liveRes.data || []).find((la) => la.deal_id === res.deal.id) || null)
    } catch (err) {
      if (err.status === 404) setNotFound(true)
      else toast.error(err.message)
    } finally {
      setLoaded(true)
    }
  }

  useEffect(() => { load() }, [id])

  if (!loaded) return <p className="p-6 text-sm text-ink-500">Loading deal…</p>
  if (notFound || !deal) return <NotFound />

  const refresh = () => { load(); setVersion((v) => v + 1) }

  const handleUpdate = async (data) => {
    await dealApi.update(deal.id, data)
    toast.success('Deal updated.')
    setEditOpen(false)
    load()
  }
  const handleDelete = async () => {
    try {
      await dealApi.remove(deal.id)
      toast.success('Deal deleted.')
      navigate('/deals')
    } catch (err) {
      toast.error(err.message)
      setDeleteOpen(false)
    }
  }
  const handleStageChange = async (e) => {
    const newStage = e.target.value
    try {
      await dealApi.update(deal.id, {
        dealName: deal.deal_name, primaryContactId: deal.primary_contact_id, dealOwnerName: deal.deal_owner_name,
        dealType: deal.deal_type, tapmindSolution: deal.tapmind_solution, currentMrr: deal.current_mrr,
        notes: deal.notes, stage: newStage,
      })
      toast.info(`Stage updated to ${newStage}.`)
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }
  const handleMeetingCreate = async (data, opts = {}) => {
    try {
      await meetingApi.create(data)
      toast.success('Meeting created.')
      if (!opts.keepOpen) setMeetingOpen(false)
      await load()
      return true
    } catch (err) {
      toast.error(err.message)
      return false
    }
  }
  const handleIoCreate = async (data) => {
    try {
      await insertionOrderApi.create(data)
      toast.success('Insertion order created.')
      setIoOpen(false)
      load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div className="tm-bg tm-bg--proposal">
      <Breadcrumbs items={[{ label: 'Deals', to: '/deals' }, { label: deal.deal_name }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{deal.deal_name}</h1>
            <Badge>{deal.stage}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{deal.id} · {deal.account_name}</p>
        </div>
        <div className="flex items-center gap-2">
          {deal.account_id && (
            <Button variant="secondary" icon={Building2} onClick={() => navigate(`/accounts/${deal.account_id}`)}>Open Account</Button>
          )}
          {can('deals', 'edit') && (
            <div className="w-40"><Select value={deal.stage} onChange={handleStageChange}>{DEAL_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></div>
          )}
          {can('deals', 'edit') && <Button variant="secondary" icon={UserPlus} onClick={() => setAssignOpen(true)}>Assign</Button>}
          {can('deals', 'edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
          {can('deals', 'delete') && <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Deal Information" icon={Info} />
            <CardBody>
              <InfoGrid items={[
                { label: 'Deal Owner', value: deal.deal_owner_name },
                { label: 'Assigned to', value: deal.assigned_to_name ? `${deal.assigned_to_name} (${deal.assigned_team || ''})` : 'Unassigned' },
                { label: 'Deal Type', value: deal.deal_type },
                { label: 'TapMind Solution', value: deal.tapmind_solution },
                { label: 'Current MRR', value: deal.current_mrr },
                { label: 'Created', value: `${formatDate(deal.created_at)} by ${deal.created_by_name || '—'}` },
                { label: 'Last Updated', value: formatDate(deal.updated_at) },
              ]} />
              {deal.notes && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Notes</p>
                  <p className="mt-1 text-sm text-ink-700 dark:text-ink-200">{deal.notes}</p>
                </div>
              )}
            </CardBody>
          </Card>

          {can('meetings', 'view') && (
          <RelatedList
            title="Meetings" icon={CalendarClock} items={meetings} onAdd={can('meetings', 'create') ? () => setMeetingOpen(true) : undefined} addLabel="Log Meeting"
            emptyText="No meetings logged for this deal yet."
            renderItem={(m) => (
              <button onClick={() => navigate(`/meetings/${m.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{m.title}</p><p className="text-xs text-ink-400 dark:text-ink-500">{formatDateTime(m.date_time)}</p></div>
                <Badge>{m.status}</Badge>
              </button>
            )}
          />
          )}

          {can('insertionOrders', 'view') && (
          <RelatedList
            title="Insertion Orders" icon={FileSignature} items={ios} onAdd={can('insertionOrders', 'create') ? () => setIoOpen(true) : undefined} addLabel="Create IO"
            emptyText="No insertion orders for this deal yet."
            renderItem={(io) => (
              <button onClick={() => navigate(`/insertion-orders/${io.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{io.id}</p><p className="text-xs text-ink-400 dark:text-ink-500">{io.version}</p></div>
                <Badge>{io.status}</Badge>
              </button>
            )}
          />
          )}

          <SigningProcedure deal={deal} ios={ios} />

          <EmailThread deal={deal} onLogged={refresh} />
        </div>

        <div className="space-y-5">
          {primaryContact && can('contacts', 'view') && (
            <Card>
              <CardHeader title="Primary Lead Contact" icon={Contact2} />
              <CardBody><button onClick={() => navigate(`/contacts/${primaryContact.id}`)} className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{primaryContact.first_name} {primaryContact.last_name || ''}</button></CardBody>
            </Card>
          )}
          {liveAccount && can('liveAccounts', 'view') && (
            <Card>
              <CardHeader title="Live Account" icon={Radio} />
              <CardBody><button onClick={() => navigate(`/live-accounts/${liveAccount.id}`)} className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{liveAccount.account_name}</button></CardBody>
            </Card>
          )}
          <ActivityTimeline activities={activities} />
        </div>
      </div>

      <DealForm open={editOpen} onClose={() => setEditOpen(false)} onSubmit={handleUpdate} initial={deal} user={user} />
      <MeetingForm open={meetingOpen} onClose={() => setMeetingOpen(false)} onSubmit={handleMeetingCreate} user={user} lockLeadId={deal.lead_id} />
      <InsertionOrderForm open={ioOpen} onClose={() => setIoOpen(false)} onSubmit={handleIoCreate} user={user} lockAccountId={deal.account_id} lockDealId={deal.id} />
      <AssignDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        record={deal}
        moduleName="Deal"
        onAssigned={async ({ assignee }) => {
          try {
            await dealApi.assign(deal.id, { assigneeId: assignee.id })
            toast.success(`Deal assigned to ${assignee.name}.`)
            setAssignOpen(false)
            load()
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="Delete this deal?" description={`"${deal.deal_name}" will be permanently removed.`} />
    </div>
  )
}
