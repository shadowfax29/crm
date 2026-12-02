import React, { useMemo, useState } from 'react'
import { Mail, Send } from 'lucide-react'
import { communicationService, logActivity } from '../services'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Card, CardHeader, CardBody } from './ui/Card'
import Button from './ui/Button'
import Input from './ui/Input'
import Textarea from './ui/Textarea'
import Select from './ui/Select'
import FormField from './ui/FormField'
import EmptyState from './ui/EmptyState'
import { formatDateTime } from '../utils/date'
import FormattedText from './ui/FormattedText'

export default function EmailThread({ deal, onLogged }) {
  const { user, can } = useAuth()
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const dealName = deal?.dealName || deal?.deal_name || ''
  const [subject, setSubject] = useState(dealName ? `Re: ${dealName}` : '')
  const [toEmail, setToEmail] = useState('')
  const [direction, setDirection] = useState('outbound')
  const [body, setBody] = useState('')

  const messages = useMemo(() => communicationService.listForDeal(deal.id), [deal.id, version])
  const canWrite = can('deals', 'edit') && (user?.isRoot || user?.team === 'SD' || user?.team === 'AM')

  const submit = (e) => {
    e.preventDefault()
    if (!body.trim()) return
    communicationService.add({
      dealId: deal.id,
      accountId: deal.accountId || deal.account_id,
      subject,
      toEmail,
      direction,
      body: body.trim(),
    }, user)
    logActivity({
      module: 'Deal',
      recordId: deal.id,
      recordLabel: dealName,
      action: 'email',
      detail: `${direction === 'outbound' ? 'Sent' : 'Logged inbound'} email${subject ? `: ${subject}` : ''}`,
      actor: user?.name,
      actorId: user?.id,
    })
    toast.success('Email logged on this deal.')
    setBody('')
    setVersion((v) => v + 1)
    onLogged?.()
  }

  return (
    <Card>
      <CardHeader title="Email thread" subtitle="SD / AM publisher communication — used by Root to review deal work" icon={Mail} />
      <CardBody>
        {messages.length ? (
          <ol className="mb-5 space-y-3">
            {messages.map((m) => (
              <li key={m.id} className={`rounded-lg border px-3 py-2.5 ${m.direction === 'inbound' ? 'border-ink-200 bg-ink-50 dark:border-white/10 dark:bg-ink-950' : 'border-brand-100 bg-brand-50/60 dark:border-brand-500/20 dark:bg-brand-500/10'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-700 dark:text-ink-200">
                    {m.direction === 'outbound' ? 'Sent' : 'Received'} · {m.fromName} {m.fromTeam ? `(${m.fromTeam})` : ''}
                  </p>
                  <p className="text-[11px] text-ink-400">{formatDateTime(m.createdAt)}</p>
                </div>
                {m.subject && <p className="mt-1 text-xs font-medium text-ink-500">{m.subject}</p>}
                {m.toEmail && <p className="text-[11px] text-ink-400">To: {m.toEmail}</p>}
                <FormattedText className="mt-1.5 text-sm text-ink-700 dark:text-ink-200" text={m.body} />
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState title="No emails logged yet" description="Log outbound or inbound publisher emails so Root can review SD and AM follow-through." />
        )}

        {canWrite && (
          <form onSubmit={submit} className="mt-2 space-y-3 border-t border-ink-100 pt-4 dark:border-white/10">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label="Direction">
                <Select value={direction} onChange={(e) => setDirection(e.target.value)}>
                  <option value="outbound">Outbound (sent)</option>
                  <option value="inbound">Inbound (received)</option>
                </Select>
              </FormField>
              <FormField label="Subject">
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
              </FormField>
              <FormField label="Publisher email">
                <Input type="email" value={toEmail} onChange={(e) => setToEmail(e.target.value)} placeholder="poc@publisher.com" />
              </FormField>
            </div>
            <FormField label="Message" required>
              <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Paste or write the email body…" />
            </FormField>
            <Button type="submit" icon={Send} size="sm">Log email</Button>
          </form>
        )}
      </CardBody>
    </Card>
  )
}
