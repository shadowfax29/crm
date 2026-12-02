import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, Search, LogOut, ChevronDown, Sun, Moon, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import Avatar from '../ui/Avatar'

export default function Topbar({ collapsed, onToggle }) {
  const { user, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  return (
    <header className={`fixed inset-x-0 top-0 z-20 flex h-16 items-center justify-between border-b border-ink-100 dark:border-white/10 bg-white/90 dark:bg-ink-950/90 px-6 backdrop-blur transition-all ${collapsed ? 'ml-[76px]' : 'ml-[248px]'}`}>
      {/* Same brand accent line the login page opens its form panel with. */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-brand-600 to-transparent" />
      <div className="flex items-center gap-3">
        <button onClick={onToggle} className="rounded-lg p-2 text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 focus-ring">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 dark:text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800 focus-ring"
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <div className="relative" ref={menuRef}>
          <button onClick={() => setMenuOpen((o) => !o)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-50 dark:hover:bg-ink-800 focus-ring">
            <Avatar name={user?.name} color={user?.avatarColor} size={32} />
            <div className="hidden text-left sm:block">
              <p className="text-sm font-semibold leading-tight text-ink-800 dark:text-ink-100">{user?.name}</p>
              <p className="text-[11px] leading-tight text-ink-400 dark:text-ink-500">{user?.isRoot ? user?.title || 'Root' : `${user?.title || ''} · ${user?.team || user?.role}`}</p>
            </div>
            <ChevronDown size={14} className="text-ink-400 dark:text-ink-500" />
          </button>
          {menuOpen && (
              <div className="absolute right-0 top-12 z-20 w-52 rounded-xl border border-ink-100 dark:border-white/10 bg-white dark:bg-ink-900 p-1.5 shadow-pop">
                <div className="px-3 py-2">
                  <p className="text-sm font-semibold text-ink-800 dark:text-ink-100">{user?.name}</p>
                  <p className="text-xs text-ink-400 dark:text-ink-500">{user?.email}</p>
                </div>
                <div className="my-1 h-px bg-ink-100 dark:bg-ink-800" />
                <button
                  onClick={() => { setMenuOpen(false); toggleTheme() }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-600 dark:text-ink-300 hover:bg-ink-50 dark:hover:bg-ink-800 sm:hidden"
                >
                  {isDark ? <Sun size={15} /> : <Moon size={15} />} {isDark ? 'Light mode' : 'Dark mode'}
                </button>
                <button
                  onClick={() => { setMenuOpen(false); navigate('/security') }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-600 dark:text-ink-300 hover:bg-ink-50 dark:hover:bg-ink-800"
                >
                  <ShieldCheck size={15} /> Security
                </button>
                <button
                  onClick={logout}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                >
                  <LogOut size={15} /> Log out
                </button>
              </div>
          )}
        </div>
      </div>
    </header>
  )
}
