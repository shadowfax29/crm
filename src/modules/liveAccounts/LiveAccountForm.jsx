import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { LIVE_ACCOUNT_STATUSES } from '../../constants/options'
import { accountApi, dealApi } from '../../api/client'

const EMPTY = {
  accountId: '', dealId: '', accountName: '', liveDate: '', accountManager: '', status: 'Active',
  currentMrr: '', renewalDate: '', onboardingStage: 'Kickoff', notes: '',
}

// `initial` (when editing) comes straight from the API in snake_case —
// normalize it to the form's own camelCase field names.
function toForm(r) {
  if (!r) return null
  return {
    accountId: r.account_id || r.accountId || '',
    dealId: r.deal_id || r.dealId || '',
    accountName: r.account_name || r.accountName || '',
    liveDate: r.live_date || r.liveDate || '',
    accountManager: r.account_manager || r.accountManager || '',
    status: r.status || 'Active',
    currentMrr: r.current_mrr || r.currentMrr || '',
    renewalDate: r.renewal_date || r.renewalDate || '',
    onboardingStage: r.onboarding_stage || r.onboardingStage || 'Kickoff',
    notes: r.notes || '',
  }
}

export default function LiveAccountForm({ open, onClose, onSubmit, initial, user, lockAccountId }) {
  const [form, setForm] = useState(toForm(initial) || EMPTY)
  const [errors, setErrors] = useState({})
  const [accounts, setAccounts] = useState([])
  const [wonDeals, setWonDeals] = useState([])

  useEffect(() => {
    if (!open) return
    accountApi.list({ pageSize: 500 }).then((r) => setAccounts(r.data || [])).catch(() => {})
  }, [open])

  useEffect(() => {
    const accountId = form.accountId || lockAccountId
    if (!open || !accountId) { setWonDeals([]); return }
    dealApi.list({ accountId, stage: 'Won', pageSize: 100 }).then((r) => setWonDeals(r.data || [])).catch(() => {})
  }, [open, form.accountId, lockAccountId])

  useEffect(() => {
    if (!open) return
    const preset = lockAccountId ? accounts.find((a) => a.id === lockAccountId) : null
    setForm(toForm(initial) || {
      ...EMPTY, accountId: lockAccountId || '', accountName: preset?.account_name || '', accountManager: user?.name || '',
      liveDate: new Date().toISOString().slice(0, 10),
    })
  }, [initial, open, lockAccountId])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const onAccountChange = (e) => {
    const acc = accounts.find((a) => a.id === e.target.value)
    setForm((f) => ({ ...f, accountId: e.target.value, accountName: acc?.account_name || '' }))
  }

  const validate = () => {
    const errs = {}
    if (!form.accountId) errs.accountId = 'Account is required.'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const submit = (e) => {
    e.preventDefault()
    if (!validate()) return
    onSubmit({
      ...form,
      liveDate: form.liveDate ? new Date(form.liveDate).toISOString() : '',
      renewalDate: form.renewalDate ? new Date(form.renewalDate).toISOString() : '',
    })
  }

  return (
    <Modal
      open={open} onClose={onClose} title={initial ? 'Edit Live Account' : 'Create Live Account'}
      subtitle="Publisher moved from business development into an active relationship" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{initial ? 'Save Changes' : 'Create Live Account'}</Button></>}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Account" required error={errors.accountId}>
          <Select value={form.accountId} onChange={onAccountChange} disabled={!!lockAccountId} placeholder="Select account">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.account_name}</option>)}
          </Select>
        </FormField>
        <FormField label="Deal Won">
          <Select value={form.dealId} onChange={set('dealId')} placeholder="None">
            {wonDeals.map((d) => <option key={d.id} value={d.id}>{d.deal_name}</option>)}
          </Select>
        </FormField>

        <FormField label="Live Date"><Input type="date" value={form.liveDate?.slice(0, 10) || ''} onChange={set('liveDate')} /></FormField>
        <FormField label="Account Manager"><Input value={form.accountManager} onChange={set('accountManager')} /></FormField>

        <FormField label="Status">
          <Select value={form.status} onChange={set('status')}>{LIVE_ACCOUNT_STATUSES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="Current MRR"><Input value={form.currentMrr} onChange={set('currentMrr')} placeholder="$0" /></FormField>

        <FormField label="Renewal Date"><Input type="date" value={form.renewalDate?.slice(0, 10) || ''} onChange={set('renewalDate')} /></FormField>
        <FormField label="Onboarding Stage"><Input value={form.onboardingStage} onChange={set('onboardingStage')} placeholder="e.g. Fully Integrated" /></FormField>

        <FormField label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={set('notes')} /></FormField>
      </form>
    </Modal>
  )
}
