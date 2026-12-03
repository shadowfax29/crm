import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Paperclip, FileText, Image, Film, Archive, XCircle } from 'lucide-react'
import { tktApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import Button from '../../components/ui/Button'

const PRIORITIES = [
  { key: 'URGENT', color: 'text-rose-500 border-rose-400 bg-rose-50 dark:bg-rose-900/20' },
  { key: 'HIGH',   color: 'text-orange-500 border-orange-400 bg-orange-50 dark:bg-orange-900/20' },
  { key: 'MEDIUM', color: 'text-brand-600 border-brand-500 bg-brand-50 dark:bg-brand-900/20' },
  { key: 'LOW',    color: 'text-ink-500 border-ink-300 bg-ink-50 dark:bg-ink-800/40' },
]

function fileIcon(mime) {
  if (!mime) return FileText
  if (mime.startsWith('image/')) return Image
  if (mime.startsWith('video/')) return Film
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('tar') || mime.includes('gz')) return Archive
  return FileText
}

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function NewTicketModal({ onClose, onCreated }) {
  const toast = useToast()
  const fileInputRef = useRef(null)
  const [catalog, setCatalog] = useState(null)
  const [selectedSubId, setSelectedSubId] = useState('')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('MEDIUM')
  const [fields, setFields] = useState({})
  const [files, setFiles] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    tktApi.catalog().then((r) => setCatalog(r.response)).catch(() => {})
  }, [])

  const selectedSub = catalog?.types?.find((t) => String(t.id) === selectedSubId)

  const handleField = (key, val) => setFields((f) => ({ ...f, [key]: val }))

  const addFiles = (e) => {
    const added = Array.from(e.target.files || [])
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name + f.size))
      return [...prev, ...added.filter((f) => !existing.has(f.name + f.size))]
    })
    e.target.value = ''
  }

  const removeFile = (idx) => setFiles((f) => f.filter((_, i) => i !== idx))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!selectedSubId) { setError('Please select a category.'); return }
    if (!subject.trim()) { setError('Subject is required.'); return }
    if (!description.trim()) { setError('Description is required.'); return }
    for (const f of selectedSub?.fields || []) {
      if (f.required && !fields[f.key]) { setError(`"${f.label}" is required.`); return }
    }
    setSaving(true)
    setError('')
    try {
      const r = await tktApi.create({ subcategoryId: Number(selectedSubId), subject, description, priority, fields })
      const key = r.response?.key
      if (files.length > 0 && key) {
        try { await tktApi.uploadAttachments(key, files) } catch {}
      }
      toast.success(`Ticket ${key} created.`)
      onCreated(key)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // Group types by category name for <optgroup>
  const catOrder = []
  const catMap = {}
  for (const t of catalog?.types || []) {
    const catName = t.categoryName || `Category ${t.categoryId}`
    if (!catMap[catName]) { catMap[catName] = []; catOrder.push(catName) }
    catMap[catName].push(t)
  }

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex min-h-full items-center justify-center p-4 pointer-events-none">
      <div className="relative w-full max-w-xl bg-white dark:bg-ink-900 shadow-2xl flex flex-col pointer-events-auto animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-ink-100 dark:border-white/10 shrink-0">
          <div>
            <h2 className="text-base font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">New Ticket</h2>
            <p className="text-xs text-ink-400 mt-0.5">Fill in the details to raise a support ticket.</p>
          </div>
          <button type="button" onClick={onClose} className="text-ink-400 hover:text-ink-700 dark:hover:text-ink-200 transition-colors p-1">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {!catalog && (
            <div className="flex items-center gap-2 text-sm text-ink-400">
              <div className="w-4 h-4 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
              Loading categories…
            </div>
          )}

          {catalog && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-1.5">
                Type / Category <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedSubId}
                onChange={(e) => { setSelectedSubId(e.target.value); setFields({}) }}
                className="h-10 w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none focus:bg-white dark:focus:bg-ink-700 transition-colors"
              >
                <option value="">— Select type —</option>
                {catOrder.map((catName) => (
                  <optgroup key={catName} label={catName}>
                    {catMap[catName].map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-1.5">
              Subject <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue"
              className="h-10 w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 text-sm text-ink-800 dark:text-ink-200 placeholder-ink-400 focus:border-brand-500 focus:outline-none focus:bg-white dark:focus:bg-ink-700 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-1.5">
              Description <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              placeholder="Describe the issue in detail…"
              className="w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 py-2.5 text-sm text-ink-800 dark:text-ink-200 placeholder-ink-400 focus:border-brand-500 focus:outline-none focus:bg-white dark:focus:bg-ink-700 transition-colors resize-none"
            />
          </div>

          {/* Priority */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-2">Priority</label>
            <div className="flex gap-2">
              {PRIORITIES.map(({ key, color }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPriority(key)}
                  className={`flex-1 h-9 rounded-lg text-xs font-bold uppercase tracking-wide border-2 transition-all ${
                    priority === key ? color + ' border-current' : 'border-ink-200 dark:border-white/10 text-ink-500 dark:text-ink-400 bg-transparent hover:border-ink-300'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic fields */}
          {selectedSub?.fields?.map((f) => (
            <div key={f.key}>
              <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-1.5">
                {f.label} {f.required && <span className="text-rose-500">*</span>}
              </label>
              {f.type === 'TEXTAREA' ? (
                <textarea
                  value={fields[f.key] || ''}
                  onChange={(e) => handleField(f.key, e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 py-2 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none focus:bg-white transition-colors resize-none"
                />
              ) : f.type === 'SELECT' ? (
                <select
                  value={fields[f.key] || ''}
                  onChange={(e) => handleField(f.key, e.target.value)}
                  className="h-10 w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none transition-colors"
                >
                  <option value="">— Select —</option>
                  {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  type={f.type === 'NUMBER' ? 'number' : f.type === 'DATE' ? 'date' : 'text'}
                  value={fields[f.key] || ''}
                  onChange={(e) => handleField(f.key, e.target.value)}
                  className="h-10 w-full rounded-lg border border-ink-200 dark:border-white/10 bg-ink-50 dark:bg-ink-800 px-3 text-sm text-ink-800 dark:text-ink-200 focus:border-brand-500 focus:outline-none focus:bg-white transition-colors"
                />
              )}
            </div>
          ))}

          {/* File attachments */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400 mb-2">Attachments</label>

            {/* Drop zone / picker */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center gap-2 h-10 px-3 rounded-lg border border-dashed border-ink-300 dark:border-white/15 text-xs text-ink-500 dark:text-ink-400 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
            >
              <Paperclip size={13} />
              Attach files (images, docs, videos — max 20 MB each)
            </button>
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={addFiles} />

            {files.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {files.map((f, i) => {
                  const Icon = fileIcon(f.type)
                  return (
                    <div key={i} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-ink-50 dark:bg-ink-800/60 border border-ink-100 dark:border-white/5">
                      <Icon size={14} className="text-ink-400 shrink-0" />
                      <span className="flex-1 text-xs text-ink-700 dark:text-ink-200 truncate">{f.name}</span>
                      <span className="text-[10px] text-ink-400 shrink-0">{humanSize(f.size)}</span>
                      <button type="button" onClick={() => removeFile(i)} className="text-ink-400 hover:text-rose-500 transition-colors shrink-0">
                        <XCircle size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="shrink-0 px-6 py-4 border-t border-ink-100 dark:border-white/10 flex gap-3">
          <Button type="button" variant="secondary" size="md" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            type="submit"
            size="md"
            loading={saving}
            disabled={!catalog}
            className="flex-1"
            onClick={handleSubmit}
          >
            Submit Ticket
          </Button>
        </div>
      </div>
      </div>
    </div>,
    document.body
  )
}
