import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

// Exact title + wording per invalidation reason — never collapse these into
// one generic "session expired" message, and never surface technical terms
// like "session token invalidated" — the user gets a plain-language reason.
const COPY = {
  SESSION_EXPIRED: {
    title: 'Session Expired',
    message: 'Your session has expired. Please log in again to continue.',
  },
  ANOTHER_USER_SAME_BROWSER: {
    title: 'Account Session Changed',
    message: 'Another user has signed in on this browser. Your current session has been signed out.',
  },
  ANOTHER_DEVICE_LOGIN: {
    title: 'New Login Detected',
    message: 'Your account was signed in from another device. This session has been signed out.',
  },
  LOGOUT_ANOTHER_TAB: {
    title: 'Signed Out',
    message: 'You have been signed out from another browser tab. Please log in again to continue.',
  },
}

function decodeEmail(token) {
  try {
    // JWT payload is base64url, not plain base64 — atob() needs the '-'/'_'
    // swapped back to '+'/'/' and padding restored, or it silently mangles
    // (or throws on) real-world tokens.
    const b64url = token.split('.')[1]
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(b64url.length + (4 - (b64url.length % 4)) % 4, '=')
    return JSON.parse(atob(b64)).email
  } catch {
    return null
  }
}

/** Global session-invalidation popup — shown the instant any API call
 * reports the server-side session ended, OR the instant this browser's
 * shared localStorage token is changed/cleared by another tab. Mounted once
 * at the app root so it works no matter which page the user is on. Clears
 * local auth state immediately on the trigger (not just on the button
 * click) so no protected page keeps rendering with stale data underneath. */
export default function SessionExpiredModal() {
  const { user, forceLogout } = useAuth()
  const navigate = useNavigate()
  const [reason, setReason] = useState(null)
  // While a deliberate new login attempt is in flight (password step through
  // 2FA), ignore any session-invalidation trigger that lands in that window —
  // it can only be a late response tied to whatever session existed before
  // this attempt started, never a reason to interrupt it.
  const suppressUntil = useRef(0)

  // A fresh successful login (this tab or, via the shared token, another
  // one) means `user` just became populated again — any popup left over
  // from an earlier/incidental invalidation is now stale and must not sit
  // on top of an already-working session.
  useEffect(() => {
    if (user && reason) setReason(null)
  }, [user, reason])

  useEffect(() => {
    const trigger = (r) => {
      if (Date.now() < suppressUntil.current) return
      forceLogout()
      setReason(r)
    }

    // Server-detected: token expired, or this same user's session was
    // replaced/ended (another device login, or a logout from another tab —
    // the backend already tells us which).
    const onExpired = (e) => trigger(e.detail?.reason || 'SESSION_EXPIRED')

    // Client-detected: localStorage is shared by every tab of this browser.
    // 'storage' fires in every OTHER tab (never the one that made the
    // change) whenever the token changes.
    const onStorage = (e) => {
      if (e.key !== 'crm_api_token') return
      if (!e.newValue) {
        // Cleared entirely -> an explicit logout happened in another tab.
        trigger('LOGOUT_ANOTHER_TAB')
        return
      }
      // Changed to a new, different user's token -> that tab logged in as
      // someone else; this browser now belongs to them, not us. A change to
      // the SAME user's token (e.g. they re-verified 2FA elsewhere) isn't an
      // error case here — the next API call will classify it server-side as
      // ANOTHER_DEVICE_LOGIN if it actually replaced this tab's session.
      const newEmail = decodeEmail(e.newValue)
      if (newEmail && user?.email && newEmail !== user.email) {
        trigger('ANOTHER_USER_SAME_BROWSER')
      }
    }

    // A user actively submitting the login form is a deliberate new attempt
    // that must always win over a leftover popup — including mid-2FA, where
    // `user` stays null through the whole password+OTP flow, so the
    // "dismiss once `user` populates" effect above can't cover this case.
    const onLoginAttempt = () => {
      setReason(null)
      suppressUntil.current = Date.now() + 15000
    }

    window.addEventListener('crm:session-expired', onExpired)
    window.addEventListener('storage', onStorage)
    window.addEventListener('crm:login-attempt', onLoginAttempt)
    return () => {
      window.removeEventListener('crm:session-expired', onExpired)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('crm:login-attempt', onLoginAttempt)
    }
  }, [forceLogout, user])

  if (!reason) return null
  const { title, message } = COPY[reason] || COPY.SESSION_EXPIRED

  const logInAgain = () => {
    setReason(null)
    navigate('/login', { replace: true })
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink-950/60 px-4 backdrop-blur-sm">
      <div className="w-full max-w-sm animate-[fadeIn_.15s_ease-out] border border-ink-200 dark:border-white/10 bg-white dark:bg-ink-900 p-6 text-center shadow-pop">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <AlertTriangle size={22} />
        </span>
        <h2 className="text-lg font-bold text-ink-900 dark:text-white">{title}</h2>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">{message}</p>
        <button
          type="button"
          onClick={logInAgain}
          className="mt-5 flex h-11 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-sm shadow-brand-600/20 transition-colors hover:bg-brand-700"
        >
          Log In Again
        </button>
      </div>
    </div>
  )
}
