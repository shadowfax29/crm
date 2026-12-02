import React, { useEffect, useRef, useState } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { LEAD_INVENTORY_TYPES, LEAD_CHANNELS, LEAD_SOURCES, COUNTRIES } from '../../constants/options'
import { companyApi } from '../../api/client'

const EMPTY = {
  companyId: '', sellerName: '', inventoryType: '', appWebsite: '', developerCompanyUrl: '',
  publisherCountry: '', tier: '', category: '', channel: '', leadSource: '', comment: '',
  contactName: '', contactEmail: '', contactPhone: '', contactLinkedin: '',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Company's Inventory Type is the broader iOS/Android/Web/CTV set (and can
// be comma-joined across multiple properties, e.g. "iOS, Web") — the Lead
// module's own field is deliberately just App/Web, so a selected company's
// value has to be collapsed into one of those two, not copied verbatim.
function mapToLeadInventoryType(raw) {
  if (!raw) return ''
  const parts = String(raw).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (parts.includes('ctv')) return 'CTV'
  const hasApp = parts.some((p) => ['ios', 'android'].includes(p))
  const hasWeb = parts.includes('web')
  if (hasApp) return 'App'
  if (hasWeb) return 'Web'
  return ''
}

export default function LeadForm({ open, onClose, onSubmit }) {
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [suggestions, setSuggestions] = useState([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [suggestLoading, setSuggestLoading] = useState(false)
  const debounceRef = useRef(null)

  useEffect(() => { if (open) { setForm(EMPTY); setErrors({}); setSuggestions([]); setShowSuggestions(false) } }, [open])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  // Typing a company name looks up existing Companies by prefix/substring
  // (debounced — this fires on every keystroke otherwise). Picking a
  // suggestion links this Lead to that Company and pre-fills every field
  // this form has from its record; typing a name that matches nothing just
  // creates a brand-new Company + Lead together, exactly like before.
  const onCompanyNameChange = (e) => {
    const value = e.target.value
    setForm((f) => ({ ...f, sellerName: value, companyId: '' }))
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!value.trim()) { setSuggestions([]); setShowSuggestions(false); return }
    debounceRef.current = setTimeout(async () => {
      setSuggestLoading(true)
      try {
        const res = await companyApi.suggest(value.trim())
        setSuggestions(res.data || [])
        setShowSuggestions(true)
      } catch {
        setSuggestions([])
      } finally {
        setSuggestLoading(false)
      }
    }, 300)
  }

  const pickCompany = (c) => {
    setForm((f) => ({
      ...f,
      companyId: c.id,
      sellerName: c.seller_name,
      inventoryType: mapToLeadInventoryType(c.inventory_type),
      appWebsite: c.app_website || '',
      developerCompanyUrl: c.developer_company_url || '',
      publisherCountry: c.publisher_country || '',
      tier: c.tier || '',
      category: c.category || '',
    }))
    setShowSuggestions(false)
    setSuggestions([])
  }

  const validate = () => {
    const errs = {}
    if (!form.sellerName?.trim()) errs.sellerName = 'Company / Publisher name is required.'
    if (form.contactEmail?.trim() && !EMAIL_RE.test(form.contactEmail.trim())) {
      errs.contactEmail = 'Enter a valid email address.'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true)
    try {
      await onSubmit(form)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Lead"
      subtitle="Add a lead directly, without converting it from an existing Company"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>Create Lead</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Company / Publisher Name" required error={errors.sellerName} className="sm:col-span-2">
          <div className="relative">
            <Input
              value={form.sellerName}
              onChange={onCompanyNameChange}
              onFocus={() => { if (suggestions.length) setShowSuggestions(true) }}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              placeholder="e.g. Nimbus Gaming Studios"
              autoComplete="off"
            />
            {form.companyId && (
              <p className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Linked to existing company — other fields pre-filled from its record.
              </p>
            )}
            {showSuggestions && (suggestions.length > 0 || suggestLoading) && (
              <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-ink-200 bg-white shadow-lg dark:border-ink-700 dark:bg-ink-900">
                {suggestLoading && <div className="px-3 py-2 text-xs text-ink-400">Searching…</div>}
                {!suggestLoading && suggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-ink-50 dark:hover:bg-ink-800"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickCompany(c)}
                  >
                    <span className="font-medium text-ink-900 dark:text-white">{c.seller_name}</span>
                    {c.publisher_country && <span className="ml-2 text-xs text-ink-400">{c.publisher_country}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </FormField>

        <p className="sm:col-span-2 -mb-1 text-xs font-bold uppercase tracking-widest text-ink-400">Primary Contact</p>
        <FormField label="Primary Lead Contact Name">
          <Input value={form.contactName} onChange={set('contactName')} placeholder="e.g. Jane Doe" />
        </FormField>
        <FormField label="Email Id" error={errors.contactEmail}>
          <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} placeholder="name@company.com" />
        </FormField>
        <FormField label="Contact Number">
          <Input value={form.contactPhone} onChange={set('contactPhone')} placeholder="e.g. +1 555 123 4567" />
        </FormField>
        <FormField label="LinkedIn" hint="or NA" className="sm:col-span-2">
          <Input value={form.contactLinkedin} onChange={set('contactLinkedin')} placeholder="linkedin.com/in/… or NA" />
        </FormField>

        <FormField label="Lead Type">
          <Select value={form.channel} onChange={set('channel')}>
            <option value="">Select…</option>
            {LEAD_CHANNELS.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>
        <FormField label="Lead Source">
          <Select value={form.leadSource} onChange={set('leadSource')}>
            <option value="">Select…</option>
            {LEAD_SOURCES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>
        <FormField label="Inventory Type">
          <Select value={form.inventoryType} onChange={set('inventoryType')}>
            <option value="">Select…</option>
            {LEAD_INVENTORY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>
        <FormField label="Publisher Country">
          <Select value={form.publisherCountry} onChange={set('publisherCountry')}>
            <option value="">Select…</option>
            {COUNTRIES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>

        <FormField label="Website">
          <Input value={form.appWebsite} onChange={set('appWebsite')} placeholder="https://…" />
        </FormField>
        <FormField label="Developer Company URL">
          <Input value={form.developerCompanyUrl} onChange={set('developerCompanyUrl')} placeholder="https://…" />
        </FormField>

        <FormField label="Tier">
          <Input value={form.tier} onChange={set('tier')} placeholder="e.g. Tier 1" />
        </FormField>
        <FormField label="Category">
          <Input value={form.category} onChange={set('category')} placeholder="e.g. Gaming, Utility" />
        </FormField>

        <FormField label="Context / Description" className="sm:col-span-2" hint="The context or conversation the BDR had with the publisher to get the meeting">
          <Textarea rows={3} value={form.comment} onChange={set('comment')} placeholder="e.g. Spoke with their Head of Monetization at a conference, they're open to testing a new mediation partner…" />
        </FormField>
      </form>
    </Modal>
  )
}
