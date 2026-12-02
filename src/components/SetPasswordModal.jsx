import React, { useState } from 'react'
import { Check, X as XIcon, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import Modal from './ui/Modal'
import Button from './ui/Button'
import Input from './ui/Input'
import FormField from './ui/FormField'
import { authApi } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const RULES = [
  { key: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { key: 'upper', label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { key: 'digit', label: 'One number', test: (p) => /[0-9]/.test(p) },
  { key: 'symbol', label: 'One special character', test: (p) => /[^A-Za-z0-9]/.test(p) },
]

export default function SetPasswordModal() {
  const { user, refreshUser } = useAuth()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!user?.mustResetPassword) return null

  const failedRules = RULES.filter((r) => !r.test(password))
  const matches = password.length > 0 && password === confirm
  const canSubmit = failedRules.length === 0 && matches

  const submit = async (e) => {
    e.preventDefault()
    if (!canSubmit) return
    setSaving(true)
    setError('')
    try {
      await authApi.setPassword(password)
      toast.success('Password set. You are all set.')
      await refreshUser()
    } catch (err) {
      setError(err.message || 'Could not set password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => {}}
      title="Set your password"
      subtitle="For your security, you must set a new password before continuing."
      footer={<Button onClick={submit} loading={saving} disabled={!canSubmit}>Set password &amp; continue</Button>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}

        <FormField label="New password">
          <div className="relative">
            <Input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="pr-10" autoFocus />
            <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-200">
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </FormField>
        <FormField label="Confirm password" error={confirm && !matches ? 'Passwords do not match.' : undefined}>
          <Input type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" />
        </FormField>

        <div className="rounded-xl border border-ink-100 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/40 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-500 dark:text-ink-400"><ShieldCheck size={13} /> Password requirements</p>
          <ul className="space-y-1">
            {RULES.map((r) => {
              const ok = r.test(password)
              return (
                <li key={r.key} className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink-400 dark:text-ink-500'}`}>
                  {ok ? <Check size={13} /> : <XIcon size={13} />} {r.label}
                </li>
              )
            })}
          </ul>
        </div>
      </form>
    </Modal>
  )
}
