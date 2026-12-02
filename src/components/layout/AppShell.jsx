import React, { useState } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import SetPasswordModal from '../SetPasswordModal'

export default function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false)
  const { pathname } = useLocation()

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950">
      <Sidebar collapsed={collapsed} />
      <Topbar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <main className={`min-h-screen pt-16 transition-all ${collapsed ? 'ml-[76px]' : 'ml-[248px]'}`}>
        {/* Re-keyed per route so this replays the login page's own "rise"
            entrance animation on every navigation, not just once on load. */}
        <div key={pathname} className="mx-auto max-w-[1400px] animate-fade-in-up px-6 py-6">
          {children}
        </div>
      </main>
      <SetPasswordModal />
    </div>
  )
}
