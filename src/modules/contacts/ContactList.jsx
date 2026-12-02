import React, { useEffect, useMemo, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { useNavigate } from 'react-router-dom'
import { Eye, Pencil, Trash2, Download, Upload } from 'lucide-react'
import { contactApi, companyApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import ListPageHeader from '../../components/ListPageHeader'
import TableToolbar from '../../components/TableToolbar'
import ColumnPicker, { useColumnVisibility } from '../../components/ColumnPicker'
import { Card } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import FormField from '../../components/ui/FormField'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import Pagination from '../../components/ui/Pagination'
import { SENIORITY_LEVELS, DEPARTMENTS, POC_STATUSES } from '../../constants/options'
import { COUNTRY_OPTIONS, callingCodeForCountry, maxPhoneLengthForCountry } from '../../constants/countries'
import { downloadCsv } from '../../utils/csv'

const EMPTY = {
  companyId: '', firstName: '', lastName: '', designation: '', email: '', linkedinId: '',
  contactNo: '', pocCountry: '', countryCode: '', socialLink: '', contactCategory: 'Qualified',
  seniority: '', department: '', status: 'Active',
}

function toForm(r) {
  return {
    companyId: r.company_id || '',
    firstName: r.first_name || '',
    lastName: r.last_name || '',
    designation: r.designation || '',
    email: r.email || '',
    linkedinId: r.linkedin_id || '',
    contactNo: r.contact_no || '',
    pocCountry: r.poc_country || '',
    countryCode: r.country_code || '',
    socialLink: r.social_link || '',
    contactCategory: r.contact_category || 'Qualified',
    seniority: r.seniority || '',
    department: r.department || '',
    status: r.status || 'Active',
  }
}

export default function ContactList() {
  const { can, user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  // Server sends totalEstimated when an exact count over a huge filter was too slow.
  const [totalEstimated, setTotalEstimated] = useState(false)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [companies, setCompanies] = useState([])
  const [facets, setFacets] = useState({ categories: [], countries: [], inventoryTypes: [] })
  const [search, setSearch] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const [inventoryType, setInventoryType] = useState('')
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [downloadingTemplate, setDownloadingTemplate] = useState(false)
  const [uploading, setUploading] = useState(false)

  const openEdit = (r) => {
    setEditingId(r.id)
    setForm(toForm(r))
    setOpen(true)
  }

  const removeRow = async (r) => {
    const name = `${r.first_name} ${r.last_name || ''}`.trim()
    if (!window.confirm(`Remove contact "${name}" from company?`)) return
    try {
      await contactApi.remove(r.id)
      toast.success('Contact removed')
      await load()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const allColumns = useMemo(() => [
    { key: 'name', header: 'Contact', main: true, render: (r) => (
      <p className="font-semibold">{r.first_name} {r.last_name || ''}</p>
    ) },
    { key: 'id', header: 'Contact ID', main: true, render: (r) => <span className="font-secondary text-xs text-ink-600 dark:text-ink-300">{r.id}</span> },
    { key: 'company_name', header: 'Company', main: true, render: (r) => (
      <button
        type="button"
        className="text-left font-medium text-brand-600 hover:underline"
        onClick={(e) => { e.stopPropagation(); if (r.company_id) navigate(`/companies/${r.company_id}`) }}
      >
        {r.company_name || r.company_id || '—'}
      </button>
    ) },
    { key: 'designation', header: 'Designation', main: true, render: (r) => r.designation || '—' },
    { key: 'email', header: 'Email', main: true },
    { key: 'contact_category', header: 'Category', main: true, render: (r) => <Badge>{r.contact_category}</Badge> },
    { key: 'contact_no', header: 'Phone', main: true, render: (r) => (r.contact_no ? `${r.country_code || ''} ${r.contact_no}`.trim() : '—') },
    { key: 'poc_country', header: 'POC Country', main: true, render: (r) => r.poc_country || '—' },
    { key: 'seniority', header: 'Seniority', main: true, render: (r) => r.seniority || '—' },
    { key: 'department', header: 'Department', main: true, render: (r) => r.department || '—' },
    { key: 'contact_status', header: 'Status', main: true, render: (r) => <Badge>{r.status || 'Active'}</Badge> },
    { key: 'linkedin_id', header: 'LinkedIn', main: false, render: (r) => <span className="max-w-[160px] truncate text-xs block">{r.linkedin_id || '—'}</span> },
    { key: 'country_code', header: 'Country Calling Code', main: false, render: (r) => r.country_code || '—' },
    { key: 'social_link', header: 'Social Link', main: false, render: (r) => r.social_link || '—' },
    { key: 'company_id', header: 'Company ID', main: false, render: (r) => r.company_id || '—' },
    { key: 'company_status', header: 'Company Status', main: false, render: (r) => r.company_status || '—' },
    { key: 'actions', header: '', main: true, render: (r) => (
      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
        <button type="button" title="View" onClick={() => navigate(`/contacts/${r.id}`)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600">
          <Eye size={14} />
        </button>
        {can('contacts', 'edit') && (
          <button type="button" title="Edit" onClick={() => openEdit(r)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-brand-600">
            <Pencil size={14} />
          </button>
        )}
        {user?.isRoot && (
          <button type="button" title="Remove" onClick={() => removeRow(r)} className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 hover:text-red-500">
            <Trash2 size={14} />
          </button>
        )}
      </div>
    ) },
  ], [navigate, can])

  const { visibleColumns, extra, toggle, selectAll, clearAll, allColumns: cols } = useColumnVisibility('contacts', allColumns)

  const load = async (pageOverride, sizeOverride) => {
    const p = pageOverride ?? page
    const size = sizeOverride ?? pageSize
    const params = { page: p, pageSize: size }
    if (search) params.q = search
    if (companyId) params.companyId = companyId
    if (category) params.category = category
    if (country) params.country = country
    if (inventoryType) params.inventoryType = inventoryType
    setLoading(true)
    try {
      const res = await contactApi.list(params)
      setRows(res.data || [])
      setTotal(res.total || 0)
      setTotalEstimated(!!res.totalEstimated)
      setPageCount(res.pageCount || 1)
      setPage(res.page || p)
      if (res.pageSize) setPageSize(res.pageSize)
      if (res.facets) setFacets(res.facets)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(1).catch((e) => toast.error(e.message))
  }, [companyId, category, country, inventoryType])

  useEffect(() => {
    companyApi.list({ page: 1, pageSize: 500 }).then((r) => setCompanies(r.data || [])).catch(() => {})
  }, [])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const downloadTemplate = async () => {
    setDownloadingTemplate(true)
    try {
      await contactApi.downloadTemplate()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const onBulkUploadFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const res = await contactApi.bulkUpload(file)
      toast[res.failed ? 'info' : 'success'](res.message)
      if (res.errorCsv) downloadCsv(res.errorFileName || 'upload-errors.csv', res.errorCsv)
      await load(1)
    } catch (err) {
      toast.error(err.message)
      if (err.data?.errorCsv) downloadCsv(err.data.errorFileName || 'upload-errors.csv', err.data.errorCsv)
    } finally {
      setUploading(false)
    }
  }

  const openCreate = () => {
    setEditingId(null)
    setForm(EMPTY)
    setOpen(true)
  }

  const save = async (e) => {
    e?.preventDefault()
    setSaving(true)
    try {
      if (editingId) {
        await contactApi.update(editingId, form)
        toast.success('Contact updated')
      } else {
        await contactApi.create(form)
        toast.success('Contact created')
      }
      setOpen(false)
      setEditingId(null)
      setForm(EMPTY)
      await load(1)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <ListPageHeader
        title="Contacts"
        subtitle="Edit or remove contacts. Activity is logged with the user who acted."
        count={total}
        onApply={() => load(1)}
        onAdd={can('contacts', 'create') ? openCreate : undefined}
        addLabel="Add Contact"
        filters={[
          {
            key: 'company',
            label: 'Company',
            value: companyId,
            options: (companies || []).map((c) => ({ value: c.id, label: c.seller_name })),
            onChange: (v) => { setCompanyId(v); setPage(1) },
          },
          { key: 'category', label: 'Category', value: category, options: facets.categories || ['Qualified', 'Generic'], onChange: (v) => { setCategory(v); setPage(1) } },
          { key: 'country', label: 'Country', value: country, options: facets.countries || [], onChange: (v) => { setCountry(v); setPage(1) } },
          { key: 'inventory', label: 'Inventory', value: inventoryType, options: facets.inventoryTypes || [], onChange: (v) => { setInventoryType(v); setPage(1) } },
        ]}
      />
      <Card>
        <TableToolbar
          search={search}
          onSearch={setSearch}
          onApply={() => load(1)}
          right={(
            <>
              {(user?.isRoot || user?.team === 'POC') && (
                <>
                  <Button variant="secondary" icon={Download} loading={downloadingTemplate} onClick={downloadTemplate}>Download Template</Button>
                  <label className="inline-flex cursor-pointer items-center">
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onBulkUploadFile} disabled={uploading} />
                    <span className="inline-flex h-10 items-center gap-2 border border-ink-300 dark:border-white/10 bg-transparent px-3.5 text-xs font-bold uppercase tracking-wide text-ink-700 dark:text-ink-200 transition-colors hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400">
                      <Upload size={15} className="text-brand-500" /> {uploading ? 'Uploading…' : 'Bulk Upload'}
                    </span>
                  </label>
                </>
              )}
              <ColumnPicker allColumns={cols} extra={extra} toggle={toggle} selectAll={selectAll} clearAll={clearAll} />
            </>
          )}
        />
        <TableLoadingBar loading={loading} />
        <Table columns={visibleColumns} data={rows} onRowClick={(r) => navigate(`/contacts/${r.id}`)} emptyTitle="No contacts yet" fixedHeight visibleRows={10} />
        <Pagination page={page} pageCount={pageCount} total={total} estimated={totalEstimated} pageSize={pageSize} onChange={(p) => load(p).catch((e) => toast.error(e.message))} onPageSizeChange={(size) => { setPageSize(size); load(1, size).catch((e) => toast.error(e.message)) }} />
      </Card>

      <Modal
        open={open}
        onClose={() => { setOpen(false); setEditingId(null) }}
        title={editingId ? 'Edit Contact' : 'Add Contact'}
        footer={(
          <>
            <Button variant="secondary" onClick={() => { setOpen(false); setEditingId(null) }}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editingId ? 'Save changes' : 'Save'}</Button>
          </>
        )}
      >
        <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Company" required className="sm:col-span-2">
            <Select value={form.companyId} onChange={set('companyId')} placeholder="Select company" disabled={!!editingId}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.seller_name}</option>)}
            </Select>
          </FormField>
          <FormField label="First Name" required><Input value={form.firstName} onChange={set('firstName')} /></FormField>
          <FormField label="Last Name"><Input value={form.lastName} onChange={set('lastName')} /></FormField>
          <FormField label="Designation" required><Input value={form.designation} onChange={set('designation')} /></FormField>
          <FormField label="Category" required>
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
          <FormField label="Email *" hint="or NA"><Input value={form.email} onChange={set('email')} /></FormField>
          <FormField label="LinkedIn *" hint="or NA"><Input value={form.linkedinId} onChange={set('linkedinId')} /></FormField>
          <FormField label="POC Country *" hint="or NA">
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
          <FormField label="Country Calling Code *" hint="Set automatically from POC Country"><Input value={form.countryCode} disabled /></FormField>
          <FormField label="Contact No *" hint={form.pocCountry ? `Up to ${maxPhoneLengthForCountry(form.pocCountry)} digits, or NA` : 'or NA'}>
            <Input
              value={form.contactNo}
              onChange={(e) => {
                const raw = e.target.value
                if (/^na?$/i.test(raw)) { setForm((f) => ({ ...f, contactNo: raw.toUpperCase() })); return }
                const digits = raw.replace(/\D/g, '').slice(0, maxPhoneLengthForCountry(form.pocCountry))
                setForm((f) => ({ ...f, contactNo: digits }))
              }}
            />
          </FormField>
          <FormField label="Social Link"><Input value={form.socialLink} onChange={set('socialLink')} /></FormField>
        </form>
      </Modal>
    </div>
  )
}
