import React, { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Info, Building2, Contact2, UserPlus, ArrowRightLeft, Trash2, CalendarClock, StickyNote, Pencil } from 'lucide-react'
import { leadApi, meetingApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Breadcrumbs from '../../components/ui/Breadcrumbs'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import Input from '../../components/ui/Input'
import Textarea from '../../components/ui/Textarea'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { InfoGrid } from '../../components/DetailSection'
import RelatedList from '../../components/RelatedList'
import ActivityTimeline from '../../components/ActivityTimeline'
import EmptyState from '../../components/ui/EmptyState'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import AssignDialog from '../../components/AssignDialog'
import MeetingForm from '../meetings/MeetingForm'
import NoteItem from '../../components/NoteItem'
import NotFound from '../../pages/NotFound'
import { formatDate } from '../../utils/date'
import { LEAD_CHANNELS, LEAD_CHANNEL_COLORS, LEAD_SOURCES, LEAD_INVENTORY_TYPES, COUNTRIES } from '../../constants/options'
import FormattedText from '../../components/ui/FormattedText'

const LEAD_STATUSES = ['Lead - Assigned', 'In-discussion', 'Gone Cold', 'Lost', 'Junk', 'Not Qualified', 'Reassigned', 'Converted', 'ReOpened']
const TEAM_LABELS = { BD: 'Business Development', SD: 'Sales Development', AM: 'Account Manager' }

function EditableField({ label, value, options, onChange }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">{label}</p>
      <div className="mt-1 max-w-xs">
        <Select size="sm" value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder="Select">
          {options.map((o) => {
            const opt = typeof o === 'object' ? o : { value: o, label: o }
            return <option key={opt.value} value={opt.value}>{opt.label}</option>
          })}
        </Select>
      </div>
    </div>
  )
}

function EditableText({ label, value, onChange, placeholder }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">{label}</p>
      <div className="mt-1">
        <Input value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      </div>
    </div>
  )
}

export default function LeadDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can, user } = useAuth()
  const toast = useToast()
  const [lead, setLead] = useState(null)
  const [contacts, setContacts] = useState([])
  const [account, setAccount] = useState(null)
  const [activities, setActivities] = useState([])
  const [notes, setNotes] = useState([])
  const [meetings, setMeetings] = useState([])
  const [newNote, setNewNote] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [converting, setConverting] = useState(false)
  const [convertOpen, setConvertOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [meetingOpen, setMeetingOpen] = useState(false)
  const [editingLead, setEditingLead] = useState(false)
  const [editStatus, setEditStatus] = useState('')
  const [editLeadSource, setEditLeadSource] = useState('')
  const [editPrimaryContactId, setEditPrimaryContactId] = useState('')
  const [editChannel, setEditChannel] = useState('')
  const [editSellerName, setEditSellerName] = useState('')
  const [editInventoryType, setEditInventoryType] = useState('')
  const [editPublisherCountry, setEditPublisherCountry] = useState('')
  const [editTier, setEditTier] = useState('')
  const [editCategory, setEditCategory] = useState('')
  const [editAppWebsite, setEditAppWebsite] = useState('')
  const [editDeveloperCompanyUrl, setEditDeveloperCompanyUrl] = useState('')
  const [editComment, setEditComment] = useState('')
  const [savingLead, setSavingLead] = useState(false)

  const load = async () => {
    try {
      const res = await leadApi.get(id)
      setLead(res.lead)
      setContacts(res.contacts || [])
      setAccount(res.account || null)
      setActivities(res.activities || [])
      setNotes(res.notes || [])
      const meetingsRes = await meetingApi.list({ leadId: id, pageSize: 100 })
      setMeetings(meetingsRes.data || [])
    } catch (err) {
      if (err.status === 404) setNotFound(true)
      else toast.error(err.message)
    } finally {
      setLoaded(true)
    }
  }

  React.useEffect(() => {
    load().catch((err) => toast.error(err.message))
  }, [id])

  if (!loaded) return <p className="p-6 text-sm text-ink-500">Loading lead…</p>
  if (notFound || !lead) return <NotFound />

  const primaryContact = contacts.find((c) => c.id === lead.primary_contact_id)

  const handleConvert = async () => {
    setConverting(true)
    try {
      const res = await leadApi.convertAccount(id)
      toast.success(`Account created: ${res.account.id}`)
      navigate(`/accounts/${res.account.id}`)
    } catch (err) {
      toast.error(err.message)
      setConverting(false)
      setConvertOpen(false)
    }
  }

  const handleDelete = async () => {
    try {
      await leadApi.remove(id)
      toast.success('Lead deleted.')
      navigate('/leads')
    } catch (err) {
      toast.error(err.message)
      setDeleteOpen(false)
    }
  }

  const openLeadEdit = () => {
    setEditStatus(lead.status)
    setEditLeadSource(lead.lead_source || '')
    setEditPrimaryContactId(lead.primary_contact_id || '')
    setEditChannel(lead.channel || '')
    setEditSellerName(lead.seller_name || '')
    setEditInventoryType(lead.inventory_type || '')
    setEditPublisherCountry(lead.publisher_country || '')
    setEditTier(lead.tier || '')
    setEditCategory(lead.category || '')
    setEditAppWebsite(lead.app_website || '')
    setEditDeveloperCompanyUrl(lead.developer_company_url || '')
    setEditComment(lead.comment || '')
    setEditingLead(true)
  }

  const saveLeadEdit = async () => {
    if (!editSellerName.trim()) {
      toast.error('Company / Publisher Name is required.')
      return
    }
    setSavingLead(true)
    try {
      await leadApi.update(id, {
        status: editStatus,
        leadSource: editLeadSource,
        primaryContactId: editPrimaryContactId,
        channel: editChannel,
        sellerName: editSellerName,
        inventoryType: editInventoryType,
        publisherCountry: editPublisherCountry,
        tier: editTier,
        category: editCategory,
        appWebsite: editAppWebsite,
        developerCompanyUrl: editDeveloperCompanyUrl,
        comment: editComment,
      })
      toast.success('Lead updated.')
      setEditingLead(false)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingLead(false)
    }
  }

  const submitNote = async () => {
    if (!newNote.trim()) return
    setAddingNote(true)
    try {
      await leadApi.addNote(id, newNote.trim())
      setNewNote('')
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setAddingNote(false)
    }
  }

  const saveNote = async (noteId, body) => {
    try {
      await leadApi.updateNote(id, noteId, body)
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleMeetingCreate = async (data, opts = {}) => {
    try {
      await meetingApi.create({ ...data, leadId: lead.id })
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
      <Breadcrumbs items={[{ label: 'Leads', to: '/leads' }, { label: lead.seller_name }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{lead.seller_name}</h1>
            <Badge>{lead.status}</Badge>
            {lead.tier && <Badge color="purple" dot={false}>{lead.tier}</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{lead.id}{lead.app_name ? ` · ${lead.app_name}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('meetings', 'create') && (
            <Button variant="secondary" icon={CalendarClock} onClick={() => setMeetingOpen(true)}>Create Meeting</Button>
          )}
          {can('leads', 'edit') && (
            <Button variant="secondary" icon={UserPlus} onClick={() => setAssignOpen(true)}>Assign</Button>
          )}
          {can('accounts', 'create') && lead.status !== 'Converted' && (
            <Button icon={ArrowRightLeft} onClick={() => setConvertOpen(true)}>Convert Account</Button>
          )}
          {can('leads', 'delete') && (
            <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader
              title="Lead Information" icon={Info}
              action={can('leads', 'edit') && !editingLead && (
                <Button size="sm" variant="secondary" icon={Pencil} onClick={openLeadEdit}>Edit</Button>
              )}
            />
            <CardBody>
              {editingLead && (
                <div className="mb-4 space-y-3 border-b border-ink-100 dark:border-white/10 pb-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <EditableText label="Company / Publisher Name" value={editSellerName} onChange={setEditSellerName} placeholder="e.g. Nimbus Gaming Studios" />
                    <EditableField label="Status" value={editStatus} options={LEAD_STATUSES} onChange={setEditStatus} />
                    <EditableField
                      label="Lead Source"
                      value={editLeadSource}
                      options={[{ value: '', label: 'Not set' }, ...LEAD_SOURCES]}
                      onChange={setEditLeadSource}
                    />
                    <EditableField
                      label="Lead Type"
                      value={editChannel}
                      options={[{ value: '', label: 'Not set' }, ...LEAD_CHANNELS]}
                      onChange={setEditChannel}
                    />
                    <EditableField
                      label="Inventory Type"
                      value={editInventoryType}
                      options={[{ value: '', label: 'Not set' }, ...LEAD_INVENTORY_TYPES]}
                      onChange={setEditInventoryType}
                    />
                    <EditableField
                      label="Publisher Country"
                      value={editPublisherCountry}
                      options={[{ value: '', label: 'Not set' }, ...COUNTRIES]}
                      onChange={setEditPublisherCountry}
                    />
                    <EditableText label="Tier" value={editTier} onChange={setEditTier} placeholder="e.g. Tier 1" />
                    <EditableText label="Category" value={editCategory} onChange={setEditCategory} placeholder="e.g. Gaming, Utility" />
                    <EditableText label="Website" value={editAppWebsite} onChange={setEditAppWebsite} placeholder="https://…" />
                    <EditableText label="Developer Company URL" value={editDeveloperCompanyUrl} onChange={setEditDeveloperCompanyUrl} placeholder="https://…" />
                    <EditableField
                      label="Primary Lead Contact"
                      value={editPrimaryContactId}
                      options={[
                        { value: '', label: 'Not set' },
                        ...contacts.map((c) => ({ value: c.id, label: `${c.first_name} ${c.last_name || ''}`.trim() })),
                      ]}
                      onChange={setEditPrimaryContactId}
                    />
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">Context / Description</p>
                    <Textarea
                      className="mt-1"
                      rows={3}
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                      placeholder="Context or conversation the BDR had with the publisher to get the meeting…"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" loading={savingLead} onClick={saveLeadEdit}>Update</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditingLead(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              <InfoGrid items={[
                { label: 'Status', value: lead.status },
                { label: 'Lead Source', value: lead.lead_source || 'Not set' },
                { label: 'Lead Owner', value: lead.created_by_name },
                { label: 'Lead Owner Email', value: lead.owner_email },
                { label: 'Team', value: TEAM_LABELS[lead.owner_team] || lead.owner_team },
                { label: 'BD Function', value: lead.bd_function },
                { label: 'Publisher Category', value: lead.category },
                { label: 'Publisher Country', value: lead.publisher_country },
                { label: 'Inventory Type', value: lead.inventory_type },
                { label: 'Lead Type', value: lead.channel ? <Badge color={LEAD_CHANNEL_COLORS[lead.channel] || 'slate'}>{lead.channel}</Badge> : 'Not set' },
                { label: 'Mediation', value: lead.mediation },
                { label: 'App Website', value: lead.app_website },
                { label: 'Ads.txt URL', value: lead.ads_txt_url },
                { label: 'Domain / Bundle ID', value: lead.domain_bundle_id },
                { label: 'Assigned To', value: lead.assigned_to_name ? `${lead.assigned_to_name}${lead.assigned_team ? ` (${lead.assigned_team})` : ''}` : 'Unassigned' },
                { label: 'Primary Lead Contact', value: primaryContact ? `${primaryContact.first_name} ${primaryContact.last_name || ''}`.trim() : 'Not set' },
                { label: 'Created', value: `${formatDate(lead.created_at)} by ${lead.created_by_name || '—'}` },
                { label: 'Last Updated', value: formatDate(lead.updated_at) },
              ]} />
              {lead.comment && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Context / Description</p>
                  <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={lead.comment} />
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Notes" subtitle="Everyone can add notes; only the author can edit theirs" icon={StickyNote} />
            <CardBody>
              {can('leads', 'edit') && (
                <div className="mb-4 space-y-2">
                  <Textarea rows={4} value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="Add a note about this lead…" />
                  <Button size="sm" loading={addingNote} onClick={submitNote}>Add Note</Button>
                </div>
              )}
              {notes.length ? (
                <ol className="space-y-3">
                  {notes.map((n) => <NoteItem key={n.id} note={n} currentUserId={user?.id} onSave={saveNote} />)}
                </ol>
              ) : (
                <EmptyState title="No notes yet" description="Add context on this lead's conversations and status." />
              )}
            </CardBody>
          </Card>

          <RelatedList
            title="Contacts from this Lead" icon={Contact2} items={contacts}
            emptyText="No contacts linked yet."
            renderItem={(c) => (
              <button onClick={() => navigate(`/contacts/${c.id}`)} className="flex w-full items-center justify-between text-left">
                <div>
                  <p className="text-sm font-medium text-ink-800 dark:text-ink-100">{c.first_name} {c.last_name || ''}</p>
                  <p className="text-xs text-ink-400 dark:text-ink-500">{c.designation}</p>
                </div>
                <Badge>{c.contact_category}</Badge>
              </button>
            )}
          />

          <RelatedList
            title="Meetings" icon={CalendarClock} items={meetings}
            onAdd={can('meetings', 'create') ? () => setMeetingOpen(true) : undefined} addLabel="Log Meeting"
            emptyText="No meetings logged for this lead yet."
            renderItem={(m) => (
              <button onClick={() => navigate(`/meetings/${m.id}`)} className="flex w-full items-start justify-between gap-3 text-left">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink-800 dark:text-ink-100">{m.title}</p>
                  <p className="text-xs text-ink-400 dark:text-ink-500">{formatDate(m.date_time)} · {m.meeting_type || '—'}</p>
                  {m.notes && (
                    <div className="mt-1 text-xs text-ink-500 dark:text-ink-400">
                      <span className="font-semibold">MOM:</span>
                      <FormattedText className="mt-0.5" text={m.notes} />
                    </div>
                  )}
                </div>
                <Badge>{m.status}</Badge>
              </button>
            )}
          />
        </div>

        <div className="space-y-5">
          {account && (
            <Card>
              <CardHeader title="Account created from this Lead" icon={Building2} />
              <CardBody>
                <button onClick={() => navigate(`/accounts/${account.id}`)} className="flex w-full items-center justify-between text-left">
                  <div>
                    <p className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{account.account_name}</p>
                    <p className="text-xs text-ink-400 dark:text-ink-500">{account.country}</p>
                  </div>
                  <Badge>{account.status}</Badge>
                </button>
              </CardBody>
            </Card>
          )}
          <ActivityTimeline activities={activities} />
        </div>
      </div>

      <AssignDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        record={lead}
        moduleName="Lead"
        alsoRelatedLabel="Also assign contacts created from this lead"
        onAssigned={async ({ assignee, alsoRelated }) => {
          try {
            await leadApi.assign(id, { assigneeId: assignee.id, alsoRelated })
            toast.success(`Lead assigned to ${assignee.name}.`)
            setAssignOpen(false)
            load()
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
      <MeetingForm
        open={meetingOpen}
        onClose={() => setMeetingOpen(false)}
        onSubmit={handleMeetingCreate}
        user={user}
        lockLeadId={lead.id}
      />
      <ConfirmDialog
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        onConfirm={handleConvert}
        danger={false}
        confirmLabel="Convert"
        loading={converting}
        title="Convert this lead?"
        description="This creates a new Account from the lead's details, and marks the lead as Converted."
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete this lead?"
        description={`"${lead.seller_name}" will be permanently removed.`}
      />
    </div>
  )
}
