import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Filter, Search } from 'lucide-react'

function optionLabel(child) {
  const raw = child.props.children
  if (typeof raw === 'string' || typeof raw === 'number') return String(raw)
  return React.Children.toArray(raw).map((part) => (typeof part === 'string' || typeof part === 'number' ? part : '')).join('')
}

function collectOptions(children) {
  const out = []
  React.Children.forEach(children, (child) => {
    if (!child) return
    if (child.type === React.Fragment) {
      out.push(...collectOptions(child.props.children))
      return
    }
    if (child.type === 'option') {
      out.push({
        value: child.props.value == null ? '' : String(child.props.value),
        label: optionLabel(child) || String(child.props.value ?? ''),
        disabled: !!child.props.disabled,
      })
    }
  })
  return out
}

export default function Select({
  error,
  className = '',
  children,
  placeholder,
  value,
  onChange,
  disabled,
  name,
  size = 'md',
  searchable,
  ...props
}) {
  const options = useMemo(() => {
    const parsed = collectOptions(children)
    const hasEmpty = parsed.some((o) => o.value === '')
    if (placeholder && !hasEmpty) {
      return [{ value: '', label: placeholder, disabled: false }, ...parsed]
    }
    return parsed
  }, [children, placeholder])

  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const isSearchable = searchable ?? options.length > 8
  const visibleOptions = useMemo(() => {
    if (!isSearchable || !query.trim()) return options
    const q = query.trim().toLowerCase()
    return options.filter((o) => o.label.toLowerCase().includes(q))
  }, [options, query, isSearchable])

  const selected = options.find((o) => o.value === String(value ?? '')) || options[0]
  const display = (value === '' || value == null) && placeholder ? placeholder : (selected?.label || placeholder || 'Select')
  const isPlaceholder = (value === '' || value == null) && !!placeholder && selected?.value === ''

  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0, openUp: false })

  const place = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const menuH = Math.min(320, (options.length || 4) * 44 + 16)
    const spaceBelow = window.innerHeight - r.bottom
    const openUp = spaceBelow < menuH && r.top > spaceBelow
    setCoords({
      top: openUp ? r.top - 6 : r.bottom + 6,
      left: r.left,
      width: Math.max(r.width, 180),
      openUp,
    })
  }

  useLayoutEffect(() => {
    if (!open) return
    place()
  }, [open, options.length])

  useEffect(() => {
    if (open) {
      setQuery('')
      if (isSearchable) setTimeout(() => searchRef.current?.focus(), 0)
    }
  }, [open, isSearchable])

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return
      place()
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', onScroll, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const pick = (opt) => {
    if (opt.disabled) return
    onChange?.({ target: { value: opt.value, name }, currentTarget: { value: opt.value, name } })
    setOpen(false)
  }

  const compact = size === 'sm'
  const triggerCls = [
    'flex w-full items-center gap-2 text-left transition-colors',
    compact ? 'h-8 rounded-lg px-2 text-[11px]' : 'h-10 rounded-xl px-3 text-sm',
    'border bg-white text-ink-800 dark:bg-ink-900 dark:text-white',
    error
      ? 'border-rose-400 dark:border-rose-500'
      : open
        ? 'border-brand-400 dark:border-brand-500'
        : 'border-ink-300 hover:border-brand-400 dark:border-white/10 dark:hover:border-brand-500/80',
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
    className,
  ].join(' ')

  return (
    <div className="relative" {...props}>
      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={triggerCls}
      >
        {!compact && (
          <Filter size={15} className="shrink-0 text-brand-400 dark:text-brand-500" strokeWidth={2.2} />
        )}
        <span className={`min-w-0 flex-1 whitespace-nowrap ${isPlaceholder ? 'font-medium text-ink-700 dark:text-white' : 'font-medium'}`}>
          {display}
        </span>
        <ChevronDown
          size={compact ? 12 : 16}
          className={`shrink-0 text-brand-400 dark:text-brand-500 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            zIndex: 80,
            transform: coords.openUp ? 'translateY(-100%)' : undefined,
          }}
          className="overflow-hidden rounded-xl border border-ink-200 bg-white py-1.5 shadow-pop dark:border-white/10 dark:bg-ink-900"
        >
          {isSearchable && (
            <div className="relative border-b border-ink-100 dark:border-white/10 px-2 pb-1.5">
              <Search size={13} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="Search…"
                className="w-full rounded-lg border-0 bg-transparent py-2 pl-6 pr-2 text-sm text-ink-800 placeholder:text-ink-400 focus:outline-none dark:text-white"
              />
            </div>
          )}
          <div className="max-h-72 overflow-y-auto">
            {visibleOptions.length === 0 && (
              <p className="px-4 py-3 text-sm text-ink-400">No matches</p>
            )}
            {visibleOptions.map((opt) => {
              const isOn = String(opt.value) === String(value ?? '')
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={isOn}
                  disabled={opt.disabled}
                  onClick={() => pick(opt)}
                  className={[
                    'flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors',
                    opt.disabled ? 'cursor-not-allowed opacity-40' : '',
                    isOn
                      ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-transparent dark:text-brand-400'
                      : 'text-ink-800 hover:bg-brand-50/70 dark:text-white dark:hover:bg-white/5',
                  ].join(' ')}
                >
                  <span className="whitespace-normal break-words">{opt.label}</span>
                  {isOn && <Check size={16} className="shrink-0 text-brand-500" strokeWidth={2.5} />}
                </button>
              )
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
