import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { CheckCircle2, XCircle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

let seq = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  // The global SessionExpiredModal already owns telling the user their
  // session ended — an error toast saying the same thing right before that
  // modal appears is pure redundancy, so briefly mute error toasts once it fires.
  const suppressErrorsUntil = useRef(0)

  useEffect(() => {
    const onExpired = () => { suppressErrorsUntil.current = Date.now() + 2000 }
    window.addEventListener('crm:session-expired', onExpired)
    return () => window.removeEventListener('crm:session-expired', onExpired)
  }, [])

  const dismiss = useCallback((id) => {
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  // A page that fires several requests in parallel (e.g. a list + its
  // facets) can have all of them fail at once for the same underlying
  // reason — each with its own .catch(err => toast.error(err.message))
  // call site. Rather than patch every one of those individually, skip
  // pushing a new toast when an identical one (same type + message) is
  // already on screen, so a batch of simultaneous failures reads as one
  // notification instead of a stack of duplicates.
  const push = useCallback((message, type = 'success') => {
    if (type === 'error' && Date.now() < suppressErrorsUntil.current) return
    setToasts((t) => {
      if (t.some((x) => x.type === type && x.message === message)) return t
      const id = ++seq
      setTimeout(() => dismiss(id), 7000)
      return [...t, { id, message, type }]
    })
  }, [dismiss])

  const toast = {
    success: (msg) => push(msg, 'success'),
    error: (msg) => push(msg, 'error'),
    info: (msg) => push(msg, 'info'),
  }

  const icons = {
    success: <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />,
    error: <XCircle size={18} className="text-rose-600 dark:text-rose-400" />,
    info: <Info size={18} className="text-brand-600 dark:text-brand-400" />,
  }
  const rings = {
    success: 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15',
    error: 'border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15',
    info: 'border-brand-200 dark:border-brand-500/30 bg-brand-50 dark:bg-brand-500/15',
  }

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed top-5 left-1/2 -translate-x-1/2 z-[100] flex w-[500px] max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border ${rings[t.type]} px-3.5 py-3 shadow-pop animate-[fadeIn_.15s_ease-out]`}
          >
            {icons[t.type]}
            <p className="flex-1 text-sm font-medium text-ink-800 dark:text-ink-100">{t.message}</p>
            <button onClick={() => dismiss(t.id)} className="text-ink-400 dark:text-ink-500 hover:text-ink-600 dark:hover:text-ink-300">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
