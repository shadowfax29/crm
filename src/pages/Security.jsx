import React, { useEffect, useState } from 'react'
import { ShieldCheck, ShieldOff, Copy, Check, RefreshCw } from 'lucide-react'
import { authApi } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Modal from '../components/ui/Modal'
import Badge from '../components/ui/Badge'
import FormField from '../components/ui/FormField'

export default function Security() {
  const { user } = useAuth()
  const toast = useToast()
  const canManage = !!(user?.isRoot || user?.isSuper)
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)

  const [backupCodes, setBackupCodes] = useState(null)
  const [copied, setCopied] = useState(false)

  // Password-confirm modal (shared by Enable/Disable/Regenerate — Root/Super only)
  const [confirmAction, setConfirmAction] = useState(null) // 'enable' | 'disable' | 'regenerate' | null
  const [confirmPassword, setConfirmPassword] = useState('')
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [confirmError, setConfirmError] = useState('')

  const load = () => {
    setLoading(true)
    authApi.me2fa().then(setStatus).catch(() => setStatus(null)).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const copyBackupCodes = async () => {
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard unavailable */ }
  }

  const runConfirmedAction = async (e) => {
    e.preventDefault()
    setConfirmLoading(true)
    setConfirmError('')
    try {
      if (confirmAction === 'disable') {
        await authApi.me2faDisable(confirmPassword)
        toast.success('Two-factor authentication disabled.')
      } else if (confirmAction === 'enable') {
        // Re-enabling reuses the existing secret — no QR, no password needed
        // (that's why 'enable' skips the password modal entirely below).
        await authApi.adminSetUserTotp(user.id, true)
        toast.success('Two-factor authentication enabled. You\'ll be asked for a code on your next login.')
      } else if (confirmAction === 'regenerate') {
        const res = await authApi.me2faRegenerateBackupCodes(confirmPassword)
        setBackupCodes(res.backupCodes)
        toast.success('Backup codes regenerated — your old codes no longer work.')
      }
      setConfirmAction(null)
      setConfirmPassword('')
      load()
    } catch (err) {
      setConfirmError(err.message)
    } finally {
      setConfirmLoading(false)
    }
  }

  const enableNow = async () => {
    setConfirmLoading(true)
    try {
      await authApi.adminSetUserTotp(user.id, true)
      toast.success('Two-factor authentication enabled. You\'ll be asked for a code on your next login.')
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setConfirmLoading(false)
    }
  }

  return (
    <div className="tm-bg tm-bg--held max-w-2xl">
      <div className="mb-6">
        <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Security</h1>
        <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Two-factor authentication for your account.</p>
      </div>

      <Card>
        <CardHeader
          icon={ShieldCheck}
          title="Two-Factor Authentication"
          subtitle="A Google Authenticator code is required in addition to your password when signing in."
        />
        <CardBody>
          {loading ? (
            <p className="text-sm text-ink-400">Loading…</p>
          ) : backupCodes ? (
            <div className="space-y-4">
              <p className="text-sm text-ink-600 dark:text-ink-300">Save these backup codes somewhere safe — each can be used once to sign in if you lose access to your authenticator app. They won't be shown again.</p>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-ink-100 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/60 p-4 font-secondary text-sm text-ink-800 dark:text-ink-100">
                {backupCodes.map((c) => <span key={c}>{c}</span>)}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" icon={copied ? Check : Copy} onClick={copyBackupCodes}>{copied ? 'Copied' : 'Copy codes'}</Button>
                <Button onClick={() => setBackupCodes(null)}>Done</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Badge color={status?.enabled ? 'green' : 'slate'}>{status?.enabled ? 'Enabled' : 'Disabled'}</Badge>
                {status?.enabled && (
                  <span className="text-xs text-ink-500 dark:text-ink-400">{status.backupCodesRemaining} backup code{status.backupCodesRemaining === 1 ? '' : 's'} remaining</span>
                )}
              </div>

              {!canManage ? (
                <p className="text-sm text-ink-500 dark:text-ink-400">
                  {status?.enabled
                    ? 'Two-factor authentication is required on your account. Only a Root or Super User can change this.'
                    : 'Two-factor authentication has been disabled for your account by an administrator.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {status?.enabled ? (
                    <>
                      <Button variant="secondary" icon={RefreshCw} onClick={() => { setConfirmAction('regenerate'); setConfirmError('') }}>
                        Regenerate backup codes
                      </Button>
                      <Button variant="danger" icon={ShieldOff} onClick={() => { setConfirmAction('disable'); setConfirmError('') }}>
                        Disable 2FA
                      </Button>
                    </>
                  ) : (
                    <Button icon={ShieldCheck} loading={confirmLoading} onClick={enableNow}>Enable 2FA</Button>
                  )}
                </div>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={confirmAction === 'disable' || confirmAction === 'regenerate'}
        onClose={() => { setConfirmAction(null); setConfirmPassword(''); setConfirmError('') }}
        title={confirmAction === 'disable' ? 'Disable two-factor authentication?' : 'Regenerate backup codes?'}
        subtitle="Confirm your password to continue."
        footer={(
          <>
            <Button variant="secondary" onClick={() => { setConfirmAction(null); setConfirmPassword('') }}>Cancel</Button>
            <Button variant={confirmAction === 'disable' ? 'danger' : 'primary'} loading={confirmLoading} onClick={runConfirmedAction}>
              {confirmAction === 'disable' ? 'Disable 2FA' : 'Regenerate codes'}
            </Button>
          </>
        )}
      >
        <form onSubmit={runConfirmedAction} className="space-y-3">
          <FormField label="Current password" required>
            <Input type="password" autoFocus value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </FormField>
          {confirmError && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{confirmError}</p>}
          {confirmAction === 'regenerate' && (
            <p className="text-xs text-ink-500 dark:text-ink-400">Your existing backup codes will stop working immediately.</p>
          )}
        </form>
      </Modal>
    </div>
  )
}
