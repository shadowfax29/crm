import React from 'react'
import { Link } from 'react-router-dom'
import { CompassIcon } from 'lucide-react'
import Button from '../components/ui/Button'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <CompassIcon size={40} className="mb-4 text-ink-300 dark:text-ink-600" />
      <h2 className="text-lg font-bold text-ink-900 dark:text-white">Page not found</h2>
      <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">The record or page you're looking for doesn't exist.</p>
      <Link to="/dashboard" className="mt-5"><Button>Back to Dashboard</Button></Link>
    </div>
  )
}
