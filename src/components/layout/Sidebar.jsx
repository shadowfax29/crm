import React, { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutGrid, Users, Contact2, Building2, Handshake, CalendarClock, Radio,
  FileSignature, Shield, Database, Target, ScrollText, Send, Globe, Mail,
  Wrench, UserPlus, Ticket, Inbox, BarChart2, Tag, ChevronDown, Check,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import logoMark from '../../assets/logo-mark.png'
import logoDark from '../../assets/tapmind-logo-dark.svg'

// ── CRM nav ───────────────────────────────────────────────────────────────────

const CRM_GROUPS = [
  {
    label: 'Business Intelligence',
    items: [
      { key: 'masterData',   to: '/master-data',              label: 'Master Data',    icon: Database },
      { key: 'companies',    to: '/companies',                label: 'Company',        icon: Building2 },
      { key: 'contacts',     to: '/contacts',                 label: 'Contacts',       icon: Contact2 },
      { key: 'pocDelivery',  to: '/poc-delivery',             label: 'POC Roster',     icon: Send },
    ],
  },
  {
    label: 'OutReach Plan',
    items: [
      { key: 'strategies',   to: '/strategies',               label: 'Strategy',       icon: Target },
    ],
  },
  {
    label: 'CRM',
    items: [
      { key: 'leads',           to: '/leads',            label: 'Leads',           icon: Users },
      { key: 'meetings',        to: '/meetings',         label: 'Meetings',        icon: CalendarClock },
      { key: 'accounts',        to: '/accounts',         label: 'Accounts',        icon: Building2 },
      { key: 'deals',           to: '/deals',            label: 'Deals',           icon: Handshake },
      { key: 'insertionOrders', to: '/insertion-orders', label: 'Insertion Orders',icon: FileSignature },
    ],
  },
  {
    label: 'Account Management',
    items: [
      { key: 'liveAccounts', to: '/live-accounts', label: 'Live Accounts', icon: Radio },
    ],
  },
  {
    label: 'Admin',
    items: [
      { key: 'access',             to: '/access',                    label: 'Access Management',   icon: Shield,   prefix: '/access' },
      { key: 'masterLog',          to: '/master-log',                label: 'Master Log',          icon: ScrollText },
      { key: 'websiteInquiries',   permKey: 'websiteLeads', to: '/website-inquiries',  label: 'Website Leads',       icon: Globe },
      { key: 'newsletter',         permKey: 'masterLog',    to: '/newsletter-subscribers', label: 'Newsletter Sign-ups', icon: Mail },
      { key: 'publisherReferrals', permKey: 'masterLog',    to: '/publisher-referrals',   label: 'Publisher Referral',  icon: UserPlus },
    ],
  },
  {
    label: 'Tools',
    items: [
      { key: 'tappedInExtension', permKey: 'masterLog', to: '/tools/tappedin-extension', label: 'TappedIn - Extension', icon: Wrench },
    ],
  },
]

// ── Ticketing nav ─────────────────────────────────────────────────────────────

const TKT_GROUPS = [
  {
    label: 'Tickets',
    items: [
      { key: 'tkt_inbox', to: '/tickets', label: 'All Tickets', icon: Inbox, prefix: '/tickets' },
    ],
  },
  {
    label: 'Admin',
    items: [
      { key: 'tkt_teams',      to: '/tickets/teams',      label: 'Teams',      icon: Users,    prefix: '/tickets/teams' },
      { key: 'tkt_categories', to: '/tickets/categories', label: 'Categories', icon: Tag,      prefix: '/tickets/categories' },
      { key: 'tkt_report',     to: '/tickets/report',     label: 'Report',     icon: BarChart2 },
    ],
  },
]

// ── NavItem ───────────────────────────────────────────────────────────────────

function NavItem({ to, label, icon: Icon, collapsed, prefix }) {
  const { pathname } = useLocation()
  const isActive = prefix ? pathname.startsWith(prefix) : pathname === to || pathname.startsWith(`${to}/`)
  return (
    <NavLink
      to={to}
      className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-ring ${
        isActive ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30' : 'text-ink-300 hover:bg-ink-800 hover:text-white'
      }`}
      title={collapsed ? label : undefined}
    >
      <Icon size={17} className={isActive ? 'text-white' : 'text-ink-500 group-hover:text-ink-300'} />
      {!collapsed && <span>{label}</span>}
    </NavLink>
  )
}

// ── WorkspaceDropdown ─────────────────────────────────────────────────────────

const WORKSPACES = [
  { key: 'crm',       label: 'CRM',       icon: LayoutGrid },
  { key: 'ticketing', label: 'Ticketing', icon: Ticket },
]

function WorkspaceDropdown({ workspace, onSwitch }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const current = WORKSPACES.find((w) => w.key === workspace) || WORKSPACES[0]

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={ref} className="relative px-3 pt-3 pb-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 h-9 px-3 rounded-lg bg-ink-900 border border-white/10 hover:border-brand-500/40 hover:bg-ink-800 transition-colors text-left"
      >
        <current.icon size={14} className="text-brand-400 shrink-0" />
        <span className="flex-1 text-xs font-bold uppercase tracking-wide text-ink-200">{current.label}</span>
        <ChevronDown size={12} className={`text-ink-500 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-3 right-3 top-full mt-1 z-50 rounded-lg bg-ink-900 border border-white/10 shadow-xl overflow-hidden py-1">
          {WORKSPACES.map((ws) => {
            const isActive = ws.key === workspace
            return (
              <button
                key={ws.key}
                type="button"
                onClick={() => { setOpen(false); onSwitch(ws.key) }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wide transition-colors ${
                  isActive
                    ? 'text-brand-400 bg-brand-500/10'
                    : 'text-ink-400 hover:text-ink-100 hover:bg-ink-800'
                }`}
              >
                <ws.icon size={13} className={isActive ? 'text-brand-400' : 'text-ink-500'} />
                <span className="flex-1">{ws.label}</span>
                {isActive && <Check size={11} className="text-brand-400 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Sidebar ───────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'tm_workspace'

export default function Sidebar({ collapsed }) {
  const { can, user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const hasCRM = user?.isRoot || can('dashboard', 'view') || can('leads', 'view') || can('accounts', 'view') || can('companies', 'view') || can('masterData', 'view')
  const hasTkt = user?.isRoot || can('tkt_inbox', 'view') || can('tkt_my', 'view') || can('tkt_new', 'create')

  // Auto-detect default workspace from URL or localStorage, then fall back to permissions
  const defaultWorkspace = () => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'ticketing' && hasTkt) return 'ticketing'
    if (stored === 'crm' && hasCRM) return 'crm'
    if (pathname.startsWith('/tickets')) return 'ticketing'
    if (hasCRM) return 'crm'
    if (hasTkt) return 'ticketing'
    return 'crm'
  }

  const [workspace, setWorkspace] = useState(defaultWorkspace)

  // If the URL is under /tickets, switch to ticketing workspace automatically
  useEffect(() => {
    if (pathname.startsWith('/tickets') && workspace !== 'ticketing') {
      setWorkspace('ticketing')
    }
  }, [pathname])

  const switchTo = (ws) => {
    setWorkspace(ws)
    localStorage.setItem(STORAGE_KEY, ws)
    if (ws === 'ticketing') navigate('/tickets')
    else navigate('/dashboard')
  }

  const showSwitcher = hasCRM && hasTkt

  // Build visible nav for the active workspace.
  // Ticketing items are shown to everyone with ticketing access — fine-grained
  // access is handled by ticketing roles, not CRM module permissions.
  const visibleGroups = (workspace === 'ticketing' ? TKT_GROUPS : CRM_GROUPS)
    .map((group) => ({
      ...group,
      items: workspace === 'ticketing'
        ? group.items
        : group.items.filter((item) =>
            item.showFn ? item.showFn(can) : can(item.permKey || item.key, 'view')
          ),
    }))
    .filter((group) => group.items.length > 0)

  // Dashboard (top-level, CRM only)
  const showDashboard = workspace === 'crm' && (user?.isRoot || can('dashboard', 'view'))

  return (
    <aside className={`fixed inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-white/10 bg-ink-950 transition-all ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}>
      {/* Decorative glows */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-1/2 -top-24 h-72 w-[200%] animate-glow-pulse bg-[radial-gradient(ellipse_at_top,rgba(255,106,31,.28),transparent_65%)]" />
        <div className="absolute inset-x-0 h-40 animate-scanline bg-gradient-to-b from-transparent via-brand-500/[.06] to-transparent" />
      </div>

      {/* Logo */}
      <div className="relative flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
        {collapsed ? (
          <img src={logoMark} alt="TapMind" className="h-10 w-10 shrink-0 object-contain" />
        ) : (
          <>
            <img src={logoDark} alt="TapMind" className="h-9 w-auto object-contain" />
            <span className="font-secondary text-base font-bold text-brand-500 animate-blink" aria-hidden="true">_</span>
          </>
        )}
      </div>

      {/* Workspace switcher */}
      {showSwitcher && !collapsed && (
        <WorkspaceDropdown workspace={workspace} onSwitch={switchTo} />
      )}

      {/* Collapsed: small icon button cycles between workspaces */}
      {showSwitcher && collapsed && (
        <div className="flex justify-center pt-3 pb-1">
          {workspace === 'crm'
            ? <button type="button" onClick={() => switchTo('ticketing')} title="Switch to Ticketing" className="w-10 h-9 rounded-lg flex items-center justify-center text-ink-500 hover:bg-ink-800 hover:text-brand-400 transition-colors"><Ticket size={15} /></button>
            : <button type="button" onClick={() => switchTo('crm')} title="Switch to CRM" className="w-10 h-9 rounded-lg flex items-center justify-center text-ink-500 hover:bg-ink-800 hover:text-brand-400 transition-colors"><LayoutGrid size={15} /></button>
          }
        </div>
      )}

      {/* Nav */}
      <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {showDashboard && (
          <NavItem key="dashboard" to="/dashboard" label="Dashboard" icon={LayoutGrid} collapsed={collapsed} />
        )}

        {visibleGroups.map((group) => (
          <React.Fragment key={group.label}>
            <p className={`px-3 pt-4 pb-1 font-secondary text-[10px] font-bold uppercase tracking-widest text-brand-400 ${collapsed ? 'text-center' : ''}`}>
              {collapsed ? '·' : group.label}
            </p>
            {group.items.map((item) => (
              <NavItem
                key={item.key}
                to={item.to}
                label={item.label}
                icon={item.icon}
                collapsed={collapsed}
                prefix={item.prefix}
              />
            ))}
          </React.Fragment>
        ))}
      </nav>
    </aside>
  )
}
