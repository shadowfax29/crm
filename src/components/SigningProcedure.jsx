import React, { useEffect, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { PenLine, RefreshCw, ExternalLink, CheckCircle2, Loader2, ChevronRight, ChevronLeft, FileText, RotateCcw, Download, Users, Plus, Trash2, Send, FileEdit, Clock, AlertCircle, Search, FolderOpen, X } from 'lucide-react'
import { signApi } from '../api/client'
import TemplatePDFPreview from './TemplatePDFPreview'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Card, CardHeader, CardBody } from './ui/Card'
import Badge from './ui/Badge'
import Button from './ui/Button'
import Modal from './ui/Modal'
import EmptyState from './ui/EmptyState'
import { formatDateTime } from '../utils/date'

const STATUS_LABEL = {
  sending: 'Sending', draft: 'Draft', inprogress: 'In Progress',
  completed: 'Completed', declined: 'Declined', recalled: 'Recalled',
  expired: 'Expired', error: 'Error',
}
const STATUS_COLOR = {
  sending: 'text-ink-400', draft: 'text-amber-500', inprogress: 'text-brand-500',
  completed: 'text-emerald-500', declined: 'text-rose-500', recalled: 'text-rose-400',
  expired: 'text-ink-400', error: 'text-rose-600',
}
const TERMINAL = new Set(['completed', 'declined', 'recalled', 'expired', 'error'])

const ADD_RECIPIENT_TYPES = [
  { value: 'SIGN', label: 'Needs to sign' },
  { value: 'VIEW', label: 'Receives a copy' },
]

const AT_COLORS = {
  SIGN:            'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300',
  SIGNWITHWITNESS: 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300',
  DELEGATE:        'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300',
  APPROVER:        'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  VIEW:            'bg-ink-100 text-ink-600 dark:bg-white/10 dark:text-ink-400',
}
const AT_LABEL = { SIGN: 'Signs', APPROVER: 'Approves', VIEW: 'Receives copy', SIGNWITHWITNESS: 'Signs w/ witness', DELEGATE: 'Manages recipients' }

function ActionTypePill({ type }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${AT_COLORS[type] || AT_COLORS.VIEW}`}>
      {AT_LABEL[type] || type}
    </span>
  )
}

function timeAgo(date) {
  const secs = Math.floor((Date.now() - date) / 1000)
  if (secs < 10) return 'just now'
  if (secs < 60) return `${secs}s ago`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ago`
}

// ── Wizard step indicator ─────────────────────────────────────────────────
const WIZARD_STEPS = ['Select Template', 'Preview', 'Fill Fields', 'Recipients', 'Review & Send']

function WizardStepper({ step }) {
  return (
    <div className="flex items-center px-6 py-3 border-b border-ink-100 dark:border-white/10 bg-ink-50/40 dark:bg-white/5 shrink-0">
      {WIZARD_STEPS.map((label, i) => {
        const num = i + 1
        const done = num < step
        const active = num === step
        return (
          <React.Fragment key={label}>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                done   ? 'bg-brand-500 text-white' :
                active ? 'bg-brand-600 text-white' :
                         'bg-ink-200 dark:bg-ink-700 text-ink-400 dark:text-ink-500'
              }`}>
                {done ? '✓' : num}
              </div>
              <span className={`text-xs font-primary font-medium whitespace-nowrap ${
                active ? 'text-ink-800 dark:text-ink-100' : 'text-ink-400 dark:text-ink-500'
              }`}>{label}</span>
            </div>
            {i < WIZARD_STEPS.length - 1 && (
              <div className={`flex-1 h-px mx-3 min-w-3 ${done ? 'bg-brand-400' : 'bg-ink-200 dark:bg-ink-700'}`} />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

// ── Recipient status timeline ─────────────────────────────────────────────
const ACTION_STATUS_STEPS = {
  SIGN:     ['Mailed', 'Viewed', 'Signed'],
  APPROVER: ['Mailed', 'Viewed', 'Approved'],
  VIEW:     ['Mailed', 'Viewed'],
}
const ACTION_REACHED = {
  NOACTION: 0, VIEWED: 1, SIGNED: 2, APPROVED: 2, DECLINED: 2, REVOKED: 2,
}
const BADGE_COLOR = {
  SIGN:     'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300',
  APPROVER: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  VIEW:     'bg-ink-100 text-ink-600 dark:bg-white/10 dark:text-ink-400',
}

function RecipientTimeline({ actions }) {
  if (!actions?.length) return null
  return (
    <div className="border-t border-ink-100 dark:border-white/10 px-5 py-3 space-y-3">
      {actions.map((a, i) => {
        const steps = ACTION_STATUS_STEPS[a.action_type] || ACTION_STATUS_STEPS.SIGN
        const reached = ACTION_REACHED[a.action_status] ?? 0
        const declined = a.action_status === 'DECLINED'
        return (
          <div key={i} className="flex items-start gap-3">
            <div className="w-5 h-5 mt-0.5 shrink-0 rounded-full bg-ink-100 dark:bg-white/10 flex items-center justify-center text-[10px] font-semibold text-ink-500 dark:text-ink-400">
              {a.signing_order ?? i + 1}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-ink-800 dark:text-ink-100">{a.recipient_name}</span>
                <span className="text-xs text-ink-400 dark:text-ink-500">{a.recipient_email}</span>
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${BADGE_COLOR[a.action_type] || BADGE_COLOR.VIEW}`}>
                  {a.action_type}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-0">
                {steps.map((s, si) => {
                  const done = si <= reached
                  const isLast = si === steps.length - 1
                  const isDeclinedStep = declined && si === reached
                  return (
                    <React.Fragment key={s}>
                      <div className="flex flex-col items-center gap-0.5">
                        <div className={`w-2.5 h-2.5 rounded-full border-2 ${isDeclinedStep ? 'border-rose-500 bg-rose-500' : done ? 'border-emerald-500 bg-emerald-500' : 'border-ink-300 dark:border-ink-600 bg-white dark:bg-ink-800'}`} />
                        <span className={`text-[10px] whitespace-nowrap ${done ? (isDeclinedStep ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400') : 'text-ink-400 dark:text-ink-600'}`}>{s}</span>
                      </div>
                      {!isLast && <div className={`h-0.5 w-8 mb-3.5 ${si < reached ? 'bg-emerald-500' : 'bg-ink-200 dark:bg-ink-700'}`} />}
                    </React.Fragment>
                  )
                })}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SignRequestRow({ sr, deal, canSend, pollingId, lastPolledAt, onPoll, onSubmit, submittingId }) {
  const [expanded, setExpanded] = useState(false)
  const hasActions = sr.actions?.length > 0
  return (
    <div>
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <button className="min-w-0 flex-1 text-left" onClick={() => hasActions && setExpanded((v) => !v)}>
          <p className="truncate text-sm font-medium text-ink-800 dark:text-ink-100 flex items-center gap-1.5">
            {hasActions && <ChevronRight size={13} className={`shrink-0 text-ink-400 transition-transform ${expanded ? 'rotate-90' : ''}`} />}
            {sr.request_name || sr.zoho_request_id}
          </p>
          <p className="mt-0.5 text-xs text-ink-400 dark:text-ink-500 pl-5">
            {formatDateTime(sr.sent_at)}{sr.sent_by_name ? ` · ${sr.sent_by_name}` : ''}{sr.io_id ? ` · IO #${sr.io_id}` : ''}
          </p>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <Badge>{STATUS_LABEL[sr.status] || sr.status}</Badge>
          {!TERMINAL.has(sr.status) && canSend && (
            <div className="flex items-center gap-1.5">
              {lastPolledAt[sr.id] && (
                <span className="text-[11px] text-ink-300 dark:text-ink-600 whitespace-nowrap">
                  {timeAgo(lastPolledAt[sr.id])}
                </span>
              )}
              <button title="Refresh status" disabled={pollingId === sr.id} onClick={() => onPoll(sr)}
                className="text-ink-400 hover:text-ink-700 dark:hover:text-ink-200 disabled:opacity-40">
                <RefreshCw size={14} className={pollingId === sr.id ? 'animate-spin' : ''} />
              </button>
            </div>
          )}
          {sr.status === 'completed' && (
            <a href={signApi.signedPdfUrl(deal.id, sr.id)} download title="Download signed PDF"
              className="text-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400">
              <Download size={14} />
            </a>
          )}
          {sr.status === 'draft' && sr.zoho_request_id && canSend && (
            <button
              title="Send for Signature"
              disabled={submittingId === sr.id}
              onClick={() => onSubmit(sr)}
              className="flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 disabled:opacity-40"
            >
              {submittingId === sr.id
                ? <Loader2 size={13} className="animate-spin" />
                : <Send size={13} />}
              Send Now
            </button>
          )}
        </div>
      </div>
      {expanded && hasActions && <RecipientTimeline actions={sr.actions} />}
    </div>
  )
}

// ── Activity log entry ────────────────────────────────────────────────────
function ActivityLog({ requests }) {
  if (!requests.length) return null

  const entries = []
  for (const sr of requests) {
    entries.push({
      id:    `${sr.id}-sent`,
      icon:  sr.status === 'draft' ? FileEdit : Send,
      color: sr.status === 'draft' ? 'text-amber-500' : 'text-brand-500',
      label: sr.status === 'draft'
        ? `Draft created: ${sr.request_name || sr.zoho_request_id}`
        : `Sent for signature: ${sr.request_name || sr.zoho_request_id}`,
      sub:   `${formatDateTime(sr.sent_at)}${sr.sent_by_name ? ` by ${sr.sent_by_name}` : ''}`,
      time:  new Date(sr.sent_at),
    })
    if (TERMINAL.has(sr.status)) {
      const icon  = sr.status === 'completed' ? CheckCircle2 : AlertCircle
      const color = sr.status === 'completed' ? 'text-emerald-500' : 'text-rose-500'
      entries.push({
        id:    `${sr.id}-terminal`,
        icon, color,
        label: `${STATUS_LABEL[sr.status]}: ${sr.request_name || sr.zoho_request_id}`,
        sub:   sr.completed_at ? formatDateTime(sr.completed_at) : '',
        time:  sr.completed_at ? new Date(sr.completed_at) : new Date(sr.sent_at),
      })
    }
    if (sr.actions?.length) {
      for (const a of sr.actions) {
        if (a.action_status && a.action_status !== 'NOACTION') {
          entries.push({
            id:    `${sr.id}-${a.recipient_email}-${a.action_status}`,
            icon:  Clock,
            color: a.action_status === 'SIGNED' || a.action_status === 'APPROVED' ? 'text-emerald-500' : a.action_status === 'DECLINED' ? 'text-rose-500' : 'text-ink-400',
            label: `${a.recipient_name || a.recipient_email} — ${a.action_status.toLowerCase()}`,
            sub:   a.action_type,
            time:  new Date(sr.sent_at),
          })
        }
      }
    }
  }

  entries.sort((a, b) => b.time - a.time)

  return (
    <div className="px-5 py-4">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Activity Log</p>
      <div className="space-y-3">
        {entries.map((e) => {
          const Icon = e.icon
          return (
            <div key={e.id} className="flex items-start gap-2.5">
              <div className={`mt-0.5 shrink-0 ${e.color}`}>
                <Icon size={13} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-ink-700 dark:text-ink-200 leading-snug truncate">{e.label}</p>
                {e.sub && <p className="text-[10px] text-ink-400 dark:text-ink-500 mt-0.5">{e.sub}</p>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Confirmation popup ────────────────────────────────────────────────────
function ConfirmSendPopup({ onDraft, onSend, onCancel, creating, error }) {
  return createPortal((
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-ink-900 rounded-xl shadow-2xl border border-ink-200 dark:border-white/10 w-full max-w-sm mx-4 p-6">
        <h3 className="text-base font-semibold text-ink-900 dark:text-ink-50 mb-1">Send Document</h3>
        <p className="text-sm text-ink-500 dark:text-ink-400 mb-4">
          Choose how to proceed with this signing request.
        </p>
        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2.5">
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-500" />
            <p className="text-xs text-rose-700 dark:text-rose-300 leading-snug">{error}</p>
          </div>
        )}
        <div className="space-y-3">
          <button
            onClick={onSend}
            disabled={creating}
            className="w-full flex items-center gap-3 rounded-lg border-2 border-brand-500 bg-brand-50 dark:bg-brand-500/10 px-4 py-3 text-left hover:bg-brand-100 dark:hover:bg-brand-500/20 transition-colors disabled:opacity-50"
          >
            <Send size={18} className="shrink-0 text-brand-600 dark:text-brand-400" />
            <div>
              <p className="text-sm font-semibold text-brand-700 dark:text-brand-300">Send for Signature</p>
              <p className="text-xs text-brand-600/70 dark:text-brand-400/70">Recipients receive an email immediately</p>
            </div>
            {creating === 'send' && <Loader2 size={16} className="ml-auto animate-spin text-brand-500" />}
          </button>
          <button
            onClick={onDraft}
            disabled={creating}
            className="w-full flex items-center gap-3 rounded-lg border border-ink-200 dark:border-white/15 bg-white dark:bg-ink-800 px-4 py-3 text-left hover:bg-ink-50 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
          >
            <FileEdit size={18} className="shrink-0 text-ink-500 dark:text-ink-400" />
            <div>
              <p className="text-sm font-semibold text-ink-700 dark:text-ink-200">Save as Draft</p>
              <p className="text-xs text-ink-400 dark:text-ink-500">Review and send later in Zoho Sign</p>
            </div>
            {creating === 'draft' && <Loader2 size={16} className="ml-auto animate-spin text-ink-400" />}
          </button>
        </div>
        <button
          onClick={onCancel}
          disabled={!!creating}
          className="mt-4 w-full text-center text-sm text-ink-400 hover:text-ink-600 dark:hover:text-ink-300 disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
    </div>
  ), document.body)
}

// ── Main component ────────────────────────────────────────────────────────
export default function SigningProcedure({ deal, ios = [] }) {
  const { can } = useAuth()
  const toast = useToast()
  const [activeTab, setActiveTab] = useState('requests') // 'requests' | 'log'
  const [requests, setRequests] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [notConfigured, setNotConfigured] = useState(false)
  const [pollingId, setPollingId] = useState(null)
  const [lastPolledAt, setLastPolledAt] = useState({})
  const [submittingId, setSubmittingId] = useState(null)
  const [, setTick] = useState(0)

  // Wizard state
  const [pickerOpen, setPickerOpen] = useState(false)
  const [wizardStep, setWizardStep] = useState(1)
  const [templates, setTemplates] = useState([])
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState(null)
  const [selectedTemplateFields, setSelectedTemplateFields] = useState([])
  const [extraFields, setExtraFields] = useState({})
  const [fieldsLoading, setFieldsLoading] = useState(false)
  const [templateActions, setTemplateActions] = useState([])
  const [recipients, setRecipients] = useState([])
  const [creating, setCreating] = useState(null) // null | 'send' | 'draft'
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [templateSearch, setTemplateSearch] = useState('')
  const [sendError, setSendError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await signApi.list(deal.id)
      setRequests(res.data || [])
      setNotConfigured(false)
    } catch (err) {
      if (err.status === 503) setNotConfigured(true)
    } finally {
      setLoaded(true)
    }
  }, [deal.id])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const openPicker = async () => {
    setPickerOpen(true)
    setWizardStep(1)
    setSelectedTemplateId(null)
    setSelectedTemplateFields([])
    setExtraFields({})
    setTemplateActions([])
    setRecipients([])
    setTemplates([])
    setConfirmOpen(false)
    setTemplateSearch('')
    setTemplatesLoading(true)
    try {
      const res = await signApi.listTemplates()
      setTemplates(res.data || [])
    } catch (err) {
      if (err.status === 503) { setNotConfigured(true); setPickerOpen(false); toast.error('Zoho Sign is not configured.') }
      else { toast.error(err.message); setPickerOpen(false) }
    } finally {
      setTemplatesLoading(false)
    }
  }

  // When template selected, fetch field values + recipient actions
  useEffect(() => {
    if (!selectedTemplateId) return
    setExtraFields({})
    setSelectedTemplateFields([])
    setTemplateActions([])
    setRecipients([])
    setFieldsLoading(true)
    signApi.fieldValues(deal.id, selectedTemplateId)
      .then((res) => {
        const prefilled = {}
        const fieldMeta = []
        for (const f of res.fields || []) {
          fieldMeta.push({ label: f.label, type: f.type, required: f.required, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height })
          if (f.value) prefilled[f.label] = f.value
        }
        setSelectedTemplateFields(fieldMeta)
        setExtraFields(prefilled)
        if (res.actions?.length) {
          setTemplateActions(res.actions)
          setRecipients(res.actions.map((a) => ({
            action_id:     a.action_id,
            role:          a.role,
            action_type:   a.action_type,
            signing_order: a.signing_order,
            name:          a.recipient_name  || '',
            email:         a.recipient_email || '',
          })))
        }
      })
      .catch(() => {})
      .finally(() => setFieldsLoading(false))
  }, [selectedTemplateId, deal.id])

  const doSend = async (forceDraft = false) => {
    if (!selectedTemplateId) return
    const latestIo = ios.length ? ios[0] : null
    setSendError(null)
    setCreating(forceDraft ? 'draft' : 'send')
    try {
      const res = await signApi.create(deal.id, {
        templateId: selectedTemplateId,
        ...(latestIo ? { ioId: latestIo.id } : {}),
        ...(Object.keys(extraFields).length ? { extraFields } : {}),
        ...(recipients.length ? { recipients } : {}),
        ...(forceDraft ? { forceDraft: true } : {}),
      })
      setConfirmOpen(false)
      setPickerOpen(false)
      if (res.status === 'inprogress') {
        toast.success('Document sent for signature. Recipients will receive an email shortly.')
      } else if (res.editUrl) {
        window.open(res.editUrl, '_blank', 'noopener,noreferrer')
        toast.info('Draft created — review and click Send inside Zoho Sign.')
      } else {
        toast.info('Draft created in Zoho Sign → Documents.')
      }
      await load()
    } catch (err) {
      setSendError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setCreating(null)
    }
  }

  const handleSync = async () => {
    setSyncing(true)
    try {
      const res = await signApi.sync(deal.id)
      setRequests(res.requests || [])
      if (res.synced > 0) {
        toast.success(`Synced ${res.synced} new document${res.synced > 1 ? 's' : ''} from Zoho Sign.`)
      } else {
        toast.info('No new documents found in Zoho Sign for this deal.')
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSyncing(false)
    }
  }

  const handlePoll = async (sr) => {
    setPollingId(sr.id)
    try {
      const res = await signApi.poll(deal.id, sr.id)
      setLastPolledAt((prev) => ({ ...prev, [sr.id]: new Date() }))
      toast.info(`Status: ${STATUS_LABEL[res.status] || res.status}`)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setPollingId(null)
    }
  }

  const handleSubmitDraft = async (sr) => {
    setSubmittingId(sr.id)
    try {
      await signApi.submit(deal.id, sr.id)
      toast.success('Document sent for signature.')
      await load()
    } catch (err) {
      toast.error(err.message || 'Failed to send document.')
    } finally {
      setSubmittingId(null)
    }
  }

  const missingRequired = selectedTemplateFields.filter(
    (f) => f.required && !(extraFields[f.label] || '').trim()
  )

  // Steps: 1=Select, 2=Preview, 3=Fill Fields, 4=Recipients, 5=Review & Send
  const canAdvance = () => {
    if (wizardStep === 1) return !!selectedTemplateId
    if (wizardStep === 2) return true
    if (wizardStep === 3) return missingRequired.length === 0
    if (wizardStep === 4) return recipients.every((r) => r.action_type === 'VIEW' || r.email.trim())
    return true
  }

  const canSend = can('deals', 'edit')
  if (!loaded) return null

  const selectedTemplate = templates.find((t) => t.template_id === selectedTemplateId)

  const filteredTemplates = templates.filter((t) =>
    !templateSearch || t.template_name.toLowerCase().includes(templateSearch.toLowerCase())
  )

  const folderGroups = (() => {
    const groups = {}
    for (const t of filteredTemplates) {
      const folder = t.folder_name || ''
      if (!groups[folder]) groups[folder] = []
      groups[folder].push(t)
    }
    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([folder, items]) => ({ folder, items }))
  })()

  return (
    <>
      <Card>
        <CardHeader
          title="Signing Procedure"
          icon={PenLine}
          action={
            canSend && !notConfigured && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" icon={syncing ? Loader2 : RotateCcw} onClick={handleSync}
                  disabled={syncing} title="Sync from Zoho Sign">
                  Sync
                </Button>
                <Button size="sm" variant="secondary" icon={PenLine} onClick={openPicker}>
                  Send for Signature
                </Button>
              </div>
            )
          }
        />
        {/* Tabs */}
        {!notConfigured && (
          <div className="flex border-b border-ink-100 dark:border-white/10 px-5 gap-4">
            {[{ id: 'requests', label: 'Documents' }, { id: 'log', label: 'Activity Log' }].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 text-xs font-semibold border-b-2 transition-colors -mb-px ${
                  activeTab === tab.id
                    ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                    : 'border-transparent text-ink-400 dark:text-ink-500 hover:text-ink-600 dark:hover:text-ink-300'
                }`}
              >
                {tab.label}
                {tab.id === 'log' && requests.length > 0 && (
                  <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-ink-200 dark:bg-white/10 text-[9px] font-bold text-ink-500 dark:text-ink-400 w-4 h-4">
                    {requests.length}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <CardBody className={requests.length && !notConfigured ? 'p-0' : ''}>
          {notConfigured ? (
            <div className="rounded bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-4 py-3">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Zoho Sign is not configured</p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Add <code className="font-mono">ZOHO_CLIENT_ID</code>, <code className="font-mono">ZOHO_CLIENT_SECRET</code>,{' '}
                <code className="font-mono">ZOHO_REFRESH_TOKEN</code> to <code className="font-mono">server/.env</code>.
              </p>
            </div>
          ) : activeTab === 'requests' ? (
            requests.length ? (
              <div className="divide-y divide-ink-100 dark:divide-white/10">
                {requests.map((sr) => (
                  <SignRequestRow key={sr.id} sr={sr} deal={deal} canSend={canSend}
                    pollingId={pollingId} lastPolledAt={lastPolledAt} onPoll={handlePoll}
                    submittingId={submittingId} onSubmit={handleSubmitDraft} />
                ))}
              </div>
            ) : (
              <EmptyState title="No sign requests sent yet." />
            )
          ) : (
            <ActivityLog requests={requests} />
          )}
        </CardBody>
      </Card>

      {/* Confirmation popup */}
      {confirmOpen && (
        <ConfirmSendPopup
          creating={creating}
          error={sendError}
          onSend={() => doSend(false)}
          onDraft={() => doSend(true)}
          onCancel={() => !creating && setConfirmOpen(false)}
        />
      )}

      {/* Send for Signature — 5-step wizard */}
      <Modal
        open={pickerOpen}
        onClose={() => !creating && setPickerOpen(false)}
        title="Send for Signature"
        size="full"
        noPadding
        footer={
          <>
            <Button
              variant="secondary"
              icon={wizardStep === 1 ? X : ChevronLeft}
              onClick={wizardStep === 1 ? () => setPickerOpen(false) : () => setWizardStep((s) => s - 1)}
              disabled={!!creating}
            >
              {wizardStep === 1 ? 'Cancel' : 'Back'}
            </Button>
            {wizardStep < 5 ? (
              <div className="flex items-center gap-3">
                {wizardStep === 3 && missingRequired.length > 0 && (
                  <span className="text-xs text-rose-500">
                    {missingRequired.length} required field{missingRequired.length > 1 ? 's' : ''} missing
                  </span>
                )}
                <Button variant="primary" icon={ChevronRight} iconPosition="right" onClick={() => setWizardStep((s) => s + 1)} disabled={!canAdvance()}>
                  Continue
                </Button>
              </div>
            ) : (
              <Button variant="primary" icon={Send} onClick={() => { setSendError(null); setConfirmOpen(true) }} disabled={!!creating}>
                Send for Signature
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col flex-1 min-h-0">
          <WizardStepper step={wizardStep} />

          {/* ── Step 1: Select Template ── */}
          {wizardStep === 1 && (
            <div className="flex flex-col flex-1 min-h-0">
              {/* Search bar */}
              <div className="shrink-0 px-6 py-3 border-b border-ink-100 dark:border-white/10 bg-white dark:bg-ink-900">
                <div className="relative max-w-sm">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
                  <input
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Search templates…"
                    className="w-full pl-8 pr-3 py-2 text-sm font-primary rounded-lg border border-ink-200 dark:border-white/15 bg-ink-50 dark:bg-ink-800 text-ink-800 dark:text-ink-100 placeholder-ink-400 dark:placeholder-ink-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-400 transition-colors"
                  />
                </div>
              </div>

              {/* Template grid */}
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {templatesLoading ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-ink-400">
                    <Loader2 size={22} className="animate-spin text-brand-400" />
                    <span className="font-primary">Loading templates…</span>
                  </div>
                ) : filteredTemplates.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 gap-2 text-center">
                    <FileText size={32} className="text-ink-200 dark:text-ink-700" />
                    <p className="text-sm font-primary text-ink-400 dark:text-ink-500 mt-1">
                      {templateSearch ? `No templates matching "${templateSearch}"` : 'No templates found in your Zoho Sign account.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6 max-w-5xl mx-auto">
                    {folderGroups.map(({ folder, items }) => (
                      <div key={folder || '__none__'}>
                        {folder && (
                          <div className="flex items-center gap-2 mb-3">
                            <FolderOpen size={12} className="text-ink-400 dark:text-ink-500 shrink-0" />
                            <span className="text-[10px] font-primary font-semibold uppercase tracking-widest text-ink-400 dark:text-ink-500 whitespace-nowrap">{folder}</span>
                            <div className="flex-1 h-px bg-ink-100 dark:bg-white/8" />
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                          {items.map((t) => {
                            const selected = selectedTemplateId === t.template_id
                            return (
                              <button
                                key={t.template_id}
                                onClick={() => setSelectedTemplateId(t.template_id)}
                                className={`group relative text-left rounded-xl border-2 p-4 transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 ${
                                  selected
                                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/12 shadow-md shadow-brand-500/10'
                                    : 'border-ink-200 dark:border-white/10 hover:border-brand-300 dark:hover:border-brand-500/40 bg-white dark:bg-ink-800/60 hover:shadow-md hover:shadow-ink-900/5 dark:hover:shadow-black/20'
                                }`}
                              >
                                {selected && (
                                  <div className="absolute top-2.5 right-2.5">
                                    <CheckCircle2 size={15} className="text-brand-500" />
                                  </div>
                                )}

                                {/* Icon block */}
                                <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                                  selected
                                    ? 'bg-brand-100 dark:bg-brand-500/20'
                                    : 'bg-ink-100 dark:bg-white/8 group-hover:bg-brand-50 dark:group-hover:bg-brand-500/10'
                                }`}>
                                  <FileText size={18} className={`transition-colors ${selected ? 'text-brand-500' : 'text-ink-400 group-hover:text-brand-500'}`} />
                                </div>

                                {/* Template name */}
                                <p className={`text-[13px] font-primary font-semibold leading-snug break-words ${
                                  selected ? 'text-brand-700 dark:text-brand-300' : 'text-ink-800 dark:text-ink-100'
                                }`}>
                                  {t.template_name}
                                </p>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Step 2: Preview ── */}
          {wizardStep === 2 && (
            <div className="flex flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 min-w-0 overflow-y-auto bg-ink-50 dark:bg-ink-950 p-4">
                <div className="mb-3 flex items-center gap-2 max-w-4xl mx-auto">
                  <FileText size={14} className="text-brand-400" />
                  <span className="text-sm font-primary font-semibold text-ink-700 dark:text-ink-200">{selectedTemplate?.template_name}</span>
                  <span className="text-xs font-primary text-ink-400 dark:text-ink-500 ml-auto italic">Preview — fields will be filled in the next step</span>
                </div>
                <TemplatePDFPreview templateId={selectedTemplateId} fields={[]} extraFields={{}} />
              </div>
            </div>
          )}

          {/* ── Step 3: Fill Fields ── */}
          {wizardStep === 3 && (
            <div className="flex flex-1 min-h-0 overflow-hidden">
              {/* PDF preview */}
              <div className="flex-1 min-w-0 overflow-y-auto bg-ink-50 dark:bg-ink-950 p-4">
                <TemplatePDFPreview
                  templateId={selectedTemplateId}
                  fields={selectedTemplateFields}
                  extraFields={extraFields}
                />
              </div>

              {/* Fill fields panel */}
              <div className="w-72 shrink-0 overflow-y-auto border-l border-ink-100 dark:border-white/10 px-4 py-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400 flex items-center gap-1.5 sticky top-0 bg-white dark:bg-ink-900 pb-2 z-10">
                  <FileText size={11} /> Fill Fields
                </p>
                {fieldsLoading ? (
                  <div className="flex items-center gap-2 py-6 text-xs text-ink-400">
                    <Loader2 size={13} className="animate-spin" /> Loading fields…
                  </div>
                ) : selectedTemplateFields.length === 0 ? (
                  <p className="text-xs text-ink-400 py-4">No prefill fields for this template.</p>
                ) : (
                  <div className="space-y-4">
                    {selectedTemplateFields.map((f) => {
                      const val = extraFields[f.label] || ''
                      const isFilled = val.trim() !== ''
                      return (
                        <div key={f.label}>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-medium text-ink-600 dark:text-ink-300">
                              {f.label}{f.required && <span className="text-rose-500 ml-0.5">*</span>}
                            </label>
                            {isFilled && <span className="text-[10px] text-brand-500 dark:text-brand-400 font-medium">auto-filled</span>}
                          </div>
                          <input
                            value={val}
                            onChange={(e) => setExtraFields((prev) => ({ ...prev, [f.label]: e.target.value }))}
                            placeholder={`Enter ${f.label.toLowerCase()}`}
                            className={`w-full rounded border px-3 py-2 text-sm text-ink-800 dark:text-ink-100 placeholder-ink-300 dark:placeholder-ink-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40 transition-colors ${
                              isFilled
                                ? 'border-brand-400 bg-brand-50 dark:bg-brand-500/10 dark:border-brand-500'
                                : 'border-ink-200 dark:border-white/15 bg-white dark:bg-ink-800'
                            }`}
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Step 4: Recipients ── */}
          {wizardStep === 4 && (
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {fieldsLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-400">
                  <Loader2 size={16} className="animate-spin" /> Loading recipients…
                </div>
              ) : (
                <div className="space-y-4 max-w-2xl mx-auto">
                  {recipients.length === 0 && (
                    <p className="text-sm text-ink-400 dark:text-ink-500">No recipient roles from template. Add recipients below.</p>
                  )}
                  {recipients.map((r, i) => {
                    const isExtra = !r.action_id
                    return (
                      <div key={r.action_id || r._tempId} className="rounded-lg border border-ink-200 dark:border-white/10 overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-2.5 bg-ink-50 dark:bg-white/5 border-b border-ink-100 dark:border-white/10">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-200 dark:bg-ink-700 text-xs font-bold text-ink-600 dark:text-ink-300">
                            {r.signing_order || i + 1}
                          </span>
                          {isExtra ? (
                            <>
                              <input
                                value={r.role}
                                onChange={(e) => setRecipients((prev) => prev.map((x, idx) => idx === i ? { ...x, role: e.target.value } : x))}
                                placeholder="Role name (e.g. CC, Legal)"
                                className="flex-1 min-w-0 rounded border border-ink-200 dark:border-white/15 bg-white dark:bg-ink-800 px-2.5 py-1 text-sm text-ink-800 dark:text-ink-100 placeholder-ink-400 dark:placeholder-ink-600 focus:outline-none focus:ring-1 focus:ring-brand-500/40"
                              />
                              <span className="shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold bg-ink-100 text-ink-600 dark:bg-white/10 dark:text-ink-400">
                                Receives a copy
                              </span>
                              <button
                                onClick={() => setRecipients((prev) => prev.filter((_, idx) => idx !== i))}
                                className="text-ink-300 dark:text-ink-600 hover:text-rose-500 dark:hover:text-rose-400 ml-1"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="text-sm font-semibold text-ink-800 dark:text-ink-100 flex-1 truncate">{r.role}</span>
                              <ActionTypePill type={r.action_type} />
                            </>
                          )}
                        </div>
                        <div className="p-4 grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-ink-500 dark:text-ink-400 mb-1">Name</label>
                            <input
                              value={r.name}
                              onChange={(e) => setRecipients((prev) => prev.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))}
                              placeholder="Full name"
                              className="w-full rounded border border-ink-200 dark:border-white/15 bg-white dark:bg-ink-800 px-3 py-2 text-sm text-ink-800 dark:text-ink-100 placeholder-ink-300 dark:placeholder-ink-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-ink-500 dark:text-ink-400 mb-1">
                              Email{r.action_type !== 'VIEW' && <span className="text-rose-400 ml-0.5">*</span>}
                            </label>
                            <input
                              value={r.email}
                              onChange={(e) => setRecipients((prev) => prev.map((x, idx) => idx === i ? { ...x, email: e.target.value } : x))}
                              placeholder="email@example.com"
                              type="email"
                              className="w-full rounded border border-ink-200 dark:border-white/15 bg-white dark:bg-ink-800 px-3 py-2 text-sm text-ink-800 dark:text-ink-100 placeholder-ink-300 dark:placeholder-ink-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              {selectedTemplate?.edit_url && (
                <p className="mt-4 text-[11px] text-ink-400 dark:text-ink-500 leading-snug">
                  To add or change recipients,{' '}
                  <a
                    href={selectedTemplate.edit_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand-500 hover:text-brand-600 dark:hover:text-brand-400 underline underline-offset-2"
                  >
                    edit the template in Zoho Sign
                  </a>.
                </p>
              )}
            </div>
          )}

          {/* ── Step 5: Review & Send ── */}
          {wizardStep === 5 && (
            <div className="flex flex-1 min-h-0 overflow-hidden">
              {/* Summary panel */}
              <div className="w-72 shrink-0 overflow-y-auto border-r border-ink-100 dark:border-white/10 px-4 py-5 space-y-5">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">Template</p>
                  <p className="text-sm font-medium text-ink-800 dark:text-ink-100">
                    {selectedTemplate?.template_name || selectedTemplateId}
                  </p>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500 flex items-center gap-1.5">
                    <Users size={11} /> Recipients
                  </p>
                  <div className="space-y-2">
                    {recipients.map((r) => (
                      <div key={r.action_id || r._tempId} className="rounded border border-ink-100 dark:border-white/10 p-2.5">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-semibold text-ink-600 dark:text-ink-300 truncate flex-1">{r.role}</span>
                          <ActionTypePill type={r.action_type} />
                        </div>
                        <p className="text-xs text-ink-700 dark:text-ink-200 truncate">{r.name || <em className="text-ink-300">No name</em>}</p>
                        <p className="text-xs text-ink-500 dark:text-ink-400 truncate">
                          {r.email || <em className="text-amber-500">No email set</em>}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {Object.keys(extraFields).length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500 flex items-center gap-1.5">
                      <FileText size={11} /> Fields
                    </p>
                    <div className="space-y-1.5">
                      {Object.entries(extraFields).slice(0, 7).map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-2 text-xs">
                          <span className="text-ink-500 dark:text-ink-400 truncate">{label}</span>
                          <span className="text-ink-700 dark:text-ink-200 font-medium shrink-0 max-w-[7rem] truncate">{value}</span>
                        </div>
                      ))}
                      {Object.keys(extraFields).length > 7 && (
                        <p className="text-[11px] text-ink-400">+{Object.keys(extraFields).length - 7} more fields</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* PDF preview with field overlays */}
              <div className="flex-1 min-w-0 overflow-y-auto bg-ink-50 dark:bg-ink-950 p-4">
                <TemplatePDFPreview
                  templateId={selectedTemplateId}
                  fields={selectedTemplateFields}
                  extraFields={extraFields}
                />
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
