import React from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Shield, Users, UsersRound, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

const BASE_TABS = [
  { to: '/access/roles', label: 'Roles', icon: Shield, hint: 'Modules & CRUD' },
  { to: '/access/users', label: 'Users', icon: Users, hint: 'Assign roles' },
  { to: '/access/teams', label: 'Teams', icon: UsersRound, hint: 'Org teams' },
]

export default function AccessLayout() {
  const { user } = useAuth()
  const tabs = (user?.isRoot || user?.isSuper)
    ? [...BASE_TABS, { to: '/access/2fa', label: '2FA', icon: ShieldCheck, hint: 'Enforce per user' }]
    : BASE_TABS

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">Access Management</h1>
        <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
          Root-controlled roles and users. A signed-in employee only reaches modules granted to their role.
        </p>
        <div className="mt-4 inline-flex rounded-lg border border-ink-200 bg-white p-1 dark:border-white/10 dark:bg-ink-900">
          {tabs.map(({ to, label, icon: Icon, hint }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold ${
                  isActive ? 'bg-brand-600 text-white' : 'text-ink-500 hover:bg-ink-50 dark:text-ink-400 dark:hover:bg-ink-800'
                }`
              }
            >
              <Icon size={14} />
              <span>{label}</span>
              <span className="hidden text-[11px] font-medium opacity-80 sm:inline">· {hint}</span>
            </NavLink>
          ))}
        </div>
      </div>
      <Outlet />
    </div>
  )
}
