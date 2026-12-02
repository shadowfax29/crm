import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { authApi, setToken } from '../api/client'
import { firstAllowedPath as pathFromCan } from '../constants/modules'

const AuthContext = createContext(null)

function canUser(user, moduleKey, action = 'view') {
  if (!user) return false
  if (user.isRoot) return true
  return !!user.privileges?.[moduleKey]?.[action]
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const token = localStorage.getItem('crm_api_token')
        if (!token) return
        const { user: me } = await authApi.me()
        if (!cancelled) setUser(me)
      } catch {
        setToken(null)
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const applySession = (res) => {
    setToken(res.token)
    setUser(res.user)
    return { ok: true, user: res.user, backupCodes: res.backupCodes }
  }

  // A failed attempt on any step (password or 2FA) can carry lockout info
  // from the shared backend counter — surface it structured, not just as a
  // flat error string, so the UI can show a dedicated "locked out" state
  // with a countdown instead of a generic error message.
  const failure = (err, fallback) => ({
    ok: false,
    error: err.message || fallback,
    locked: err.data?.locked || false,
    remainingSeconds: err.data?.remainingSeconds,
    attemptsLeft: err.data?.attemptsLeft,
  })

  // Usually just the password step — the real session isn't established yet,
  // and the caller (Login page) follows up with one of the completeTotp*
  // methods below once the pendingToken this returns clears TOTP. But if a
  // Root/Super has disabled 2FA enforcement for this account, the backend
  // skips straight to issuing a real token here instead — recognizable by
  // `res.user` being present (the pending-2FA responses never include it).
  const login = async (email, password) => {
    try {
      const res = await authApi.login(email, password)
      if (res.user) return applySession(res)
      return { ok: true, ...res }
    } catch (err) {
      return failure(err, 'Invalid email or password.')
    }
  }

  // Same response shape as login() — either the next pending step
  // ({ requires2FASetup, pendingToken } / { requires2FA, pendingToken }) or,
  // rarely, a real session directly if 2FA enforcement was turned off in
  // between (mirrored via applySession, same as login() itself).
  const completeForcedPasswordReset = async (pendingToken, password) => {
    try {
      const res = await authApi.completePasswordReset(pendingToken, password)
      if (res.user) return applySession(res)
      return { ok: true, ...res }
    } catch (err) {
      return failure(err, 'Could not update your password.')
    }
  }

  const completeTotpSetup = async (pendingToken, otp) => {
    try {
      return applySession(await authApi.totpSetupVerify(pendingToken, otp))
    } catch (err) {
      return failure(err, 'Invalid or expired authenticator code.')
    }
  }

  const completeTotpLogin = async (pendingToken, otp) => {
    try {
      return applySession(await authApi.totpVerify(pendingToken, otp))
    } catch (err) {
      return failure(err, 'Invalid or expired authenticator code.')
    }
  }

  const completeTotpRecovery = async (pendingToken, backupCode) => {
    try {
      return applySession(await authApi.totpRecover(pendingToken, backupCode))
    } catch (err) {
      return failure(err, 'Invalid or already-used backup code.')
    }
  }

  const logout = async () => {
    try {
      if (localStorage.getItem('crm_api_token')) {
        await authApi.logout()
      }
    } catch {
      // still clear local session
    }
    setToken(null)
    setUser(null)
  }

  // Used when the server has already ended the session (expired, or
  // invalidated by a login on another device) — the token is cleared by the
  // api() client the moment it sees that, so this only needs to clear local
  // state; calling the logout API here would just 401 again for nothing.
  const forceLogout = () => {
    setToken(null)
    setUser(null)
  }

  const refreshUser = async () => {
    try {
      const { user: me } = await authApi.me()
      setUser(me)
    } catch {
      logout()
    }
  }

  const can = (moduleKey, action = 'view') => canUser(user, moduleKey, action)

  const homePath = useMemo(() => {
    if (!user) return '/login'
    return pathFromCan((mod, act) => canUser(user, mod, act))
  }, [user])

  return (
    <AuthContext.Provider value={{
      user, ready, login, logout, forceLogout, can, homePath, refreshUser, canUser,
      completeForcedPasswordReset, completeTotpSetup, completeTotpLogin, completeTotpRecovery,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
