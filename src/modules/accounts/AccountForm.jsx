import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { contactApi } from '../../api/client'
import { ACCOUNT_TYPES, COUNTRIES } from '../../constants/options'

const ACCOUNT_STATUSES = ['In Discussion', 'Gone cold', 'Live (Closed Won)', 'Lost']

const EMPTY = {
  accountName: '', legalName: '', accountType: 'App Publisher', status: 'In Discussion',
  country: 'India', website: '', primaryContactId: '', accountOwner: '', source: '', notes: '', lostReason: '',
}

function toForm(a) {
  if (!a) return EMPTY
  return {
    accountName: a.account_name || '',
    legalName: a.legal_name || '',
    accountType: a.account_type || 'App Publisher',
    status: a.status || 'In Discussion',
    country: a.country || 'India',
    website: a.website || '',
    primaryContactId: a.primary_contact_id || '',
    accountOwner: a.account_owner || '',
    source: a.source || '',
    notes: a.notes || '',
    lostReason: a.lost_reason || '',
  }
}

export default function AccountForm({ open, onClose, onSubmit, initial, user }) {
  const [form, setForm] = useState(toForm(initial))
  const [errors, setErrors] = useState({})
  const [contacts, setContacts] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(initial ? toForm(initial) : { ...EMPTY, accountOwner: user?.name || '' })
  }, [initial, open, user])

  useEffect(() => {
    if (!open || !initial?.id) { setContacts([]); return }
    contactApi.list({ forAccountId: initial.id, pageSize: 100 }).then((r) => setContacts(r.data || [])).catch(() => {})
  }, [open, initial])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const validate = () => {
    const errs = {}
    if (!form.accountName?.trim()) errs.accountName = 'Account name is required.'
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
      open={open} onClose={onClose} title={initial ? 'Edit Account' : 'Create Account'}
      subtitle="Publisher / client organization" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{initial ? 'Save Changes' : 'Create Account'}</Button></>}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Account Name" required error={errors.accountName}><Input value={form.accountName} onChange={set('accountName')} /></FormField>
        <FormField label="Legal Name"><Input value={form.legalName} onChange={set('legalName')} /></FormField>

        <FormField label="Account Type">
          <Select value={form.accountType} onChange={set('accountType')}>{ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="Account Status">
          <Select value={form.status} onChange={set('status')}>{ACCOUNT_STATUSES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>

        <FormField label="Country">
          <Select value={form.country} onChange={set('country')}>{COUNTRIES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="Website"><Input value={form.website} onChange={set('website')} placeholder="https://…" /></FormField>

        {form.status === 'Lost' && (
          <FormField label="Lost Reason" className="sm:col-span-2"><Textarea rows={3} value={form.lostReason} onChange={set('lostReason')} /></FormField>
        )}

        <FormField label="Primary Lead Contact">
          <Select value={form.primaryContactId} onChange={set('primaryContactId')} placeholder="Select a contact">
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''}</option>)}
          </Select>
        </FormField>
        <FormField label="Account Owner"><Input value={form.accountOwner} onChange={set('accountOwner')} /></FormField>

        <FormField label="Account Source" className="sm:col-span-2"><Input value={form.source} onChange={set('source')} placeholder="e.g. LinkedIn Outbound" /></FormField>

        <FormField label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={set('notes')} /></FormField>
      </form>
    </Modal>
  )
}
