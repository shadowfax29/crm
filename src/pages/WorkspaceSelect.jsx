import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarChart2, Ticket, Lock, ArrowRight, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import tapmindLogo from '../assets/tapmind-logo-dark.svg'

const STORAGE_KEY = 'tm_workspace'

export default function WorkspaceSelect() {
  const navigate = useNavigate()
  const { user, can, logout } = useAuth()

  const hasCRM = !!(user?.isRoot || can('dashboard', 'view') || can('leads', 'view') || can('accounts', 'view') || can('companies', 'view') || can('masterData', 'view'))
  const hasTkt = !!(user?.isRoot || can('tkt_inbox', 'view') || can('tkt_my', 'view') || can('tkt_new', 'create'))

  const hasOnly = hasCRM ? 'crm' : hasTkt ? 'ticketing' : null
  const hasBoth = hasCRM && hasTkt

  const [hovered, setHovered] = useState(null)
  const [countdown, setCountdown] = useState(5)
  const [selected, setSelected] = useState(null)
  const timerRef = useRef(null)

  // Auto-redirect if only one workspace
  useEffect(() => {
    if (!hasOnly) return
    setSelected(hasOnly)
    timerRef.current = setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) {
          clearInterval(timerRef.current)
          goTo(hasOnly)
          return 0
        }
        return n - 1
      })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [hasOnly])

  const goTo = (ws) => {
    localStorage.setItem(STORAGE_KEY, ws)
    navigate(ws === 'ticketing' ? '/tickets' : '/dashboard', { replace: true })
  }

  const pick = (ws) => {
    if (ws === 'crm' && !hasCRM) return
    if (ws === 'ticketing' && !hasTkt) return
    setSelected(ws)
    setTimeout(() => goTo(ws), 180) // brief delay for animation
  }

  const initials = user?.name ? user.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() : '?'

  const workspaces = [
    {
      key: 'crm',
      label: 'CRM',
      sublabel: 'Business Development',
      desc: 'Leads, accounts, deals, contacts, master data and pipeline management.',
      icon: BarChart2,
      color: '#ff6a1f',
      bg: 'from-orange-500/10 to-orange-600/5',
      border: 'border-orange-500/30',
      glow: 'shadow-orange-500/20',
      locked: !hasCRM,
    },
    {
      key: 'ticketing',
      label: 'Support',
      sublabel: 'Ticketing System',
      desc: 'Manage support tickets, teams, categories, and customer requests.',
      icon: Ticket,
      color: '#3b82f6',
      bg: 'from-blue-500/10 to-blue-600/5',
      border: 'border-blue-500/30',
      glow: 'shadow-blue-500/20',
      locked: !hasTkt,
    },
  ]

  return (
    <div className="min-h-screen bg-[#060606] flex flex-col items-center justify-center relative overflow-hidden">
      {/* Animated background glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-brand-600/10 blur-3xl animate-blob-float" />
        <div className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full bg-blue-600/8 blur-3xl animate-blob-float" style={{ animationDelay: '4s' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-brand-500/3 blur-3xl" />
      </div>

      {/* Top bar */}
      <div className="absolute top-0 inset-x-0 flex items-center justify-between px-8 py-5">
        <img src={tapmindLogo} alt="TapMind" className="h-7" />
        <button
          onClick={logout}
          className="flex items-center gap-2 text-xs text-white/40 hover:text-white/70 transition-colors"
        >
          <LogOut size={13} />
          Sign out
        </button>
      </div>

      {/* User greeting */}
      <div className="relative z-10 flex flex-col items-center gap-8 w-full max-w-2xl px-6">
        <div className="text-center animate-fade-in">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-brand-600 text-white font-black text-lg mb-4 shadow-lg shadow-brand-500/30">
            {initials}
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Welcome back, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-2 text-sm text-white/40">
            {hasBoth
              ? 'Choose which workspace to open. You can switch anytime.'
              : hasOnly === 'crm'
              ? 'You have access to the CRM workspace.'
              : 'You have access to the Support workspace.'}
          </p>
        </div>

        {/* Workspace cards */}
        <div className="grid grid-cols-2 gap-4 w-full animate-fade-in-up">
          {workspaces.map((ws) => {
            const Icon = ws.icon
            const isSelected = selected === ws.key
            const isHovered = hovered === ws.key && !ws.locked

            return (
              <button
                key={ws.key}
                type="button"
                onClick={() => pick(ws.key)}
                onMouseEnter={() => !ws.locked && setHovered(ws.key)}
                onMouseLeave={() => setHovered(null)}
                disabled={ws.locked}
                className={`
                  relative group flex flex-col text-left p-6 border transition-all duration-200
                  ${ws.locked
                    ? 'opacity-40 cursor-not-allowed border-white/5 bg-white/2'
                    : isSelected
                    ? `border-2 ${ws.border} bg-gradient-to-br ${ws.bg} shadow-xl ${ws.glow}`
                    : isHovered
                    ? `border-white/20 bg-white/5 shadow-lg cursor-pointer`
                    : 'border-white/8 bg-white/[0.03] cursor-pointer hover:bg-white/5'
                  }
                `}
              >
                {/* Lock badge */}
                {ws.locked && (
                  <div className="absolute top-4 right-4 flex items-center gap-1 text-[10px] text-white/40 font-bold uppercase tracking-widest">
                    <Lock size={10} /> No access
                  </div>
                )}

                {/* Selected indicator */}
                {isSelected && !ws.locked && (
                  <div className="absolute top-4 right-4 w-2 h-2 rounded-full" style={{ backgroundColor: ws.color }} />
                )}

                {/* Icon */}
                <div
                  className="w-12 h-12 flex items-center justify-center mb-5 transition-transform duration-200 group-hover:scale-110"
                  style={{
                    background: ws.locked ? 'rgba(255,255,255,0.05)' : `${ws.color}18`,
                    border: `1px solid ${ws.locked ? 'rgba(255,255,255,0.05)' : ws.color + '30'}`,
                  }}
                >
                  <Icon size={22} style={{ color: ws.locked ? 'rgba(255,255,255,0.3)' : ws.color }} />
                </div>

                {/* Labels */}
                <div className="mb-1 text-[10px] font-bold uppercase tracking-widest" style={{ color: ws.locked ? 'rgba(255,255,255,0.3)' : ws.color }}>
                  {ws.sublabel}
                </div>
                <div className="text-lg font-extrabold text-white mb-2 tracking-tight">{ws.label}</div>
                <p className="text-xs text-white/40 leading-relaxed">{ws.desc}</p>

                {/* Arrow on hover */}
                {!ws.locked && (
                  <div className={`mt-5 flex items-center gap-1.5 text-xs font-bold transition-all duration-200 ${isHovered || isSelected ? 'opacity-100' : 'opacity-0'}`}
                    style={{ color: ws.color }}>
                    Open workspace <ArrowRight size={12} />
                  </div>
                )}

                {/* Countdown for auto-redirect */}
                {hasOnly === ws.key && countdown > 0 && (
                  <div className="mt-4 flex items-center gap-2 text-xs text-white/40">
                    <div className="relative w-4 h-4">
                      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 16 16">
                        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="2" />
                        <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2"
                          stroke={ws.color}
                          strokeDasharray={`${2 * Math.PI * 6}`}
                          strokeDashoffset={`${2 * Math.PI * 6 * (1 - countdown / 5)}`}
                          style={{ transition: 'stroke-dashoffset 1s linear' }}
                        />
                      </svg>
                    </div>
                    Redirecting in {countdown}s…
                  </div>
                )}
              </button>
            )
          })}
        </div>

        {/* Footer hint for both-access users */}
        {hasBoth && (
          <p className="text-xs text-white/25 text-center animate-fade-in" style={{ animationDelay: '0.3s' }}>
            You can switch workspaces anytime from the sidebar dropdown.
          </p>
        )}
      </div>
    </div>
  )
}
