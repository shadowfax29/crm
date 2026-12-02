import React from 'react'

export default function Textarea({ error, className = '', rows = 3, ...props }) {
  return (
    <textarea
      rows={rows}
      className={`input-base h-auto resize-none ${error ? 'border-rose-400 dark:border-rose-500 focus-visible:ring-rose-300' : ''} ${className}`}
      {...props}
    />
  )
}
