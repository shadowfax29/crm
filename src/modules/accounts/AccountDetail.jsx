import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Info, Contact2, Handshake, CalendarClock, Radio, FileSignature, StickyNote, UserPlus } from 'lucide-react'
import { accountApi, contactApi, dealApi, meetingApi, liveAccountApi, insertionOrderApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Breadcrumbs from '../../components/ui/Breadcrumbs'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import FormField from '../../components/ui/FormField'
import Modal from '../../components/ui/Modal'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { InfoGrid } from '../../components/DetailSection'
import RelatedList from '../../components/RelatedList'
import ActivityTimeline from '../../components/ActivityTimeline'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import AccountForm from './AccountForm'
import ContactForm from '../contacts/ContactForm'
import MeetingForm from '../meetings/MeetingForm'
import AssignDialog from '../../components/AssignDialog'
import NotFound from '../../pages/NotFound'
import { formatDate, formatDateTime } from '../../utils/date'
import FormattedText from '../../components/ui/FormattedText'

export default function AccountDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const toast = useToast()
  const [account, setAccount] = useState(null)
  const [contacts, setContacts] = useState([])
  const [primaryContact, setPrimaryContact] = useState(null)
  const [activities, setActivities] = useState([])
  const [deals, setDeals] = useState([])
  const [meetings, setMeetings] = useState([])
  const [liveAccount, setLiveAccount] = useState(null)
  const [ios, setIos] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [version, setVersion] = useState(0)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [convertDealOpen, setConvertDealOpen] = useState(false)
  const [dealName, setDealName] = useState('')
  const [dealPrimaryContactId, setDealPrimaryContactId] = useState('')
  const [converting, setConverting] = useState(false)
  const [meetingOpen, setMeetingOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)

  const load = async () => {
    try {
      const res = await accountApi.get(id)
      setAccount(res.account)
      setContacts(res.contacts || [])
      setPrimaryContact(res.primaryContact || null)
      setActivities(res.activities || [])
      const dealRes = await dealApi.list({ accountId: id, pageSize: 100 })
      setDeals(dealRes.data || [])
      if (res.account?.lead_id) {
        const meetingsRes = await meetingApi.list({ leadId: res.account.lead_id, pageSize: 100 })
        setMeetings(meetingsRes.data || [])
      } else {
        setMeetings([])
      }
      const [liveRes, iosRes] = await Promise.all([
        liveAccountApi.list({ accountId: id, pageSize: 10 }).catch(() => ({ data: [] })),
        insertionOrderApi.list({ accountId: id, pageSize: 100 }).catch(() => ({ data: [] })),
      ])
      setLiveAccount((liveRes.data || [])[0] || null)
      setIos(iosRes.data || [])
    } catch (err) {
      if (err.status === 404) setNotFound(true)
      else toast.error(err.message)
    } finally {
      setLoaded(true)
    }
  }

  useEffect(() => { load() }, [id])

  if (!loaded) return <p className="p-6 text-sm text-ink-500">Loading account…</p>
  if (notFound || !account) return <NotFound />

  const refresh = () => { load(); setVersion((v) => v + 1) }

  const handleUpdate = async (data) => {
    await accountApi.update(account.id, data)
    toast.success('Account updated.')
    setEditOpen(false)
    load()
  }
  const handleDelete = async () => {
    try {
      await accountApi.remove(account.id)
      toast.success('Account deleted.')
      navigate('/accounts')
    } catch (err) {
      toast.error(err.message)
      setDeleteOpen(false)
    }
  }
  const handleContactCreate = async (data) => {
    await contactApi.create(data)
    toast.success('Contact created.')
    setContactOpen(false)
    load()
  }
  const openConvertDeal = () => {
    setDealName(`${account.account_name} — Deal`)
    setDealPrimaryContactId(account.primary_contact_id || '')
    setConvertDealOpen(true)
  }
  const handleConvertDeal = async () => {
    if (!dealName.trim()) { toast.error('Deal name is required.'); return }
    setConverting(true)
    try {
      const res = await accountApi.convertDeal(account.id, { dealName: dealName.trim(), primaryContactId: dealPrimaryContactId || undefined })
      toast.success(`Deal created: ${res.deal.deal_name}`)
      setConvertDealOpen(false)
      navigate(`/deals/${res.deal.id}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setConverting(false)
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

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Accounts', to: '/accounts' }, { label: account.account_name }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{account.account_name}</h1>
            <Badge>{account.status}</Badge>
            {liveAccount && <Badge color="violet" dot={false}>Live Account</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{account.id}{account.account_type ? ` · ${account.account_type}` : ''}{account.country ? ` · ${account.country}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('accounts', 'edit') && <Button variant="secondary" icon={UserPlus} onClick={() => setAssignOpen(true)}>Assign</Button>}
          {can('accounts', 'edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
          {can('accounts', 'delete') && <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Account Information" icon={Info} />
            <CardBody>
              <InfoGrid items={[
                { label: 'Legal Name', value: account.legal_name },
                { label: 'Website', value: account.website },
                { label: 'Account Owner', value: account.account_owner },
                { label: 'Assigned to', value: account.assigned_to_name ? `${account.assigned_to_name} (${account.assigned_team || ''})` : 'Unassigned' },
                { label: 'Account Source', value: account.source },
                { label: 'Primary Lead Contact', value: primaryContact ? `${primaryContact.first_name} ${primaryContact.last_name || ''}`.trim() : null },
                { label: 'Created', value: `${formatDate(account.created_at)} by ${account.created_by_name || '—'}` },
                { label: 'Last Updated', value: formatDate(account.updated_at) },
              ]} />
              {account.status === 'Lost' && account.lost_reason && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Lost Reason</p>
                  <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={account.lost_reason} />
                </div>
              )}
              {account.notes && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500"><StickyNote size={12} /> Notes</p>
                  <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={account.notes} />
                </div>
              )}
            </CardBody>
          </Card>

          {can('contacts', 'view') && (
          <RelatedList
            title="Contacts" icon={Contact2} items={contacts} onAdd={can('contacts', 'create') ? () => setContactOpen(true) : undefined}
            emptyText="No contacts under this account yet."
            renderItem={(c) => (
              <button onClick={() => navigate(`/contacts/${c.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{c.first_name} {c.last_name || ''}</p><p className="text-xs text-ink-400 dark:text-ink-500">{c.designation}</p></div>
                <Badge>{c.contact_category}</Badge>
              </button>
            )}
          />
          )}

          {can('deals', 'view') && (
          <RelatedList
            title="Deals" icon={Handshake} items={deals} onAdd={can('deals', 'create') ? openConvertDeal : undefined} addLabel="Convert to Deal"
            emptyText="No deals for this account yet."
            renderItem={(d) => (
              <button onClick={() => navigate(`/deals/${d.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{d.deal_name}</p><p className="text-xs text-ink-400 dark:text-ink-500">{d.tapmind_solution}</p></div>
                <Badge>{d.stage}</Badge>
              </button>
            )}
          />
          )}

          {can('meetings', 'view') && (
          <RelatedList
            title="Meetings" icon={CalendarClock} items={meetings} onAdd={can('meetings', 'create') ? () => setMeetingOpen(true) : undefined}
            emptyText="No meetings logged for this account yet."
            renderItem={(m) => (
              <button onClick={() => navigate(`/meetings/${m.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{m.title}</p><p className="text-xs text-ink-400 dark:text-ink-500">{formatDateTime(m.date_time)}</p></div>
                <Badge>{m.status}</Badge>
              </button>
            )}
          />
          )}

          {liveAccount && can('liveAccounts', 'view') && (
            <RelatedList
              title="Live Account" icon={Radio} items={[liveAccount]}
              renderItem={(la) => (
                <button onClick={() => navigate(`/live-accounts/${la.id}`)} className="flex w-full items-center justify-between text-left">
                  <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">Live since {formatDate(la.live_date)}</p><p className="text-xs text-ink-400 dark:text-ink-500">MRR {la.current_mrr || '—'}</p></div>
                  <Badge>{la.status}</Badge>
                </button>
              )}
            />
          )}

          {ios.length > 0 && can('insertionOrders', 'view') && (
            <RelatedList
              title="Insertion Orders" icon={FileSignature} items={ios}
              renderItem={(io) => (
                <button onClick={() => navigate(`/insertion-orders/${io.id}`)} className="flex w-full items-center justify-between text-left">
                  <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{io.id}</p><p className="text-xs text-ink-400 dark:text-ink-500">{io.version}</p></div>
                  <Badge>{io.status}</Badge>
                </button>
              )}
            />
          )}
        </div>

        <ActivityTimeline activities={activities} />
      </div>

      <AccountForm open={editOpen} onClose={() => setEditOpen(false)} onSubmit={handleUpdate} initial={account} user={user} />
      <ContactForm open={contactOpen} onClose={() => setContactOpen(false)} onSubmit={handleContactCreate} lockAccountId={account.id} />
      <Modal
        open={convertDealOpen}
        onClose={() => setConvertDealOpen(false)}
        title="Convert to Deal"
        subtitle="Creates a Deal (and a starting Insertion Order) from this account's details."
        footer={(
          <>
            <Button variant="secondary" onClick={() => setConvertDealOpen(false)}>Cancel</Button>
            <Button loading={converting} onClick={handleConvertDeal}>Convert</Button>
          </>
        )}
      >
        <div className="space-y-4">
          <FormField label="Deal Name" required>
            <Input value={dealName} onChange={(e) => setDealName(e.target.value)} placeholder="e.g. Nimbus Gaming — MarketPlace Onboarding" />
          </FormField>
          <FormField label="Primary Lead Contact">
            <Select value={dealPrimaryContactId} onChange={(e) => setDealPrimaryContactId(e.target.value)} placeholder="Select contact">
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''}</option>)}
            </Select>
          </FormField>
        </div>
      </Modal>
      <MeetingForm open={meetingOpen} onClose={() => setMeetingOpen(false)} onSubmit={handleMeetingCreate} user={user} lockLeadId={account.lead_id} />
      <AssignDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        record={account}
        moduleName="Account"
        alsoRelatedLabel="Also assign related contacts"
        onAssigned={async ({ assignee, alsoRelated }) => {
          try {
            await accountApi.assign(account.id, { assigneeId: assignee.id, alsoRelated })
            toast.success(`Account assigned to ${assignee.name}. They are now the responsible owner.`)
            setAssignOpen(false)
            load()
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="Delete this account?" description={`"${account.account_name}" will be permanently removed.`} />
    </div>
  )
}
