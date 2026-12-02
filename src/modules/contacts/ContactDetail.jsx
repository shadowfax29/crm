import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Info, Building2 } from 'lucide-react'
import { contactApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import Breadcrumbs from '../../components/ui/Breadcrumbs'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import { Card, CardHeader, CardBody } from '../../components/ui/Card'
import { InfoGrid } from '../../components/DetailSection'
import RelatedList from '../../components/RelatedList'
import ActivityTimeline from '../../components/ActivityTimeline'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import ContactForm from './ContactForm'
import NotFound from '../../pages/NotFound'
import { formatDate } from '../../utils/date'
import Avatar from '../../components/ui/Avatar'

export default function ContactDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can, user } = useAuth()
  const toast = useToast()
  const [contact, setContact] = useState(null)
  const [account, setAccount] = useState(null)
  const [activities, setActivities] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const load = async () => {
    try {
      const res = await contactApi.get(id)
      setContact(res.contact)
      setAccount(res.account || null)
      setActivities(res.activities || [])
    } catch (err) {
      if (err.status === 404) setNotFound(true)
      else toast.error(err.message)
    } finally {
      setLoaded(true)
    }
  }

  useEffect(() => { load() }, [id])

  if (!loaded) return <p className="p-6 text-sm text-ink-500">Loading contact…</p>
  if (notFound || !contact) return <NotFound />

  const name = `${contact.first_name}${contact.last_name ? ` ${contact.last_name}` : ''}`

  const handleUpdate = async (data) => {
    await contactApi.update(contact.id, data)
    toast.success('Contact updated.')
    setEditOpen(false)
    load()
  }
  const handleDelete = async () => {
    try {
      await contactApi.remove(contact.id)
      toast.success('Contact deleted.')
      navigate('/contacts')
    } catch (err) {
      toast.error(err.message)
      setDeleteOpen(false)
    }
  }

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Contacts', to: '/contacts' }, { label: name }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={name} size={44} color="#8b5cf6" />
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{name}</h1>
              <Badge>{contact.contact_category}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
              {contact.designation}
              {(contact.company_name || account) && ` · ${account?.account_name || contact.company_name}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('contacts', 'edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
          {user?.isRoot && <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Contact Information" icon={Info} />
            <CardBody>
              <InfoGrid items={[
                { label: 'Email', value: contact.email },
                { label: 'LinkedIn', value: contact.linkedin_id },
                { label: 'Contact No.', value: contact.contact_no },
                { label: 'Country Calling Code', value: contact.country_code },
                { label: 'POC Country', value: contact.poc_country },
                { label: 'Social Link', value: contact.social_link },
                { label: 'Assigned to', value: contact.assigned_to_name ? `${contact.assigned_to_name}${contact.assigned_team ? ` (${contact.assigned_team})` : ''}` : 'Unassigned' },
                { label: 'Created', value: `${formatDate(contact.created_at)} by ${contact.created_by_name || '—'}` },
              ]} />
            </CardBody>
          </Card>

          {account && can('accounts', 'view') && (
            <RelatedList
              title="Account" icon={Building2} items={[account]}
              renderItem={(a) => (
                <button onClick={() => navigate(`/accounts/${a.id}`)} className="flex w-full items-center justify-between text-left">
                  <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{a.account_name}</p><p className="text-xs text-ink-400 dark:text-ink-500">{a.country}</p></div>
                  <Badge>{a.status}</Badge>
                </button>
              )}
            />
          )}
        </div>
        <ActivityTimeline activities={activities} />
      </div>

      <ContactForm open={editOpen} onClose={() => setEditOpen(false)} onSubmit={handleUpdate} initial={contact} />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="Delete this contact?" description={`"${name}" will be permanently removed.`} />
    </div>
  )
}
