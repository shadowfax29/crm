import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, Info, Building2, Handshake, FileSignature } from 'lucide-react'
import { liveAccountApi, accountApi, dealApi } from '../../api/client'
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
import LiveAccountForm from './LiveAccountForm'
import NotFound from '../../pages/NotFound'
import { formatDate } from '../../utils/date'
import FormattedText from '../../components/ui/FormattedText'

export default function LiveAccountDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const toast = useToast()
  const [liveAccount, setLiveAccount] = useState(null)
  const [account, setAccount] = useState(null)
  const [deal, setDeal] = useState(null)
  const [ios, setIos] = useState([])
  const [activities, setActivities] = useState([])
  const [notFound, setNotFound] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const load = async () => {
    try {
      const res = await liveAccountApi.get(id)
      setLiveAccount(res.liveAccount)
      setIos(res.insertionOrders || [])
      setActivities(res.activities || [])
      const [accountRes, dealRes] = await Promise.all([
        res.liveAccount.account_id ? accountApi.get(res.liveAccount.account_id).catch(() => null) : null,
        res.liveAccount.deal_id ? dealApi.get(res.liveAccount.deal_id).catch(() => null) : null,
      ])
      setAccount(accountRes?.account || null)
      setDeal(dealRes?.deal || null)
    } catch {
      setNotFound(true)
    }
  }

  useEffect(() => { load() }, [id])

  if (notFound) return <NotFound />
  if (!liveAccount) return null

  const handleUpdate = async (data) => {
    await liveAccountApi.update(liveAccount.id, data)
    toast.success('Live account updated.')
    setEditOpen(false)
    load()
  }
  const handleDelete = async () => {
    await liveAccountApi.remove(liveAccount.id)
    toast.success('Live account deleted.')
    navigate('/live-accounts')
  }

  return (
    <div className="tm-bg tm-bg--signed">
      <Breadcrumbs items={[{ label: 'Live Accounts', to: '/live-accounts' }, { label: liveAccount.account_name }]} />
      <div className="mb-5 mt-1 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5"><h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">{liveAccount.account_name}</h1><Badge>{liveAccount.status}</Badge></div>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Live since {formatDate(liveAccount.live_date)} · MRR {liveAccount.current_mrr || '—'}</p>
        </div>
        <div className="flex gap-2">
          {can('liveAccounts', 'edit') && <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>}
          {can('liveAccounts', 'delete') && <Button variant="dangerGhost" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Live Account Details" icon={Info} />
            <CardBody>
              <InfoGrid items={[
                { label: 'Account Manager', value: liveAccount.account_manager },
                { label: 'Onboarding Stage', value: liveAccount.onboarding_stage },
                { label: 'Current MRR', value: liveAccount.current_mrr },
                { label: 'Renewal Date', value: formatDate(liveAccount.renewal_date) },
                { label: 'Created', value: `${formatDate(liveAccount.created_at)} by ${liveAccount.created_by_name}` },
              ]} />
              {liveAccount.notes && (
                <div className="mt-4 border-t border-ink-100 dark:border-white/10 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Notes</p>
                  <FormattedText className="mt-1 text-sm text-ink-700 dark:text-ink-200" text={liveAccount.notes} />
                </div>
              )}
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {account && can('accounts', 'view') && (
              <Card>
                <CardHeader title="Account" icon={Building2} />
                <CardBody><button onClick={() => navigate(`/accounts/${account.id}`)} className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{account.account_name}</button></CardBody>
              </Card>
            )}
            {deal && can('deals', 'view') && (
              <Card>
                <CardHeader title="Winning Deal" icon={Handshake} />
                <CardBody><button onClick={() => navigate(`/deals/${deal.id}`)} className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">{deal.deal_name}</button></CardBody>
              </Card>
            )}
          </div>

          {can('insertionOrders', 'view') && (
          <RelatedList
            title="Insertion Orders" icon={FileSignature} items={ios} emptyText="No insertion orders for this account yet."
            renderItem={(io) => (
              <button onClick={() => navigate(`/insertion-orders/${io.id}`)} className="flex w-full items-center justify-between text-left">
                <div><p className="text-sm font-medium text-ink-800 dark:text-ink-100">{io.id} · {io.offered_solution}</p><p className="text-xs text-ink-400 dark:text-ink-500">{io.version}</p></div>
                <Badge>{io.status}</Badge>
              </button>
            )}
          />
          )}
        </div>
        <ActivityTimeline activities={activities} />
      </div>

      <LiveAccountForm open={editOpen} onClose={() => setEditOpen(false)} onSubmit={handleUpdate} initial={liveAccount} />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="Delete this live account?" description={`"${liveAccount.account_name}" will be permanently removed.`} />
    </div>
  )
}
