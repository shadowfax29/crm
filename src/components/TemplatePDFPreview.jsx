import React, { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import { Loader2 } from 'lucide-react'

// Use the bundled worker via Vite's URL import
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).href

const SCALE = 1.4

// field.type: 'textfield' | 'datefield' | 'checkbox'
// field.x/y/width/height: Zoho Sign PDF coordinates (points from top-left)
// value: the pre-filled string or '' if manual
function FieldOverlay({ field, value, pageHeight }) {
  const filled = value && value !== '-'
  return (
    <div
      style={{
        position: 'absolute',
        left:   field.x * SCALE,
        top:    field.y * SCALE,
        width:  field.width  * SCALE,
        height: field.height * SCALE,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{ width: '100%', height: '100%', position: 'relative' }}
        className={`rounded-sm border ${
          filled
            ? 'border-brand-400 bg-brand-50/70 dark:bg-brand-500/20 dark:border-brand-400'
            : 'border-amber-400 bg-amber-50/70 dark:bg-amber-500/20 dark:border-amber-500'
        }`}
      >
        {filled && (
          <span
            className="absolute inset-0 flex items-center px-1 text-gray-900 overflow-hidden whitespace-nowrap"
            style={{ fontSize: Math.min(field.height * SCALE * 0.65, 11) }}
          >
            {value}
          </span>
        )}
      </div>
    </div>
  )
}

export default function TemplatePDFPreview({ templateId, fields = [], extraFields = {} }) {
  const containerRef = useRef(null)
  const [pages, setPages] = useState([])   // [{canvas, width, height}]
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!templateId) return
    setLoading(true)
    setError(null)
    setPages([])

    const token = localStorage.getItem('crm_api_token') || ''
    let cancelled = false

    ;(async () => {
      try {
        const res = await fetch(`/api/zoho-sign/templates/${templateId}/pdf`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          throw new Error(j.error || `HTTP ${res.status}`)
        }
        const arrayBuffer = await res.arrayBuffer()
        if (cancelled) return

        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
        if (cancelled) return

        const rendered = []
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i)
          const viewport = page.getViewport({ scale: SCALE })
          const canvas = document.createElement('canvas')
          canvas.width  = viewport.width
          canvas.height = viewport.height
          const ctx = canvas.getContext('2d')
          await page.render({ canvasContext: ctx, viewport }).promise
          if (cancelled) return
          rendered.push({ canvas, width: viewport.width, height: viewport.height, pageNum: i })
        }
        setPages(rendered)
      } catch (e) {
        if (!cancelled) setError(e.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => { cancelled = true }
  }, [templateId])

  // Inject canvas elements into their placeholder divs
  useEffect(() => {
    if (!containerRef.current) return
    pages.forEach(({ canvas, pageNum }) => {
      const placeholder = containerRef.current.querySelector(`[data-page="${pageNum}"]`)
      if (placeholder && !placeholder.querySelector('canvas')) {
        placeholder.appendChild(canvas)
      }
    })
  }, [pages])

  if (loading) return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-ink-400">
      <Loader2 size={20} className="animate-spin" />
      <span>Loading preview…</span>
    </div>
  )

  if (error) return (
    <div className="flex items-center justify-center py-12 text-sm text-rose-500 text-center px-4">
      Preview unavailable: {error}
    </div>
  )

  return (
    <div ref={containerRef} className="space-y-4 overflow-y-auto">
      {pages.map(({ width, height, pageNum }) => {
        const pageFields = fields.filter((f) => (f.page || 1) === pageNum)
        return (
          <div key={pageNum} className="relative mx-auto shadow-md rounded overflow-hidden bg-white"
            style={{ width, height }}
            data-page={pageNum}
          >
            {/* Canvas is injected by useEffect */}
            {/* Field overlays */}
            {pageFields.map((f, i) => (
              <FieldOverlay
                key={i}
                field={f}
                value={extraFields[f.label] || ''}
                pageHeight={height}
              />
            ))}
          </div>
        )
      })}
    </div>
  )
}
