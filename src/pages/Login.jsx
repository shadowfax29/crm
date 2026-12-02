import React, { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, ArrowRight, Sparkles, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { authApi } from '../api/client'
import { firstAllowedPath } from '../constants/modules'
import tapmindLogo from '../assets/tapmind-logo-dark.svg'

// This page intentionally does NOT use the app's Tailwind ink/brand tokens
// or Inter font — it's a deliberately distinct black/orange, Archivo +
// Space Mono treatment scoped to auth only. Do not copy these constants
// elsewhere; the rest of the app keeps its existing theme until a separate,
// explicit decision to roll this out system-wide.
const ORANGE = '#FF6A1F'
const RED = '#FF4B2B'
const BG = '#000'
const PANEL_BG = '#050505'
const FIELD_BG = '#0B0B0B'
const BORDER = 'rgba(255,255,255,.14)'
const TEXT = '#F5F5F5'
const MUTED = '#8A8A8A'
const DIM = '#6A6A6A'
const FONT_HEAD = "'Archivo', sans-serif"
const FONT_MONO = "'Space Mono', monospace"

function useAuthFonts() {
  useEffect(() => {
    if (document.getElementById('tm-auth-fonts')) return
    const link = document.createElement('link')
    link.id = 'tm-auth-fonts'
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=Archivo:wght@400;600;800;900&family=Space+Mono:wght@400;700&display=swap'
    document.head.appendChild(link)
    if (document.getElementById('tm-auth-keyframes')) return
    const style = document.createElement('style')
    style.id = 'tm-auth-keyframes'
    style.textContent = `
      @keyframes tmTicker { from { transform:translateX(0) } to { transform:translateX(-50%) } }
      @keyframes tmBlink { 0%,49% { opacity:1 } 50%,100% { opacity:0 } }
      @keyframes tmRise { from { opacity:0; transform:translateY(10px) } to { opacity:1; transform:translateY(0) } }
      @keyframes tmShake { 0%,100% { transform:translateX(0) } 20% { transform:translateX(-5px) } 40% { transform:translateX(5px) } 60% { transform:translateX(-3px) } 80% { transform:translateX(3px) } }
      @keyframes tmScanline { 0% { transform:translateY(-100%) } 100% { transform:translateY(100%) } }
      @keyframes tmSpin { to { transform:rotate(360deg) } }
      @keyframes tmGlow { 0%,100% { opacity:.18 } 50% { opacity:.34 } }
    `
    document.head.appendChild(style)
  }, [])
}

function MonoLabel({ children, style }) {
  return <label style={{ display: 'block', fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.2em', color: DIM, marginBottom: 8, ...style }}>{children}</label>
}

function ErrorLine({ children }) {
  if (!children) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.05em', color: RED }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={RED} strokeWidth="2.2"><path d="M12 3 22 20H2L12 3Z" /><path d="M12 10v4" /><path d="M12 17h.01" /></svg>
      {children}
    </div>
  )
}

function PrimaryButton({ children, onClick, disabled, loading, loadingLabel }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        width: '100%', height: 54, marginTop: 32, border: `1px solid ${ORANGE}`,
        background: disabled ? 'transparent' : ORANGE, color: disabled ? DIM : '#0A0A0A',
        fontFamily: FONT_HEAD, fontSize: 14, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase',
        cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {loading ? (
        <>
          <span style={{ width: 14, height: 14, border: '2px solid rgba(10,10,10,.35)', borderTopColor: '#0A0A0A', borderRadius: '50%', animation: 'tmSpin .7s linear infinite' }} />
          {loadingLabel || 'Loading'}
        </>
      ) : children}
    </button>
  )
}

// Connected 6-box OTP input matching this design's boxed, no-radius style —
// deliberately separate from src/components/ui/OtpInput.jsx (used by the
// Security settings page), which keeps its own rounded look untouched.
function OtpBoxes({ value, onChange, error, autoFocus }) {
  const digits = value.padEnd(6, ' ').split('').map((c) => (c === ' ' ? '' : c))
  const refs = useRef([])
  const setDigit = (i, d) => {
    const next = digits.slice()
    next[i] = d
    onChange(next.join('').trimEnd())
  }
  return (
    <div style={{ display: 'flex', border: `1px solid ${error ? RED : BORDER}`, animation: error ? 'tmShake .4s ease' : 'none' }}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          value={d}
          maxLength={1}
          inputMode="numeric"
          autoFocus={autoFocus && i === 0}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const digit = (e.target.value || '').replace(/\D/g, '').slice(-1)
            setDigit(i, digit)
            if (digit && refs.current[i + 1]) refs.current[i + 1].focus()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[i] && refs.current[i - 1]) refs.current[i - 1].focus()
          }}
          style={{
            flex: 1, minWidth: 0, height: 60, textAlign: 'center', background: FIELD_BG, border: 'none',
            borderRight: i < 5 ? `1px solid ${BORDER}` : 'none', color: ORANGE, fontFamily: FONT_MONO,
            fontSize: 22, fontWeight: 700, outline: 'none',
          }}
        />
      ))}
    </div>
  )
}

// White-wordmark variant, made for dark backgrounds — renders directly, no
// background chip needed.
function BrandMark({ height = 30 }) {
  return (
    <div style={{ display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center' }}>
      <img src={tapmindLogo} alt="TapMind" style={{ height, width: 'auto', display: 'block' }} />
    </div>
  )
}

const TEAM_ORDER = ['Root', 'BA', 'POC', 'Outreach', 'Calling', 'SD', 'AM']

export default function Login() {
  useAuthFonts()
  const { user, login, completeForcedPasswordReset, completeTotpSetup, completeTotpLogin, completeTotpRecovery } = useAuth()
  const navigate = useNavigate()
  const [narrow, setNarrow] = useState(false)

  // 'signin' | 'forgot' | 'forgot-sent' | 'force-reset' | '2fa-setup' | '2fa-verify' | '2fa-backup-codes' | 'granted' | 'locked'
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [demoUsers, setDemoUsers] = useState([])
  const [demoPassword, setDemoPassword] = useState('tapmind123')
  const [apiHint, setApiHint] = useState('')
  const [showDemo, setShowDemo] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotLoading, setForgotLoading] = useState(false)

  // Forced first-login password reset state (temp password holders only —
  // must clear this before ever reaching 2FA setup)
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)

  // 2FA state
  const [pendingToken, setPendingToken] = useState('')
  const [otp, setOtp] = useState('')
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const [manualKey, setManualKey] = useState('')
  const [backupCodes, setBackupCodes] = useState([])
  const [copiedCodes, setCopiedCodes] = useState(false)
  const [useBackupCode, setUseBackupCode] = useState(false)
  const [backupCode, setBackupCode] = useState('')
  const [enrolled, setEnrolled] = useState(false)
  const [grantedUser, setGrantedUser] = useState(null)
  // Suppresses the `if (user) redirect` guard while the granted/backup-codes
  // screens are showing — the session is already established (needed so the
  // rest of the app treats the user as logged in the moment they click
  // through), but we hold the redirect until they actually click through.
  const [holdForGranted, setHoldForGranted] = useState(false)

  // Lockout countdown
  const [lockRemaining, setLockRemaining] = useState(0)
  const lockTimer = useRef(null)

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 900)
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    authApi.demoUsers()
      .then((res) => {
        setDemoUsers(res.users || [])
        if (res.password) setDemoPassword(res.password)
        setApiHint('')
      })
      .catch((err) => {
        setDemoUsers([])
        setApiHint(err.message || 'Cannot load demo accounts — API unreachable.')
      })
  }, [])

  useEffect(() => () => { if (lockTimer.current) clearInterval(lockTimer.current) }, [])

  // "Access Granted" doesn't wait for a click — it opens the app on its own
  // after 3s. The button stays for anyone who doesn't want to wait.
  useEffect(() => {
    if (mode !== 'granted') return
    const t = setTimeout(() => openWorkspace(), 3000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  if (user && !holdForGranted) return <Navigate to={'/dashboard'} replace />

  const proceedToApp = (u) => {
    const path = firstAllowedPath((mod, act) => (u.isRoot ? true : !!u.privileges?.[mod]?.[act]))
    navigate(path)
  }

  const resetToLogin = () => {
    setMode('signin')
    setPendingToken('')
    setOtp('')
    setBackupCode('')
    setUseBackupCode(false)
    setError('')
  }

  const enterLockout = (seconds) => {
    setLoading(false)
    setMode('locked')
    setLockRemaining(seconds)
    if (lockTimer.current) clearInterval(lockTimer.current)
    lockTimer.current = setInterval(() => {
      setLockRemaining((s) => {
        if (s <= 1) {
          clearInterval(lockTimer.current)
          resetToLogin()
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  const withAttempts = (msg, attemptsLeft) => (
    attemptsLeft != null ? `${msg} · ${attemptsLeft} ATTEMPT${attemptsLeft === 1 ? '' : 'S'} LEFT` : msg
  )

  // Shared by submit() (initial password step) and submitForceReset() (right
  // after a temp password gets replaced) — both produce the exact same
  // "what's the next step" response shape from the backend.
  const afterAuthStep = async (res) => {
    if (res.user) {
      setEnrolled(false)
      setGrantedUser(res.user)
      setHoldForGranted(true)
      setLoading(false)
      setMode('granted')
      return
    }
    setPendingToken(res.pendingToken)
    if (res.requiresPasswordReset) {
      setLoading(false)
      setNewPassword('')
      setConfirmNewPassword('')
      setMode('force-reset')
      return
    }
    if (res.requires2FASetup) {
      try {
        const setup = await authApi.totpSetupStart(res.pendingToken)
        setQrCodeDataUrl(setup.qrCodeDataUrl)
        setManualKey(setup.manualKey)
        setMode('2fa-setup')
      } catch (err) {
        setError(err.message || 'Could not start 2FA setup.')
      } finally {
        setLoading(false)
      }
      return
    }
    setLoading(false)
    setMode('2fa-verify')
  }

  const submit = async () => {
    if (loading) return
    window.dispatchEvent(new CustomEvent('crm:login-attempt'))
    setLoading(true)
    setError('')
    const res = await login(email, password)
    if (!res.ok) {
      if (res.locked) return enterLockout(res.remainingSeconds)
      setLoading(false)
      setError(withAttempts(res.error, res.attemptsLeft))
      return
    }
    await afterAuthStep(res)
  }

  const submitForceReset = async () => {
    if (loading) return
    if (!newPassword || newPassword !== confirmNewPassword) {
      setError('Passwords do not match.')
      return
    }
    window.dispatchEvent(new CustomEvent('crm:login-attempt'))
    setLoading(true)
    setError('')
    const res = await completeForcedPasswordReset(pendingToken, newPassword)
    if (!res.ok) {
      setLoading(false)
      setError(res.error)
      return
    }
    await afterAuthStep(res)
  }

  const submitSetupOtp = async () => {
    if (loading || otp.length !== 6) return
    window.dispatchEvent(new CustomEvent('crm:login-attempt'))
    setLoading(true)
    setError('')
    const res = await completeTotpSetup(pendingToken, otp)
    if (!res.ok) {
      if (res.locked) return enterLockout(res.remainingSeconds)
      setLoading(false)
      setOtp('')
      setError(withAttempts(res.error, res.attemptsLeft))
      return
    }
    setLoading(false)
    setBackupCodes(res.backupCodes || [])
    setHoldForGranted(true)
    setGrantedUser(res.user)
    setMode('2fa-backup-codes')
  }

  const submitLoginOtp = async () => {
    const disabled = useBackupCode ? !backupCode : otp.length !== 6
    if (loading || disabled) return
    window.dispatchEvent(new CustomEvent('crm:login-attempt'))
    setLoading(true)
    setError('')
    const res = useBackupCode
      ? await completeTotpRecovery(pendingToken, backupCode)
      : await completeTotpLogin(pendingToken, otp)
    if (!res.ok) {
      if (res.locked) return enterLockout(res.remainingSeconds)
      setLoading(false)
      setOtp('')
      setError(withAttempts(res.error, res.attemptsLeft))
      return
    }
    setLoading(false)
    setEnrolled(false)
    setGrantedUser(res.user)
    setHoldForGranted(true)
    setMode('granted')
  }

  const copyBackupCodes = async () => {
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'))
      setCopiedCodes(true)
      setTimeout(() => setCopiedCodes(false), 1500)
    } catch { /* clipboard unavailable */ }
  }

  const finishBackupCodesStep = () => {
    setEnrolled(true)
    setMode('granted')
  }

  const openWorkspace = () => {
    setHoldForGranted(false)
    proceedToApp(grantedUser)
  }

  const submitForgot = async () => {
    if (forgotLoading) return
    setForgotLoading(true)
    try {
      await authApi.forgotPassword(forgotEmail.trim())
      setMode('forgot-sent')
    } finally {
      setForgotLoading(false)
    }
  }

  const quickFill = (u) => {
    setEmail(u.email)
    setPassword(demoPassword)
    setError('')
    setShowDemo(false)
  }

  const grouped = TEAM_ORDER.map((team) => ({ team, users: demoUsers.filter((u) => u.team === team) })).filter((g) => g.users.length)

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', height: 52, padding: '0 16px', background: FIELD_BG,
    border: `1px solid ${BORDER}`, color: TEXT, fontFamily: FONT_MONO, fontSize: 14, outline: 'none',
  }

  const stepTag = (n, label) => (
    <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.22em', color: DIM, marginBottom: 16 }}>
      {n} — {label}<span style={{ color: ORANGE, animation: 'tmBlink 1.2s step-end infinite' }}>_</span>
    </div>
  )

  // Plain text arrow (not an icon component) on purpose — Tailwind's base
  // reset forces <svg> to display:block, which pushed an inline ArrowLeft
  // icon onto its own line above the text on some screens. A text glyph has
  // no such reset and always stays on the same row as the label.
  const backToSignIn = (
    <div onClick={resetToLogin} style={{ display: 'flex', alignItems: 'center', gap: 6, color: DIM, cursor: 'pointer', fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.12em' }}>
      <span>←</span><span>BACK TO SIGN IN</span>
    </div>
  )
  const backToSignInStandalone = <div style={{ marginTop: 26 }}>{backToSignIn}</div>

  return (
    <div style={{ position: 'relative', minHeight: '100vh', display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1.25fr 1fr', background: BG, color: TEXT, fontFamily: FONT_HEAD, overflow: 'hidden' }}>

      {!narrow && (
        <div style={{ position: 'relative', padding: '40px 52px 0', overflow: 'hidden', borderRight: `1px solid ${BORDER}` }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(150deg, rgba(255,106,31,.24), rgba(0,0,0,0) 55%)', animation: 'tmGlow 9s ease-in-out infinite', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', right: -140, top: -140, width: 520, height: 520, border: `1px solid rgba(255,106,31,.28)`, borderRadius: '50%', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', right: -60, top: -60, width: 360, height: 360, border: `1px solid rgba(255,106,31,.16)`, borderRadius: '50%', pointerEvents: 'none' }} />

          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 40px)', gap: 40 }}>
            <BrandMark height={32} />

            <div style={{ marginTop: 'auto', marginBottom: 'auto', maxWidth: 660 }}>
              <div style={{ display: 'inline-block', padding: '6px 11px', border: `1px solid rgba(255,106,31,.55)`, fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.24em', color: ORANGE, marginBottom: 28 }}>PUBLISHER &amp; CLIENT CRM</div>
              <h1 style={{ margin: 0, fontSize: 'clamp(34px, 4.4vw, 68px)', lineHeight: 0.96, fontWeight: 900, letterSpacing: '-.045em', textTransform: 'uppercase' }}>
                One pipeline,<br />from first upload<br /><span style={{ color: ORANGE }}>to live accounts.</span>
              </h1>
              <p style={{ margin: '30px 0 0', maxWidth: 430, fontSize: 16, lineHeight: 1.65, color: MUTED }}>
                Every login starts with your workspace — the modules you're granted follow the deal from source to signed.
              </p>
            </div>

            <div style={{ borderTop: `1px solid ${BORDER}`, padding: '16px 0', overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <div style={{ display: 'inline-flex', gap: 44, fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.16em', color: '#6A6A6A', animation: 'tmTicker 34s linear infinite' }}>
                {Array.from({ length: 2 }).map((_, i) => (
                  <React.Fragment key={i}>
                    <span>SOURCE → QUALIFY → PROPOSAL → SIGNED</span><span>MODULE ACCESS · ROLE SCOPED</span><span>© {new Date().getFullYear()} TAPMIND. ALL RIGHTS RESERVED.</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: narrow ? '72px 24px 90px' : '48px 52px', background: PANEL_BG, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${ORANGE},rgba(255,106,31,0))` }} />
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', opacity: 0.5 }}>
          <div style={{ position: 'absolute', left: 0, right: 0, height: 180, background: 'linear-gradient(180deg, transparent, rgba(255,106,31,.06), transparent)', animation: 'tmScanline 11s linear infinite' }} />
        </div>

        {narrow && (
          <div style={{ marginBottom: 34 }}>
            <BrandMark height={26} />
          </div>
        )}

        {mode === 'signin' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both', position: 'relative' }}>
            {stepTag('01', 'ACCESS')}
            <h2 style={{ margin: '0 0 8px', fontSize: 34, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Sign in</h2>
            <p style={{ margin: '0 0 34px', fontSize: 14.5, color: MUTED }}>Use your TapMind work email.</p>

            <MonoLabel>WORK EMAIL</MonoLabel>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ ...inputStyle, marginBottom: 22 }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
              <MonoLabel style={{ marginBottom: 0 }}>PASSWORD</MonoLabel>
              <span onClick={() => { setMode('forgot'); setForgotEmail(email); setError('') }} style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.12em', color: ORANGE, cursor: 'pointer' }}>FORGOT?</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', background: FIELD_BG, border: `1px solid ${error ? RED : BORDER}`, animation: error ? 'tmShake .4s ease' : 'none' }}>
              <input
                type={showPassword ? 'text' : 'password'} value={password}
                onChange={(e) => { setPassword(e.target.value); setError('') }}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: TEXT, fontFamily: FONT_MONO, fontSize: 14, letterSpacing: '.24em' }}
              />
              <span onClick={() => setShowPassword((v) => !v)} style={{ cursor: 'pointer', color: DIM, display: 'flex' }}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </span>
            </div>
            <ErrorLine>{error}</ErrorLine>

            <PrimaryButton onClick={submit} loading={loading} loadingLabel="Verifying">
              Sign in <ArrowRight size={16} style={{ marginLeft: 2 }} />
            </PrimaryButton>

            <div onClick={() => setShowDemo((v) => !v)} style={{ marginTop: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.14em', color: DIM, cursor: 'pointer' }}>
              <Sparkles size={12} /> {showDemo ? '[ HIDE DEMO ACCOUNTS ]' : '[ … USE A DEMO ACCOUNT ]'}
            </div>

            {showDemo && (
              <div style={{ marginTop: 16, padding: 16, border: `1px solid ${BORDER}`, background: FIELD_BG }}>
                {apiHint && <p style={{ margin: '0 0 10px', fontFamily: FONT_MONO, fontSize: 11, color: RED }}>{apiHint}</p>}
                {!apiHint && !grouped.length && <p style={{ margin: 0, fontFamily: FONT_MONO, fontSize: 11, color: DIM }}>Loading demo accounts…</p>}
                {!apiHint && grouped.length > 0 && (
                  <p style={{ margin: '0 0 10px', fontFamily: FONT_MONO, fontSize: 10.5, color: DIM }}>Password for every demo user: <span style={{ color: TEXT }}>{demoPassword}</span></p>
                )}
                <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {grouped.map((g) => (
                    <div key={g.team}>
                      <p style={{ margin: '0 0 6px', fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: '.16em', color: DIM }}>{g.team}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {g.users.map((u) => (
                          <button key={u.id} type="button" onClick={() => quickFill(u)} style={{ border: `1px solid ${BORDER}`, background: 'transparent', color: TEXT, fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.06em', padding: '5px 9px', cursor: 'pointer' }}>{u.name}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {mode === 'forgot' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('00', 'RECOVER')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Reset your<br />password</h2>
            <p style={{ margin: '0 0 30px', fontSize: 14.5, color: MUTED }}>Enter your email and we'll send you a reset link.</p>
            <MonoLabel>WORK EMAIL</MonoLabel>
            <input type="email" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submitForgot()} style={inputStyle} />
            <PrimaryButton onClick={submitForgot} loading={forgotLoading} loadingLabel="Sending">Send reset link</PrimaryButton>
            {backToSignInStandalone}
          </div>
        )}

        {mode === 'forgot-sent' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('00', 'RECOVER')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Check your<br />email</h2>
            <p style={{ margin: '0 0 10px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>If that address is registered, a reset link is on its way. No email? Check spam, or ask your Administrator to send a new link.</p>
            {backToSignInStandalone}
          </div>
        )}

        {mode === 'force-reset' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('01', 'SECURE')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Set your own<br />password</h2>
            <p style={{ margin: '0 0 30px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>You're signed in with a temporary password. Choose your own before continuing to two-factor authentication setup.</p>

            <MonoLabel>NEW PASSWORD</MonoLabel>
            <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', marginBottom: 20, background: FIELD_BG, border: `1px solid ${error ? RED : BORDER}`, animation: error ? 'tmShake .4s ease' : 'none' }}>
              <input
                type={showNewPassword ? 'text' : 'password'} value={newPassword} autoFocus
                onChange={(e) => { setNewPassword(e.target.value); setError('') }}
                onKeyDown={(e) => e.key === 'Enter' && submitForceReset()}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: TEXT, fontFamily: FONT_MONO, fontSize: 14, letterSpacing: '.24em' }}
              />
              <span onClick={() => setShowNewPassword((v) => !v)} style={{ cursor: 'pointer', color: DIM, display: 'flex' }}>
                {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </span>
            </div>

            <MonoLabel>CONFIRM NEW PASSWORD</MonoLabel>
            <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', background: FIELD_BG, border: `1px solid ${error ? RED : BORDER}`, animation: error ? 'tmShake .4s ease' : 'none' }}>
              <input
                type={showNewPassword ? 'text' : 'password'} value={confirmNewPassword}
                onChange={(e) => { setConfirmNewPassword(e.target.value); setError('') }}
                onKeyDown={(e) => e.key === 'Enter' && submitForceReset()}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: TEXT, fontFamily: FONT_MONO, fontSize: 14, letterSpacing: '.24em' }}
              />
            </div>
            <p style={{ margin: '10px 0 0', fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.05em', color: DIM, lineHeight: 1.6 }}>8+ characters, with an uppercase letter, a lowercase letter, a digit, and a special character.</p>
            <ErrorLine>{error}</ErrorLine>

            <PrimaryButton onClick={submitForceReset} loading={loading} loadingLabel="Saving" disabled={!newPassword || !confirmNewPassword}>
              Set password &amp; continue
            </PrimaryButton>
            {backToSignInStandalone}
          </div>
        )}

        {mode === '2fa-setup' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('02', 'ENROL')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Set up two-factor<br />authentication</h2>
            <p style={{ margin: '0 0 30px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>Scan this QR code with Google Authenticator, then enter the 6-digit code it shows.</p>

            <div style={{ border: `1px solid ${BORDER}`, background: FIELD_BG, padding: '26px 26px 22px' }}>
              <div style={{ width: 220, height: 220, margin: '0 auto', background: FIELD_BG, border: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {qrCodeDataUrl
                  ? <img src={qrCodeDataUrl} alt="Scan with Google Authenticator" style={{ width: 220, height: 220, display: 'block', imageRendering: 'pixelated' }} />
                  : <span style={{ width: 14, height: 14, border: '2px solid rgba(255,106,31,.35)', borderTopColor: ORANGE, borderRadius: '50%', animation: 'tmSpin .7s linear infinite' }} />}
              </div>
              <div style={{ marginTop: 20, borderTop: `1px solid rgba(255,255,255,.1)`, paddingTop: 16, textAlign: 'center' }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.2em', color: DIM, marginBottom: 9 }}>CAN'T SCAN? ENTER THIS KEY</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 11.5, letterSpacing: '.09em', color: TEXT, wordBreak: 'break-all', lineHeight: 1.6 }}>{manualKey}</div>
              </div>
            </div>

            <div style={{ marginTop: 28 }}>
              <MonoLabel>ENTER THE 6-DIGIT CODE</MonoLabel>
              <OtpBoxes value={otp} onChange={setOtp} error={!!error} autoFocus />
            </div>
            <ErrorLine>{error}</ErrorLine>

            <PrimaryButton onClick={submitSetupOtp} loading={loading} loadingLabel="Enabling" disabled={otp.length !== 6}>
              Verify &amp; enable 2FA
            </PrimaryButton>
            {backToSignInStandalone}
          </div>
        )}

        {mode === '2fa-verify' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('02', 'VERIFY')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Two-factor<br />authentication</h2>
            <p style={{ margin: '0 0 32px', fontSize: 14.5, color: MUTED }}>
              {useBackupCode ? 'Enter one of your saved backup codes.' : 'Enter the 6-digit code from Google Authenticator.'}
            </p>

            <MonoLabel>{useBackupCode ? 'BACKUP CODE' : 'AUTHENTICATOR CODE'}</MonoLabel>
            {useBackupCode ? (
              <input
                value={backupCode} onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && submitLoginOtp()}
                placeholder="XXXXX-XXXXX" autoFocus
                style={{ ...inputStyle, letterSpacing: '.2em', border: `1px solid ${error ? RED : BORDER}` }}
              />
            ) : (
              <OtpBoxes value={otp} onChange={setOtp} error={!!error} autoFocus />
            )}
            <ErrorLine>{error}</ErrorLine>

            <PrimaryButton onClick={submitLoginOtp} loading={loading} loadingLabel="Verifying" disabled={useBackupCode ? !backupCode : otp.length !== 6}>
              Verify
            </PrimaryButton>

            <div style={{ marginTop: 26, display: 'flex', flexDirection: 'column', gap: 14, fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.12em' }}>
              <span onClick={() => { setUseBackupCode((v) => !v); setError(''); setOtp(''); setBackupCode('') }} style={{ color: ORANGE, cursor: 'pointer' }}>
                {useBackupCode ? 'USE AUTHENTICATOR CODE INSTEAD' : 'LOST ACCESS? USE A BACKUP CODE'}
              </span>
              {backToSignIn}
            </div>
          </div>
        )}

        {mode === '2fa-backup-codes' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            {stepTag('02', 'SAVE CODES')}
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Save your<br />backup codes</h2>
            <p style={{ margin: '0 0 24px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>Each code can be used once to sign in if you lose access to your authenticator app. Store them somewhere safe — they won't be shown again.</p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, border: `1px solid ${BORDER}`, background: FIELD_BG, padding: 20, fontFamily: FONT_MONO, fontSize: 13.5, color: TEXT }}>
              {backupCodes.map((c) => <span key={c}>{c}</span>)}
            </div>

            <button
              type="button" onClick={copyBackupCodes}
              style={{ width: '100%', height: 46, marginTop: 16, background: 'transparent', border: `1px solid ${BORDER}`, color: TEXT, fontFamily: FONT_MONO, fontSize: 11.5, letterSpacing: '.12em', cursor: 'pointer' }}
            >
              {copiedCodes ? 'COPIED' : 'COPY CODES'}
            </button>

            <PrimaryButton onClick={finishBackupCodesStep}>I've saved these codes — Continue</PrimaryButton>
          </div>
        )}

        {mode === 'granted' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.22em', color: ORANGE, marginBottom: 16 }}>
              {enrolled ? '✓ — 2FA ENABLED' : '✓ — ACCESS GRANTED'}
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>{enrolled ? 'Two-factor is on' : 'Access granted'}</h2>
            <p style={{ margin: '0 0 28px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>
              {enrolled
                ? "This device is now enrolled. You'll be asked for a code from Google Authenticator at every sign-in."
                : 'Identity verified. Your workspace is ready.'}
            </p>

            <div style={{ border: `1px solid rgba(255,106,31,.4)`, background: 'rgba(255,106,31,.07)', padding: 22, display: 'flex', alignItems: 'center', gap: 16 }}>
              <CheckCircle2 size={26} color={ORANGE} />
              <div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.2em', color: DIM, marginBottom: 6 }}>WORKSPACE</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 12.5, letterSpacing: '.06em', color: TEXT }}>{grantedUser?.email}</div>
              </div>
            </div>

            <PrimaryButton onClick={openWorkspace}>
              Open workspace <ArrowRight size={16} style={{ marginLeft: 2 }} />
            </PrimaryButton>
          </div>
        )}

        {mode === 'locked' && (
          <div style={{ maxWidth: 400, width: '100%', animation: 'tmRise .45s ease both' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: '.22em', color: RED, marginBottom: 16 }}>!! — ACCESS HELD</div>
            <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.035em', textTransform: 'uppercase' }}>Too many<br />attempts</h2>
            <p style={{ margin: '0 0 28px', fontSize: 14.5, color: MUTED, lineHeight: 1.6 }}>This account is paused after 3 failed attempts. Try again when the cooldown ends, or ask your workspace admin to reset it.</p>

            <div style={{ border: `1px solid rgba(255,75,43,.4)`, background: 'rgba(255,75,43,.07)', padding: '20px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '.2em', color: MUTED }}>COOLDOWN</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700, color: RED }}>
                {String(Math.floor(lockRemaining / 60)).padStart(2, '0')}:{String(lockRemaining % 60).padStart(2, '0')}
              </span>
            </div>

            {backToSignInStandalone}
          </div>
        )}
      </div>
    </div>
  )
}
