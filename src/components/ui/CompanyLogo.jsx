import React, { useState } from 'react'

function extractDomain(website) {
  if (!website) return null
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`)
    return url.hostname
  } catch {
    return null
  }
}

// "Airo Puzzle Games" -> "AG" (first word + last word initial); a single
// word like "Oogway" -> "OO" (first letter doubled) — same doubling
// convention as the user Avatar component uses when there's nothing to pair
// the first initial with.
function initialsFromName(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return (words[0][0] + words[0][0]).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

// Google's s2 favicon service almost never 404s — sites with no real favicon
// still get a 200 response carrying its generic placeholder globe icon, which
// is always exactly 16x16 regardless of the requested `sz`. A real favicon
// scaled to a larger `sz` comes back at (or near) that size, so a naturally
// tiny image at a larger requested size is the only reliable "not found"
// signal; onError alone never catches this case.
const MIN_REAL_FAVICON_PX = 32

const AVATAR_COLORS = ['#e85417', '#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#14b8a6', '#6366f1']

function hashString(s) {
  let h = 0
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Per-company "logo" — no logo upload feature exists, so this looks up the
 * favicon for the company's website domain. When there's no website, or the
 * favicon fails to load, falls back to an initials avatar generated from the
 * company name (e.g. "Oogway Apps" -> "OA"), colored deterministically. */
export default function CompanyLogo({ website, name, size = 20 }) {
  const domain = extractDomain(website)
  const [failed, setFailed] = useState(false)

  if (!domain || failed) {
    const initials = initialsFromName(name)
    const color = AVATAR_COLORS[hashString(String(name || '').toLowerCase()) % AVATAR_COLORS.length]
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded font-bold text-white"
        style={{ backgroundColor: color, width: size, height: size, fontSize: size * 0.4 }}
        title={name}
      >
        {initials}
      </span>
    )
  }

  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded"
      onError={() => setFailed(true)}
      onLoad={(e) => { if (e.target.naturalWidth < MIN_REAL_FAVICON_PX) setFailed(true) }}
    />
  )
}
