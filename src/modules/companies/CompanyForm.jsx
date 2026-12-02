import React, { useEffect, useState } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { APP_TYPES, COUNTRIES } from '../../constants/options'

const EMPTY = {
  sellerName: '', inventoryType: '', appType: '', gamPartner: '', publisherCountry: '',
  developerCompanyUrl: '', appWebsite: '', tier: '', category: '', notes: '',
}

export default function CompanyForm({ open, onClose, onSubmit, duplicate, onDismissDuplicate }) {
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (open) { setForm(EMPTY); setErrors({}) } }, [open])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const validate = () => {
    const errs = {}
    if (!form.sellerName?.trim()) errs.sellerName = 'Company / Seller Name is required.'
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
      title="Create Company"
      subtitle="Add a company manually, without a Master Data upload"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>Create Company</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Company / Seller Name" required error={errors.sellerName} className="sm:col-span-2">
          <Input value={form.sellerName} onChange={set('sellerName')} placeholder="e.g. Nimbus Gaming Studios" />
        </FormField>

        {duplicate && (
          <div className="sm:col-span-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            A company named <strong>"{duplicate.seller_name}"</strong> already exists (ID: {duplicate.id}). Is this what you're referring to?
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => onDismissDuplicate?.(duplicate)}>View existing company</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => onDismissDuplicate?.(null)}>Use a different name</Button>
            </div>
          </div>
        )}

        <FormField label="Inventory Type">
          <Select value={form.inventoryType} onChange={set('inventoryType')}>
            <option value="">Select…</option>
            {APP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
        </FormField>
        <FormField label="OS / App Type">
          <Input value={form.appType} onChange={set('appType')} placeholder="e.g. iOS, Android" />
        </FormField>

        <FormField label="GAM Partner">
          <Input value={form.gamPartner} onChange={set('gamPartner')} placeholder="e.g. Google Ad Manager" />
        </FormField>
        <FormField label="HQ / Publisher Country">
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

        <FormField label="Notes" className="sm:col-span-2">
          <Textarea value={form.notes} onChange={set('notes')} placeholder="Any relevant context…" />
        </FormField>
      </form>
    </Modal>
  )
}
