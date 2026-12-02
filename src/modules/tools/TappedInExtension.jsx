import React, { useEffect, useState } from 'react'
import { Download, Puzzle, BookOpen } from 'lucide-react'
import { toolsApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import Button from '../../components/ui/Button'
// `?url` — Vite copies this static HTML file into the build and gives back
// its served URL, rather than trying to parse/bundle it as JS.
import tappedInSetupGuideUrl from '../../assets/tappedin-setup-guide.html?url'

// Industry-standard "new feature" indicator — a solid dot with a second,
// larger copy of itself pinging outward on a loop (Tailwind's built-in
// animate-ping), same pattern used for live/recording indicators elsewhere.
function NewBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 border border-emerald-500/30 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      New
    </span>
  )
}

export default function TappedInExtension() {
  const toast = useToast()
  const [url, setUrl] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    toolsApi.getTappedInExtension()
      .then((res) => setUrl(res.url || null))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false))
  }, [])

  // Fires alongside the anchor's own native navigation (doesn't block or
  // delay the download) — just records who clicked Download, for Master Log.
  const logDownload = () => {
    toolsApi.logTappedInExtensionDownload().catch(() => { /* non-critical, never block the download over this */ })
  }

  return (
    <div>
      <div className="mb-5 flex items-center gap-2.5">
        <div>
          <h1 className="text-xl font-bold text-ink-900 dark:text-white">TappedIn - Extension</h1>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">Root only — download the TappedIn browser extension.</p>
        </div>
        <NewBadge />
      </div>
      <Card>
        <CardHeader
          title="Download"
          icon={Puzzle}
          action={(
            <a href={tappedInSetupGuideUrl} target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="sm" icon={BookOpen}>TappedIn Setup Guide — To know how to Setup click here</Button>
            </a>
          )}
        />
        <CardBody>
          {loading && <p className="text-sm text-ink-500">Loading…</p>}
          {!loading && url && (
            <div className="flex items-center justify-between rounded-lg border border-ink-100 bg-ink-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
              <p className="text-sm text-ink-700 dark:text-ink-200">TappedIn extension package is ready to download.</p>
              <a href={url} target="_blank" rel="noopener noreferrer" onClick={logDownload}>
                <Button icon={Download}>Download</Button>
              </a>
            </div>
          )}
          {!loading && !url && (
            <p className="text-sm text-ink-500 dark:text-ink-400">
              The extension isn't available for download yet — check back once it's been uploaded.
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
