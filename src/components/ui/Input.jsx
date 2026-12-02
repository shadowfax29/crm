import React from 'react'

export default function Input({ error, className = '', ...props }) {
  return (
    <input
      className={`input-base ${error ? 'border-rose-400 dark:border-rose-500 focus-visible:ring-rose-300' : ''} ${className}`}
      {...props}
    />
  )
}
