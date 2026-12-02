import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Lock, Eye, EyeOff, Check, X as XIcon, ShieldCheck, ArrowRight, KeyRound } from 'lucide-react'
import { authApi } from '../api/client'
import { useTheme } from '../context/ThemeContext'
import logoDark from '../assets/tapmind-logo-dark.svg'
import logoLight from '../assets/logo-light.png'

const RULES = [
  { key: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { key: 'upper', label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { key: 'digit', label: 'One number', test: (p) => /[0-9]/.test(p) },
  { key: 'symbol', label: 'One special character', test: (p) => /[^A-Za-z0-9]/.test(p) },
]

function Field({ icon: Icon, ...props }) {
  return (
    <div className="relative">
      <Icon size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400 dark:text-ink-500" />
      <input
        {...props}
        className="h-11 w-full rounded-xl border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 pl-10 pr-10 text-sm text-ink-900 dark:text-white placeholder:text-ink-400 dark:placeholder:text-ink-500 outline-none transition-colors focus:border-brand-400 dark:focus:border-brand-500"
      />
    </div>
  )
}

export default function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { isDark } = useTheme()
  const token = params.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const matches = password.length > 0 && password === confirm
  const failedRules = RULES.filter((r) => !r.test(password))
  const canSubmit = !!token && failedRules.length === 0 && matches

  const submit = async (e) => {
    e.preventDefault()
    if (!canSubmit) return
    setSaving(true)
    setError('')
    try {
      await authApi.resetPassword(token, password)
      setDone(true)
    } catch (err) {
      setError(err.message || 'Could not reset password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-white dark:bg-ink-950">
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-ink-950 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 -top-24 h-96 w-96 animate-blob-float rounded-full bg-brand-600/25 blur-3xl" />
          <div className="absolute -bottom-24 right-0 h-80 w-80 animate-blob-float rounded-full bg-brand-500/10 blur-3xl [animation-delay:3s]" />
        </div>
        <div className="relative animate-fade-in">
          <img src={logoDark} alt="TapMind" className="h-8 w-auto object-contain" />
        </div>
        <div className="relative max-w-sm animate-fade-in-up">
          <span className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-brand-400 ring-1 ring-white/10">
            <KeyRound size={18} />
          </span>
          <h1 className="text-2xl font-bold leading-tight text-white">Account security, taken seriously.</h1>
          <p className="mt-3 text-sm text-ink-400">
            Reset links expire after 24 hours and every password is checked against a real complexity policy before it's accepted.
          </p>
        </div>
        <p className="relative text-xs text-ink-600 animate-fade-in [animation-delay:600ms]">© {new Date().getFullYear()} TapMind. All rights reserved.</p>
      </div>

      <div className="flex w-full flex-col items-center justify-center px-6 py-10 lg:w-1/2">
        <div className="w-full max-w-sm">
          <img src={isDark ? logoDark : logoLight} alt="TapMind" className="mx-auto mb-6 h-8 w-auto object-contain lg:hidden" />

          {!token ? (
            <div className="animate-fade-in-up text-center">
              <h1 className="text-2xl font-bold text-ink-900 dark:text-white">Invalid link</h1>
              <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">This reset link is missing its token. Ask your Administrator to send a new one.</p>
              <Link to="/login" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 dark:text-brand-400 hover:underline">
                Back to sign in <ArrowRight size={14} />
              </Link>
            </div>
          ) : done ? (
            <div className="animate-fade-in-up text-center">
              <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Check size={22} />
              </span>
              <h1 className="text-2xl font-bold text-ink-900 dark:text-white">Password reset</h1>
              <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">You can now sign in with your new password.</p>
              <button
                onClick={() => navigate('/login')}
                className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-sm shadow-brand-600/20 hover:bg-brand-700"
              >
                Go to sign in <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8 text-center lg:text-left animate-fade-in-up">
                <h1 className="text-2xl font-bold text-ink-900 dark:text-white">Reset your password</h1>
                <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">Choose a new password to finish resetting your account.</p>
              </div>

              <form onSubmit={submit} className="space-y-4">
                {error && <p className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">{error}</p>}

                <div className="animate-fade-in-up [animation-delay:60ms]">
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400">New password</label>
                  <div className="relative">
                    <Field icon={Lock} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus placeholder="••••••••" />
                    <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-200">
                      {show ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="animate-fade-in-up [animation-delay:120ms]">
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400">Confirm password</label>
                  <Field icon={Lock} type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" />
                  {confirm && !matches && <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">Passwords do not match.</p>}
                </div>

                <div className="animate-fade-in-up rounded-xl border border-ink-100 dark:border-white/10 bg-ink-50/60 dark:bg-ink-900/60 p-3 [animation-delay:180ms]">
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

                <button
                  type="submit"
                  disabled={!canSubmit || saving}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-sm shadow-brand-600/20 transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60 animate-fade-in-up [animation-delay:220ms]"
                >
                  {saving ? 'Resetting…' : 'Reset password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
