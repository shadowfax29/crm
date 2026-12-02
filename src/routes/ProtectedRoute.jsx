import React from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AppShell from '../components/layout/AppShell'
import Loader from '../components/ui/Loader'
import Forbidden from '../pages/Forbidden'

export default function ProtectedRoute({ children, module, action = 'view' }) {
  const { user, ready, can } = useAuth()
  if (!ready) return <Loader label="Loading TapMind CRM…" />
  if (!user) return <Navigate to="/login" replace />
  if (module === 'masterLog' && !user.isRoot) {
    return <AppShell><Forbidden /></AppShell>
  }
  if (module && !can(module, action)) {
    return <AppShell><Forbidden /></AppShell>
  }
  return <AppShell>{children || <Outlet />}</AppShell>
}
