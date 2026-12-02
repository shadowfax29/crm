import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutGrid, Users, Contact2, Building2, Handshake, CalendarClock, Radio, FileSignature, Shield, Database, Target, ScrollText, Send, Globe, Mail, Wrench, UserPlus,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import logoMark from '../../assets/logo-mark.png'
import logoDark from '../../assets/tapmind-logo-dark.svg'

const ICONS = {
  dashboard: LayoutGrid,
  masterData: Database,
  companies: Building2,
  strategies: Target,
  contacts: Contact2,
  leads: Users,
  accounts: Building2,
  deals: Handshake,
  meetings: CalendarClock,
  liveAccounts: Radio,
  insertionOrders: FileSignature,
  access: Shield,
  masterLog: ScrollText,
  websiteInquiries: Globe,
  newsletter: Mail,
  pocDelivery: Send,
  tappedInExtension: Wrench,
  publisherReferrals: UserPlus,
}

const TOP_LEVEL = [
  { key: 'dashboard', to: '/dashboard', label: 'Dashboard' },
]

const GROUPS = [
  {
    label: 'Business Intelligence',
    items: [
      { key: 'masterData', to: '/master-data', label: 'Master Data' },
      { key: 'companies', to: '/companies', label: 'Company' },
      { key: 'contacts', to: '/contacts', label: 'Contacts' },
      { key: 'pocDelivery', to: '/poc-delivery', label: 'POC Roster' },
    ],
  },
  {
    label: 'OutReach Plan',
    items: [
      { key: 'strategies', to: '/strategies', label: 'Strategy' },
    ],
  },
  {
    label: 'CRM',
    items: [
      { key: 'leads', to: '/leads', label: 'Leads' },
      { key: 'meetings', to: '/meetings', label: 'Meetings' },
      { key: 'accounts', to: '/accounts', label: 'Accounts' },
      { key: 'deals', to: '/deals', label: 'Deals' },
      { key: 'insertionOrders', to: '/insertion-orders', label: 'Insertion Orders' },
    ],
  },
  {
    label: 'Account Management',
    items: [
      { key: 'liveAccounts', to: '/live-accounts', label: 'Live Accounts' },
    ],
  },
  {
    label: 'Admin',
    items: [
      { key: 'access', to: '/access', label: 'Access Management', prefix: '/access' },
      { key: 'masterLog', to: '/master-log', label: 'Master Log' },
      { key: 'websiteInquiries', permKey: 'websiteLeads', to: '/website-inquiries', label: 'Website Leads' },
      { key: 'newsletter', permKey: 'masterLog', to: '/newsletter-subscribers', label: 'Newsletter Sign-ups' },
      { key: 'publisherReferrals', permKey: 'masterLog', to: '/publisher-referrals', label: 'Publisher Referral' },
    ],
  },
  {
    label: 'Tools',
    items: [
      { key: 'tappedInExtension', permKey: 'masterLog', to: '/tools/tappedin-extension', label: 'TappedIn - Extension' },
    ],
  },
]

function NavItem({ to, label, icon: Icon, collapsed, prefix }) {
  const location = useLocation()
  const path = location.pathname
  return (
    <NavLink
      to={to}
      className={() => {
        const isActive = prefix ? path.startsWith(prefix) : path === to || path.startsWith(`${to}/`)
        return `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-ring ${
          isActive
            ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30'
            : 'text-ink-300 hover:bg-ink-800 hover:text-white'
        }`
      }}
      title={collapsed ? label : undefined}
    >
      {() => {
        const isActive = prefix ? path.startsWith(prefix) : path === to || path.startsWith(`${to}/`)
        return (
          <>
            <Icon size={17} className={isActive ? 'text-white' : 'text-ink-500 group-hover:text-ink-300'} />
            {!collapsed && <span>{label}</span>}
          </>
        )
      }}
    </NavLink>
  )
}

export default function Sidebar({ collapsed }) {
  const { can } = useAuth()
  const topLevel = TOP_LEVEL.filter((item) => can(item.key, 'view'))
  const groups = GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => can(item.permKey || item.key, 'view')) }))
    .filter((group) => group.items.length > 0)

  return (
    <aside className={`fixed inset-y-0 left-0 z-30 flex flex-col overflow-hidden border-r border-white/10 bg-ink-950 transition-all ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}>
      {/* Same two decorative layers as the login page's brand panel — a slow
          radial glow behind the logo, and a soft light sweep down the full
          height. The sidebar always stays in this dark treatment regardless
          of the app-wide theme toggle, so these render unconditionally. */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-1/2 -top-24 h-72 w-[200%] animate-glow-pulse bg-[radial-gradient(ellipse_at_top,rgba(255,106,31,.28),transparent_65%)]" />
        <div className="absolute inset-x-0 h-40 animate-scanline bg-gradient-to-b from-transparent via-brand-500/[.06] to-transparent" />
      </div>

      <div className="relative flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
        {collapsed ? (
          <img src={logoMark} alt="TapMind" className="h-10 w-10 shrink-0 object-contain" />
        ) : (
          <>
            <img src={logoDark} alt="TapMind" className="h-9 w-auto object-contain" />
            {/* Same blinking terminal cursor the login page uses after its
                step labels — a small persistent "live" signature. */}
            <span className="font-secondary text-base font-bold text-brand-500 animate-blink" aria-hidden="true">_</span>
          </>
        )}
      </div>

      <nav className="relative flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {topLevel.map((item) => (
          <NavItem key={item.key} to={item.to} label={item.label} icon={ICONS[item.key]} collapsed={collapsed} />
        ))}

        {groups.map((group) => {
          return (
          <React.Fragment key={group.label}>
            <p className={`px-3 pt-4 pb-1 font-secondary text-[10px] font-bold uppercase tracking-widest text-brand-400 ${collapsed ? 'text-center' : ''}`}>
              {collapsed ? '·' : group.label}
            </p>
            {group.items.map((item) => (
              <NavItem
                key={item.key}
                to={item.to}
                label={item.label}
                icon={ICONS[item.key]}
                collapsed={collapsed}
                prefix={item.prefix}
              />
            ))}
          </React.Fragment>
          )
        })}
      </nav>
    </aside>
  )
}
