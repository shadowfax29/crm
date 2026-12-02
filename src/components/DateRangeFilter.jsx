import React, { useState } from 'react'
import Select from './ui/Select'
import Input from './ui/Input'
import { DATE_RANGE_PRESETS, resolveDateRangePreset } from '../utils/date'

/**
 * Preset-driven date range picker (Today / Yesterday / Last 7 days / … / Custom range).
 * Calls onChange({ from, to }) with YYYY-MM-DD strings, or {from:'', to:''} when cleared.
 */
export default function DateRangeFilter({ value, onChange }) {
  const [preset, setPreset] = useState(value?.preset || '')
  const [customFrom, setCustomFrom] = useState(value?.from || '')
  const [customTo, setCustomTo] = useState(value?.to || '')

  const applyPreset = (key) => {
    setPreset(key)
    if (!key) {
      onChange({ preset: '', from: '', to: '' })
      return
    }
    if (key === 'custom') {
      onChange({ preset: key, from: customFrom, to: customTo })
      return
    }
    const range = resolveDateRangePreset(key)
    onChange({ preset: key, ...range })
  }

  const applyCustom = (field, val) => {
    if (field === 'from') setCustomFrom(val)
    else setCustomTo(val)
    onChange({ preset: 'custom', from: field === 'from' ? val : customFrom, to: field === 'to' ? val : customTo })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-max min-w-[150px]">
        <Select value={preset} onChange={(e) => applyPreset(e.target.value)} placeholder="Date range">
          {DATE_RANGE_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </Select>
      </div>
      {preset === 'custom' && (
        <>
          <Input type="date" value={customFrom} onChange={(e) => applyCustom('from', e.target.value)} className="w-auto" />
          <span className="text-xs text-ink-400">to</span>
          <Input type="date" value={customTo} onChange={(e) => applyCustom('to', e.target.value)} className="w-auto" />
        </>
      )}
    </div>
  )
}
