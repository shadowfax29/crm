import React from 'react'
import {
  Megaphone, Smartphone, Flame, Gamepad2, Layers, Users, Play, BarChart3, Puzzle, Radio, Send,
  Cpu, Package, Boxes, Wrench, Database, Blocks, Apple, Bot, Globe, Tv,
} from 'lucide-react'

function hashString(s) {
  let h = 0
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

// Best-effort, approximate brand-ish colors/icons for the mediation platforms
// that actually show up in ad-tech uploads — lucide-react has no real brand
// logos, so these are recognizable stand-in icons, not official marks.
const KNOWN_MEDIATION = {
  'gam': { icon: Megaphone, pill: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30', iconWrap: 'bg-blue-500' },
  'google ad manager': { icon: Megaphone, pill: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30', iconWrap: 'bg-blue-500' },
  'admob': { icon: Smartphone, pill: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30', iconWrap: 'bg-emerald-500' },
  'applovin': { icon: Flame, pill: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30', iconWrap: 'bg-amber-500' },
  'unity': { icon: Gamepad2, pill: 'bg-ink-100 dark:bg-ink-700/40 text-ink-700 dark:text-ink-200 border-ink-200 dark:border-white/10', iconWrap: 'bg-ink-600' },
  'unity ads': { icon: Gamepad2, pill: 'bg-ink-100 dark:bg-ink-700/40 text-ink-700 dark:text-ink-200 border-ink-200 dark:border-white/10', iconWrap: 'bg-ink-600' },
  'ironsource': { icon: Layers, pill: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30', iconWrap: 'bg-sky-500' },
  'meta audience network': { icon: Users, pill: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30', iconWrap: 'bg-indigo-500' },
  'facebook audience network': { icon: Users, pill: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30', iconWrap: 'bg-indigo-500' },
  'vungle': { icon: Play, pill: 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/30', iconWrap: 'bg-violet-500' },
  'chartboost': { icon: BarChart3, pill: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30', iconWrap: 'bg-rose-500' },
  'mintegral': { icon: Puzzle, pill: 'bg-fuchsia-50 dark:bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-500/30', iconWrap: 'bg-fuchsia-500' },
  'pangle': { icon: Radio, pill: 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30', iconWrap: 'bg-red-500' },
  'mopub': { icon: Send, pill: 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30', iconWrap: 'bg-orange-500' },
}

// Fallback palette for any mediation platform not in the known list above —
// still deterministic per-value, just not brand-matched.
const FALLBACK_PALETTE = [
  { pill: 'bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-500/30', iconWrap: 'bg-brand-500' },
  { pill: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30', iconWrap: 'bg-teal-500' },
  { pill: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30', iconWrap: 'bg-amber-500' },
  { pill: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30', iconWrap: 'bg-sky-500' },
]
const FALLBACK_ICONS = [Megaphone, Radio, Layers, Puzzle, Play, Users, BarChart3, Send]

// SDKs are numerous/technical rather than a handful of known brands, and were
// explicitly asked to stay understated — muted, low-saturation palette (no
// bright/neon colors) with a deterministic generic "tech" icon per value.
const SDK_PALETTE = [
  { pill: 'bg-slate-100 dark:bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-500/25', iconWrap: 'bg-slate-500' },
  { pill: 'bg-zinc-100 dark:bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-500/25', iconWrap: 'bg-zinc-500' },
  { pill: 'bg-stone-100 dark:bg-stone-500/10 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-500/25', iconWrap: 'bg-stone-500' },
  { pill: 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-100 dark:border-sky-500/20', iconWrap: 'bg-sky-600' },
  { pill: 'bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-100 dark:border-teal-500/20', iconWrap: 'bg-teal-600' },
  { pill: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-100 dark:border-indigo-500/20', iconWrap: 'bg-indigo-600' },
]
const SDK_ICONS = [Cpu, Package, Boxes, Wrench, Database, Blocks, Layers, Puzzle]

const OS_TYPE = {
  ios: { icon: Apple, label: 'iOS', className: 'text-ink-700 dark:text-white' },
  android: { icon: Bot, label: 'Android', className: 'text-emerald-500' },
  web: { icon: Globe, label: 'Web', className: 'text-sky-500' },
  ctv: { icon: Tv, label: 'CTV', className: 'text-violet-500' },
}

function Tag({ label, style, Icon }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${style.pill}`}>
      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white ${style.iconWrap}`}>
        <Icon size={10} />
      </span>
      {label}
    </span>
  )
}

/**
 * Colored tag for open-ended platform text (Mediation Platform, ThirdParty
 * SDK). Recomputed from the raw value every render, so it applies uniformly
 * to every row — including new bulk uploads — with no per-record setup.
 * variant: 'mediation' (brand-matched where recognized) | 'sdk' (muted, generic).
 */
export default function PlatformTag({ value, variant = 'mediation' }) {
  if (!value) return <span className="text-ink-400">—</span>
  const parts = String(value).split(/\s*[/,&]\s*/).map((p) => p.trim()).filter(Boolean)
  if (!parts.length) return <span className="text-ink-400">—</span>

  const isSdk = variant === 'sdk'
  const palette = isSdk ? SDK_PALETTE : FALLBACK_PALETTE
  const icons = isSdk ? SDK_ICONS : FALLBACK_ICONS

  return (
    <span className="flex flex-wrap items-center gap-1">
      {parts.map((p, i) => {
        const known = !isSdk ? KNOWN_MEDIATION[p.toLowerCase()] : null
        const idx = hashString(p.toLowerCase())
        const style = known || palette[idx % palette.length]
        const Icon = known ? known.icon : icons[idx % icons.length]
        return <Tag key={`${p}-${i}`} label={p} style={style} Icon={Icon} />
      })}
    </span>
  )
}

/** Fixed icon + label for the small, known OS Type set (iOS/Android/Web/CTV). */
export function OsTypeTag({ value }) {
  if (!value) return <span className="text-ink-400">—</span>
  const entry = OS_TYPE[String(value).trim().toLowerCase()]
  if (!entry) return <span>{value}</span>
  const Icon = entry.icon
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${entry.className}`}>
      <Icon size={14} /> {entry.label}
    </span>
  )
}
