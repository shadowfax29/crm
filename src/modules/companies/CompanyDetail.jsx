import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Trash2, ChevronDown, Copy, ArrowUpRightSquare } from 'lucide-react'
import { companyApi, contactApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Modal from '../../components/ui/Modal'
import ActivityTimeline from '../../components/ActivityTimeline'
import StarRating from '../../components/ui/StarRating'
import PlatformTag, { OsTypeTag } from '../../components/ui/PlatformTag'
import CompanyLogo from '../../components/ui/CompanyLogo'
import { formatCompactNumber } from '../../utils/format'
import { formatDate } from '../../utils/date'
import { LEAD_CHANNELS } from '../../constants/options'
import { SENIORITY_LEVELS, DEPARTMENTS, POC_STATUSES } from '../../constants/options'
import { COUNTRY_OPTIONS, callingCodeForCountry, maxPhoneLengthForCountry } from '../../constants/countries'
import FormattedText from '../../components/ui/FormattedText'

const EMPTY_CONTACT = {
  firstName: '', lastName: '', designation: '', email: '', linkedinId: '',
  contactNo: '', pocCountry: '', countryCode: '', socialLink: '', contactCategory: 'Qualified',
  seniority: '', department: '', status: 'Active',
}

function toForm(c) {
  return {
    firstName: c.first_name || '',
    lastName: c.last_name || '',
    designation: c.designation || '',
    email: c.email || '',
    linkedinId: c.linkedin_id || '',
    contactNo: c.contact_no || '',
    pocCountry: c.poc_country || '',
    countryCode: c.country_code || '',
    socialLink: c.social_link || '',
    contactCategory: c.contact_category || 'Qualified',
    seniority: c.seniority || '',
    department: c.department || '',
    status: c.status || 'Active',
  }
}

export default function CompanyDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can, user } = useAuth()
  const toast = useToast()
  const [company, setCompany] = useState(null)
  const [masterData, setMasterData] = useState([])
  const [contacts, setContacts] = useState([])
  const [leads, setLeads] = useState([])
  const [activities, setActivities] = useState([])
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_CONTACT)
  const [convertOpen, setConvertOpen] = useState(false)
  const [convertPrimaryContactId, setConvertPrimaryContactId] = useState('')
  const [convertChannel, setConvertChannel] = useState('')
  const [converting, setConverting] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const res = await companyApi.get(id)
    setCompany(res.company)
    setMasterData(res.masterData || [])
    setContacts(res.contacts || [])
    setLeads(res.leads || [])
    setActivities(
      (res.activities || []).map((a) => ({
        ...a,
        createdAt: a.createdAt || a.created_at,
      }))
    )
  }

  useEffect(() => {
    load().catch((err) => toast.error(err.message))
  }, [id])

  useEffect(() => {
    if (!convertOpen) return
    setConvertPrimaryContactId(contacts.length === 1 ? contacts[0].id : '')
    setConvertChannel('')
  }, [convertOpen, contacts])

  // Per-property enriched-data diffs (module 'CompanyProperty', see server
  // companyEnrichment.js + masterController.js's getCompany), grouped by the
  // master_data row they belong to so each property card can show only its
  // own change history. Must stay above the early return below so this hook
  // always runs, regardless of loading state.
  const enrichedChangesByProperty = useMemo(() => {
    const map = {}
    for (const a of activities) {
      if (a.module !== 'CompanyProperty') continue
      if (!map[a.record_id]) map[a.record_id] = []
      map[a.record_id].push(a)
    }
    return map
  }, [activities])

  if (!company) return <p className="p-6 text-sm text-ink-500">Loading…</p>

  const openCreate = () => {
    setEditingId(null)
    setForm(EMPTY_CONTACT)
    setFormOpen(true)
  }

  const openEdit = (c) => {
    setEditingId(c.id)
    setForm(toForm(c))
    setFormOpen(true)
  }

  const submitConvert = async () => {
    if (contacts.length > 1 && !convertPrimaryContactId) {
      toast.error('Select the primary contact for this company.')
      return
    }
    setConverting(true)
    try {
      const res = await companyApi.convertLead(id, { primaryContactId: convertPrimaryContactId || undefined, channel: convertChannel || undefined })
      toast.success(res.message || `Lead created: ${res.lead.id}`)
      setConvertOpen(false)
      await load()
      navigate(`/leads/${res.lead.id}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setConverting(false)
    }
  }

  const saveContact = async (e) => {
    e?.preventDefault()
    setSaving(true)
    try {
      if (editingId) {
        await contactApi.update(editingId, form)
        toast.success('Contact updated')
      } else {
        await contactApi.create({ ...form, companyId: id })
        toast.success('Contact added')
      }
      setFormOpen(false)
      setEditingId(null)
      setForm(EMPTY_CONTACT)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const copyContact = async (c) => {
    const name = `${c.first_name} ${c.last_name || ''}`.trim()
    const lines = [
      name,
      c.designation,
      c.email,
      c.contact_no ? `${c.country_code || ''} ${c.contact_no}`.trim() : null,
      c.linkedin_id,
    ].filter(Boolean)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast.success('Contact details copied.')
    } catch {
      toast.error('Could not copy — clipboard access is blocked.')
    }
  }

  const removeContact = async (c) => {
    const name = `${c.first_name} ${c.last_name || ''}`.trim()
    if (!window.confirm(`Remove contact "${name}" from this company?`)) return
    try {
      await contactApi.remove(c.id)
      toast.success('Contact removed')
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div>
      <button type="button" onClick={() => navigate('/companies')} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-brand-600">
        <ArrowLeft size={14} /> Companies
      </button>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <CompanyLogo website={company.app_website} name={company.seller_name} size={36} />
          <div>
            <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{company.seller_name}</h1>
            <p className="mt-1 text-xs text-ink-400">{company.id}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge>{company.status}</Badge>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Team-gated, not privilege-gated — only Outreach (or Root) ever
              sees this, regardless of their companies/leads privilege flags;
              mirrors the same check the backend enforces. */}
          {company.status !== 'Converted to Lead' && (user?.team === 'Outreach' || user?.isRoot) && (
            <Button onClick={() => {
              if (!contacts.length) { toast.error('Please add contacts to convert a lead.'); return }
              setConvertOpen(true)
            }}>Convert to Lead</Button>
          )}
          {/* "Add Contact" is available to every team that can see this page
              at all (not just whoever has the Contacts module's own create
              privilege, which is POC-only) — adding a contact while engaging
              a company is core to every team's workflow here. */}
          <Button variant="secondary" onClick={openCreate}>Add Contact</Button>
        </div>
      </div>

      <Card>
        <CardHeader title="Company details" />
        <CardBody className="space-y-2 text-sm">
          <p><span className="text-ink-400">Inventory:</span> {company.inventory_type || '—'}</p>
          <p className="flex items-center gap-2"><span className="text-ink-400">OS Type:</span> <OsTypeTag value={company.app_type} /></p>
          <p><span className="text-ink-400">GAM Partner:</span> {company.gam_partner || '—'}</p>
          <p><span className="text-ink-400">HQ Country:</span> {company.publisher_country || '—'}</p>
          <p><span className="text-ink-400">Tier:</span> {company.tier || '—'}</p>
          <p><span className="text-ink-400">Website:</span> {company.app_website || '—'}</p>
          <p><span className="text-ink-400">Developer URL:</span> {company.developer_company_url || '—'}</p>
          {company.notes && (
            <div className="border-t border-ink-100 dark:border-white/10 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Notes</p>
              <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={company.notes} />
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="mt-5">
        <CardHeader title={`Leads (${leads.length})`} />
        <Table
          columns={[
            { key: 'id', header: 'Lead ID', render: (l) => <span className="font-secondary text-xs text-ink-500 dark:text-ink-400">{l.id}</span> },
            { key: 'status', header: 'Status', render: (l) => <Badge>{l.status}</Badge> },
            { key: 'tier', header: 'Tier', render: (l) => l.tier || '—' },
            { key: 'inventory_type', header: 'Inventory Type', render: (l) => l.inventory_type || '—' },
            { key: 'assigned_to_name', header: 'Assigned To', render: (l) => (
              l.assigned_to_name ? `${l.assigned_to_name}${l.assigned_team ? ` (${l.assigned_team})` : ''}` : 'Unassigned'
            ) },
            { key: 'created_by_name', header: 'Created By', render: (l) => l.created_by_name || '—' },
            { key: 'created_at', header: 'Created', render: (l) => formatDate(l.created_at) },
            { key: 'actions', header: 'Action', render: (l) => (
              <button
                type="button"
                onClick={() => navigate(`/leads/${l.id}`)}
                className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600"
                title="Open Lead"
              >
                <ArrowUpRightSquare size={15} />
              </button>
            ) },
          ]}
          data={leads}
          onRowClick={(l) => navigate(`/leads/${l.id}`)}
          emptyTitle="No leads created from this company yet."
        />
      </Card>

      <Card className="mt-5">
        <CardHeader title={`Master Data properties (${masterData.length})`} />
        {masterData.length === 0 ? (
          <p className="p-6 text-sm text-ink-400">No master rows for this seller.</p>
        ) : (
          <div className="divide-y divide-ink-100 dark:divide-white/10">
            {masterData.map((m) => (
              <PropertyRow key={m.id} row={m} changes={enrichedChangesByProperty[m.id] || []} />
            ))}
          </div>
        )}
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Contacts (${contacts.length})`} />
          <CardBody>
            {contacts.length === 0 ? (
              <p className="text-sm text-ink-400">No contacts yet. Add contacts against this company.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {contacts.map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-2 rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{c.first_name} {c.last_name || ''}</p>
                      <p className="text-xs text-ink-400">{c.designation} · {c.email} · {c.contact_category}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" title="Copy contact details" onClick={() => copyContact(c)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600">
                        <Copy size={14} />
                      </button>
                      {can('contacts', 'edit') && (
                        <button type="button" title="Edit" onClick={() => openEdit(c)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600">
                          <Pencil size={14} />
                        </button>
                      )}
                      {user?.isRoot && (
                        <button type="button" title="Remove from company" onClick={() => removeContact(c)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-red-500">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <ActivityTimeline activities={activities} />
      </div>

      <Modal
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        title="Convert to Lead"
        subtitle="Creates an unassigned Lead — assign it to an SDM/SDR from the Lead's own page afterward"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setConvertOpen(false)}>Cancel</Button>
            <Button loading={converting} onClick={submitConvert}>Convert to Lead</Button>
          </>
        )}
      >
        <div className="space-y-4">
          {contacts.length > 0 && (
            <FormField label="Primary Lead Contact" required={contacts.length > 1} hint={contacts.length === 1 ? 'Only contact on this company — set as primary automatically.' : 'Who is engaged with this company — becomes the primary contact.'}>
              <Select value={convertPrimaryContactId} onChange={(e) => setConvertPrimaryContactId(e.target.value)} placeholder="Select primary contact">
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''} · {c.designation}</option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Lead Type">
            <Select value={convertChannel} onChange={(e) => setConvertChannel(e.target.value)}>
              <option value="">Select…</option>
              {LEAD_CHANNELS.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
        </div>
      </Modal>

      <Modal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingId(null) }}
        title={editingId ? 'Edit Contact' : 'Add Contact'}
        subtitle={`Company: ${company.seller_name}`}
        footer={(
          <>
            <Button variant="secondary" onClick={() => { setFormOpen(false); setEditingId(null) }}>Cancel</Button>
            <Button loading={saving} onClick={saveContact}>{editingId ? 'Save changes' : 'Save Contact'}</Button>
          </>
        )}
      >
        <form onSubmit={saveContact} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="First Name" required><Input value={form.firstName} onChange={set('firstName')} /></FormField>
          <FormField label="Last Name"><Input value={form.lastName} onChange={set('lastName')} /></FormField>
          <FormField label="Designation" required><Input value={form.designation} onChange={set('designation')} /></FormField>
          <FormField label="Contact Category" required>
            <Select value={form.contactCategory} onChange={set('contactCategory')}>
              <option value="Qualified">Qualified</option>
              <option value="Generic">Generic</option>
            </Select>
          </FormField>
          <FormField label="Seniority">
            <Select value={form.seniority} onChange={set('seniority')} placeholder="Select seniority">
              {SENIORITY_LEVELS.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Department">
            <Select value={form.department} onChange={set('department')} placeholder="Select department">
              {DEPARTMENTS.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Status of Contact">
            <Select value={form.status} onChange={set('status')}>
              {POC_STATUSES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </FormField>
          <FormField label="Email" required hint="Value or NA"><Input value={form.email} onChange={set('email')} placeholder="email or NA" /></FormField>
          <FormField label="LinkedIn ID" required hint="Value or NA"><Input value={form.linkedinId} onChange={set('linkedinId')} placeholder="URL or NA" /></FormField>
          <FormField label="POC Country" required hint="Value or NA">
            <Select
              value={form.pocCountry}
              onChange={(e) => {
                const country = e.target.value
                const maxLen = maxPhoneLengthForCountry(country)
                setForm((f) => ({
                  ...f,
                  pocCountry: country,
                  countryCode: callingCodeForCountry(country) || f.countryCode,
                  contactNo: /^na?$/i.test(f.contactNo) ? f.contactNo : f.contactNo.slice(0, maxLen),
                }))
              }}
              placeholder="Select country"
            >
              {COUNTRY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </FormField>
          <FormField label="Country Calling Code" required hint="Set automatically from POC Country"><Input value={form.countryCode} disabled /></FormField>
          <FormField label="Contact No" required hint={form.pocCountry ? `Up to ${maxPhoneLengthForCountry(form.pocCountry)} digits, or NA` : 'Value or NA'}>
            <Input
              value={form.contactNo}
              onChange={(e) => {
                const raw = e.target.value
                if (/^na?$/i.test(raw)) { setForm((f) => ({ ...f, contactNo: raw.toUpperCase() })); return }
                const digits = raw.replace(/\D/g, '').slice(0, maxPhoneLengthForCountry(form.pocCountry))
                setForm((f) => ({ ...f, contactNo: digits }))
              }}
              placeholder="number or NA"
            />
          </FormField>
          <FormField label="Social Link"><Input value={form.socialLink} onChange={set('socialLink')} /></FormField>
        </form>
      </Modal>
    </div>
  )
}

const PROPERTY_FIELDS = [
  { key: 'app_name', label: 'App Name' },
  { key: 'domain_bundle_id', label: 'Domain / Bundle ID' },
  { key: 'inventory_type', label: 'Inventory Type' },
  { key: 'app_type', label: 'OS Type', render: (row) => <OsTypeTag value={row.app_type} /> },
  { key: 'gam_partner', label: 'GAM Partner' },
  { key: 'tier', label: 'Tier' },
  { key: 'category', label: 'Category' },
  { key: 'app_website', label: 'App Website' },
  { key: 'ads_txt_url', label: 'Ads.txt URL' },
  { key: 'developer_company_url', label: 'Developer Company URL' },
  { key: 'publisher_country', label: 'HQ Country' },
  { key: 'dau', label: 'DAU', format: formatCompactNumber },
  { key: 'mau', label: 'MAU', format: formatCompactNumber },
  { key: 'last_30_days_downloads', label: 'Last 30 Days Downloads', format: formatCompactNumber },
  { key: 'mediation', label: 'Mediation Platform', render: (row) => <PlatformTag value={row.mediation} /> },
  { key: 'sdk_adapters', label: 'ThirdParty SDK', render: (row) => <PlatformTag value={row.sdk_adapters} variant="sdk" /> },
  { key: 'top_3_countries', label: 'Top 3 Countries' },
  { key: 'in_app_purchase', label: 'In-App Purchase' },
  { key: 'contains_ads', label: 'Contains Ads' },
  { key: 'active_status', label: 'Active Status' },
  { key: 'installs', label: 'LifeTime Installs', format: formatCompactNumber },
  { key: 'rating', label: 'Rating', render: (row) => <StarRating value={row.rating} /> },
  { key: 'reviews', label: 'Reviews', format: formatCompactNumber },
  { key: 'content_rating', label: 'Content Rating' },
  { key: 'using_gam', label: 'Using GAM' },
  { key: 'date_of_lead_provided', label: 'Date Provided' },
  { key: 'lead_assigned_by', label: 'Lead Assigned By' },
  { key: 'provided_to', label: 'Provided To' },
  { key: 'created_by_name', label: 'Uploaded By' },
]

function PropertyRow({ row, changes = [] }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-ink-50/60 dark:hover:bg-ink-800/40"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold text-ink-900 dark:text-white">{row.app_name || row.domain_bundle_id || row.id}</span>
          <span className="text-ink-400">{row.inventory_type || '—'}</span>
          <span className="text-ink-400">{row.tier || '—'}</span>
          {changes.length > 0 && (
            <>
              <Badge color="amber" dot={false}>{changes.length} change{changes.length > 1 ? 's' : ''}</Badge>
              <span className="max-w-xs truncate text-xs text-ink-500 dark:text-ink-400" title={changes[0].detail}>{changes[0].detail}</span>
            </>
          )}
        </div>
        <ChevronDown size={16} className={`shrink-0 text-ink-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-ink-100 dark:border-white/10 bg-ink-50/40 dark:bg-ink-900/40 px-5 py-4">
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            {PROPERTY_FIELDS.map((f) => (
              <div key={f.key}>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-400 dark:text-ink-500">{f.label}</p>
                <p className="mt-0.5 text-sm text-ink-700 dark:text-ink-200">
                  {f.render ? f.render(row) : f.format ? f.format(row[f.key]) : (row[f.key] || '—')}
                </p>
              </div>
            ))}
          </div>
          {changes.length > 0 && (
            <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Enriched data changes</p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {changes.map((a) => (
                  <div key={a.id} className="rounded-lg border border-ink-100 dark:border-white/10 px-3 py-2 text-sm">
                    <p className="whitespace-pre-wrap break-words text-ink-800 dark:text-ink-100">{a.detail}</p>
                    <p className="mt-0.5 text-xs text-ink-400">{a.actor} · {formatDate(a.created_at || a.createdAt)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
