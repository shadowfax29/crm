import React, { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Button from '../../components/ui/Button'
import { SENIORITY_LEVELS, DEPARTMENTS, POC_STATUSES } from '../../constants/options'
import { COUNTRY_OPTIONS, callingCodeForCountry, maxPhoneLengthForCountry } from '../../constants/countries'

const EMPTY = {
  companyId: '', firstName: '', lastName: '', designation: '', email: '', linkedinId: '',
  contactNo: '', pocCountry: '', countryCode: '', socialLink: '', contactCategory: 'Qualified',
  seniority: '', department: '', status: 'Active',
}

function toForm(c) {
  if (!c) return EMPTY
  return {
    companyId: c.company_id || '',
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

export default function ContactForm({ open, onClose, onSubmit, initial, lockAccountId }) {
  const [form, setForm] = useState(toForm(initial))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  useEffect(() => { setForm(toForm(initial)) }, [initial, open])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const maxPhoneLen = maxPhoneLengthForCountry(form.pocCountry)

  const onCountryChange = (e) => {
    const country = e.target.value
    const maxLen = maxPhoneLengthForCountry(country)
    setForm((f) => ({
      ...f,
      pocCountry: country,
      countryCode: callingCodeForCountry(country) || f.countryCode,
      contactNo: f.contactNo.slice(0, maxLen),
    }))
  }

  const onContactNoChange = (e) => {
    const raw = e.target.value
    if (/^na?$/i.test(raw)) {
      setForm((f) => ({ ...f, contactNo: raw.toUpperCase() }))
      return
    }
    const digits = raw.replace(/\D/g, '').slice(0, maxPhoneLen)
    setForm((f) => ({ ...f, contactNo: digits }))
  }

  const validate = () => {
    const errs = {}
    if (!form.firstName?.trim()) errs.firstName = 'Name is required.'
    if (!form.designation?.trim()) errs.designation = 'Designation is required.'
    if (form.contactNo && form.contactNo.toUpperCase() !== 'NA') {
      if (!/^\d+$/.test(form.contactNo)) errs.contactNo = 'Digits only, or NA.'
      else if (form.pocCountry && form.contactNo.length > maxPhoneLen) {
        errs.contactNo = `${form.pocCountry} numbers are at most ${maxPhoneLen} digits.`
      }
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true)
    try {
      const payload = lockAccountId ? { ...form, accountId: lockAccountId } : form
      await onSubmit(payload)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open} onClose={onClose} title={initial ? 'Edit Contact' : 'Create Contact'}
      subtitle="An individual person associated with an Account / Company" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{initial ? 'Save Changes' : 'Create Contact'}</Button></>}
    >
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="First Name" required error={errors.firstName}>
          <Input value={form.firstName} onChange={set('firstName')} placeholder="First name" />
        </FormField>
        <FormField label="Last Name">
          <Input value={form.lastName} onChange={set('lastName')} placeholder="Last name" />
        </FormField>
        <FormField label="Designation" required error={errors.designation}>
          <Input value={form.designation} onChange={set('designation')} placeholder="e.g. Business Head" />
        </FormField>
        <FormField label="Contact Category">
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
        <FormField label="Email">
          <Input type="email" value={form.email} onChange={set('email')} placeholder="name@company.com or NA" />
        </FormField>
        <FormField label="LinkedIn">
          <Input value={form.linkedinId} onChange={set('linkedinId')} placeholder="linkedin.com/in/… or NA" />
        </FormField>
        <FormField label="POC Country">
          <Select value={form.pocCountry} onChange={onCountryChange} placeholder="Select country">
            {COUNTRY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </FormField>
        <FormField label="Country Calling Code" hint="Set automatically from POC Country">
          <Input value={form.countryCode} disabled placeholder="Select POC Country first" />
        </FormField>
        <FormField label="Contact No." error={errors.contactNo} hint={form.pocCountry ? `Up to ${maxPhoneLen} digits for ${form.pocCountry}, or NA` : 'Select a country first'}>
          <Input value={form.contactNo} onChange={onContactNoChange} placeholder="Digits only, or NA" disabled={!form.pocCountry} />
        </FormField>
        <FormField label="Social Link">
          <Input value={form.socialLink} onChange={set('socialLink')} placeholder="Optional" />
        </FormField>
      </form>
    </Modal>
  )
}
