import React from 'react'
import { AlertTriangle } from 'lucide-react'
import Modal from './Modal'
import Button from './Button'

export default function ConfirmDialog({ open, onClose, onConfirm, title = 'Are you sure?', description, confirmLabel = 'Delete', danger = true, loading }) {
  return (
    <Modal open={open} onClose={onClose} title="" size="sm">
      <div className="flex flex-col items-center text-center">
        <span className={`mb-3 flex h-11 w-11 items-center justify-center rounded-full ${danger ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400' : 'bg-brand-50 dark:bg-brand-500/15 text-brand-600 dark:text-brand-400'}`}>
          <AlertTriangle size={20} />
        </span>
        <h3 className="text-sm font-semibold text-ink-900 dark:text-white">{title}</h3>
        {description && <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-400">{description}</p>}
        <div className="mt-5 flex w-full gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} className="flex-1" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  )
}
