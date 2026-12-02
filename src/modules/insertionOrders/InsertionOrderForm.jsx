import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Button from '../../components/ui/Button'
import { IO_VERSIONS, IO_STATUSES, DEAL_TYPES } from '../../constants/options'
import { accountApi, dealApi, contactApi } from '../../api/client'

const EMPTY = {
  version: 'V1.0', status: 'Draft', effectiveDate: '', dealId: '', accountId: '', primaryContactId: '',
  billingContactId: '', generatedBy: '', offeredSolution: '', inventoryType: '', productAdFormat: '',
  publisherProperties: '', dealType: 'New', flightStartDate: '', flightEndDate: '', geography: '',
  paymentTerms: '', paymentThreshold: '', taxId: '',
}

// `initial` (when editing) comes straight from the API in snake_case —
// normalize it to the form's own camelCase field names.
function toForm(r) {
  if (!r) return null
  return {
    version: r.version || 'V1.0',
    status: r.status || 'Draft',
    effectiveDate: r.effective_date || r.effectiveDate || '',
    dealId: r.deal_id || r.dealId || '',
    accountId: r.account_id || r.accountId || '',
    primaryContactId: r.primary_contact_id || r.primaryContactId || '',
    billingContactId: r.billing_contact_id || r.billingContactId || '',
    generatedBy: r.generated_by || r.generatedBy || '',
    offeredSolution: r.offered_solution || r.offeredSolution || '',
    inventoryType: r.inventory_type || r.inventoryType || '',
    productAdFormat: r.product_ad_format || r.productAdFormat || '',
    publisherProperties: r.publisher_properties || r.publisherProperties || '',
    dealType: r.deal_type || r.dealType || 'New',
    flightStartDate: r.flight_start_date || r.flightStartDate || '',
    flightEndDate: r.flight_end_date || r.flightEndDate || '',
    geography: r.geography || '',
    paymentTerms: r.payment_terms || r.paymentTerms || '',
    paymentThreshold: r.payment_threshold || r.paymentThreshold || '',
    taxId: r.tax_id || r.taxId || '',
  }
}

export default function InsertionOrderForm({ open, onClose, onSubmit, initial, user, lockDealId, lockAccountId }) {
  const [form, setForm] = useState(toForm(initial) || EMPTY)
  const [errors, setErrors] = useState({})
  const [accounts, setAccounts] = useState([])
  const [deals, setDeals] = useState([])
  const [contacts, setContacts] = useState([])

  useEffect(() => {
    if (!open) return
    accountApi.list({ pageSize: 500 }).then((r) => setAccounts(r.data || [])).catch(() => {})
  }, [open])

  useEffect(() => {
    const accountId = form.accountId || lockAccountId
    if (!open || !accountId) { setDeals([]); setContacts([]); return }
    dealApi.list({ accountId, pageSize: 100 }).then((r) => setDeals(r.data || [])).catch(() => {})
    contactApi.list({ forAccountId: accountId, pageSize: 100 }).then((r) => setContacts(r.data || [])).catch(() => {})
  }, [open, form.accountId, lockAccountId])

  useEffect(() => {
    if (!open) return
    const loadDeal = async () => {
      const deal = lockDealId ? await dealApi.get(lockDealId).then((r) => r.deal).catch(() => null) : null
      setForm(toForm(initial) || {
        ...EMPTY,
        dealId: lockDealId || '', accountId: lockAccountId || deal?.account_id || '',
        offeredSolution: deal?.tapmind_solution || '', publisherProperties: '',
        dealType: deal?.deal_type || 'New', generatedBy: user?.name || '',
      })
    }
    loadDeal()
  }, [initial, open, lockDealId, lockAccountId])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const onAccountChange = (e) => setForm((f) => ({ ...f, accountId: e.target.value, dealId: '', primaryContactId: '', billingContactId: '' }))

  const validate = () => {
    const errs = {}
    if (!form.accountId) errs.accountId = 'Account is required.'
    if (!form.dealId) errs.dealId = 'Deal is required.'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const submit = (e) => {
    e.preventDefault()
    if (!validate()) return
    onSubmit(form)
  }

  return (
    <Modal
      open={open} onClose={onClose} title={initial ? 'Edit Insertion Order' : 'Create Insertion Order'}
      subtitle="Commercial/order relationship with the publisher" size="xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{initial ? 'Save Changes' : 'Create Insertion Order'}</Button></>}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Account" required error={errors.accountId}>
          <Select value={form.accountId} onChange={onAccountChange} disabled={!!lockAccountId} placeholder="Select account">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.account_name}</option>)}
          </Select>
        </FormField>
        <FormField label="Deal" required error={errors.dealId}>
          <Select value={form.dealId} onChange={set('dealId')} disabled={!!lockDealId} placeholder="Select deal">
            {deals.map((d) => <option key={d.id} value={d.id}>{d.deal_name}</option>)}
          </Select>
        </FormField>

        <FormField label="Primary Lead Contact Person">
          <Select value={form.primaryContactId} onChange={set('primaryContactId')} placeholder="Select contact">
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''}</option>)}
          </Select>
        </FormField>
        <FormField label="Billing Contact Person">
          <Select value={form.billingContactId} onChange={set('billingContactId')} placeholder="Select contact">
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name || ''}</option>)}
          </Select>
        </FormField>

        <FormField label="IO Version">
          <Select value={form.version} onChange={set('version')}>{IO_VERSIONS.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="IO Status">
          <Select value={form.status} onChange={set('status')}>{IO_STATUSES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>

        <FormField label="Generated By"><Input value={form.generatedBy} onChange={set('generatedBy')} /></FormField>
        <FormField label="Offered Solution"><Input value={form.offeredSolution} onChange={set('offeredSolution')} /></FormField>

        <FormField label="Inventory Type"><Input value={form.inventoryType} onChange={set('inventoryType')} /></FormField>
        <FormField label="Product / Ad Format"><Input value={form.productAdFormat} onChange={set('productAdFormat')} /></FormField>

        <FormField label="Publisher Properties" className="sm:col-span-2"><Input value={form.publisherProperties} onChange={set('publisherProperties')} /></FormField>

        <FormField label="Deal Type">
          <Select value={form.dealType} onChange={set('dealType')}>{DEAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        </FormField>
        <FormField label="Geography"><Input value={form.geography} onChange={set('geography')} /></FormField>

        <FormField label="Flight Start Date"><Input type="date" value={form.flightStartDate?.slice(0, 10) || ''} onChange={set('flightStartDate')} /></FormField>
        <FormField label="Flight End Date"><Input type="date" value={form.flightEndDate?.slice(0, 10) || ''} onChange={set('flightEndDate')} /></FormField>

        <FormField label="Payment Terms"><Input value={form.paymentTerms} onChange={set('paymentTerms')} placeholder="e.g. Net 30" /></FormField>
        <FormField label="Payment Threshold"><Input value={form.paymentThreshold} onChange={set('paymentThreshold')} placeholder="e.g. $500" /></FormField>

        <FormField label="Tax ID / GST"><Input value={form.taxId} onChange={set('taxId')} /></FormField>
      </form>
    </Modal>
  )
}
