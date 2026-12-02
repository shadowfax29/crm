import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { DEAL_TYPES, TAPMIND_SOLUTIONS } from '../../constants/options'
import { accountApi, contactApi } from '../../api/client'

const DEAL_STAGES = ['Lead - Assigned', 'In-discussion', 'Won', 'Gone Cold', 'Lost', 'Reassigned']

const EMPTY = {
  accountId: '', primaryContactId: '', dealName: '', dealOwnerName: '',
  dealType: 'New', stage: 'Lead - Assigned', tapmindSolution: 'MarketPlace', currentMrr: '', notes: '',
}

function toForm(d) {
  if (!d) return EMPTY
  return {
    accountId: d.account_id || '',
    primaryContactId: d.primary_contact_id || '',
    dealName: d.deal_name || '',
    dealOwnerName: d.deal_owner_name || '',
    dealType: d.deal_type || 'New',
    stage: d.stage || 'Lead - Assigned',
    tapmindSolution: d.tapmind_solution || 'MarketPlace',
    currentMrr: d.current_mrr || '',
    notes: d.notes || '',
  }
}

export default function DealForm({ open, onClose, onSubmit, initial, user, lockAccountId }) {
  const [form, setForm] = useState(toForm(initial))
  const [errors, setErrors] = useState({})
  const [accounts, setAccounts] = useState([])
  const [contacts, setContacts] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(initial ? toForm(initial) : { ...EMPTY, accountId: lockAccountId || '', dealOwnerName: user?.name || '' })
  }, [initial, open, lockAccountId, user])

  useEffect(() => {
    if (!open) return
    accountApi.list({ pageSize: 500 }).then((r) => setAccounts(r.data || [])).catch(() => {})
  }, [open])

  useEffect(() => {
    const accountId = form.accountId || lockAccountId
    if (!open || !accountId) { setContacts([]); return }
    contactApi.list({ forAccountId: accountId, pageSize: 100 }).then((r) => setContacts(r.data || [])).catch(() => {})
  }, [open, form.accountId, lockAccountId])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const onAccountChange = (e) => setForm((f) => ({ ...f, accountId: e.target.value, primaryContactId: '' }))

  const validate = () => {
    const errs = {}
    if (!form.dealName?.trim()) errs.dealName = 'Deal name is required.'
    if (!form.accountId) errs.accountId = 'Account is required.'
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
      open={open} onClose={onClose} title={initial ? 'Edit Deal' : 'Create Deal'}
      subtitle="Commercial opportunity with a publisher" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{initial ? 'Save Changes' : 'Create Deal'}</Button></>}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Deal Name" required error={errors.dealName} className="sm:col-span-2">
          <Input value={form.dealName} onChange={set('dealName')} placeholder="e.g. Nimbus Gaming — MarketPlace Onboarding" />
        </FormField>

        <FormField label="Account" required error={errors.accountId}>
          <Select value={form.accountId} onChange={onAccountChange} disabled={!!lockAccountId} placeholder="Select account">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.account_name}</option>)}
          </Select>
        </FormField>
        <FormField label="Primary Lead Contact Person">
          <Select value={form.primaryContactId} onChange={set('primaryContactId')} placeholder="Select contact">
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''}</option>)}
          </Select>
        </FormField>

        <FormField label="Deal Owner Name"><Input value={form.dealOwnerName} onChange={set('dealOwnerName')} /></FormField>
        <FormField label="Deal Type">
          <Select value={form.dealType} onChange={set('dealType')}>{DEAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>

        <FormField label="Deal Stage">
          <Select value={form.stage} onChange={set('stage')}>{DEAL_STAGES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="TapMind Solution">
          <Select value={form.tapmindSolution} onChange={set('tapmindSolution')}>{TAPMIND_SOLUTIONS.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>

        <FormField label="Current MRR" className="sm:col-span-2"><Input value={form.currentMrr} onChange={set('currentMrr')} placeholder="$0" /></FormField>

        <FormField label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={set('notes')} /></FormField>
      </form>
    </Modal>
  )
}
