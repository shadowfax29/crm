import React from 'react'
import { ShieldOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button'
import { useAuth } from '../context/AuthContext'

export default function Forbidden() {
  const { homePath } = useAuth()
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <ShieldOff size={40} className="mb-4 text-ink-300 dark:text-ink-600" />
      <h2 className="text-lg font-bold text-ink-900 dark:text-white">You don’t have access to this module</h2>
      <p className="mt-1 max-w-md text-sm text-ink-500 dark:text-ink-400">
        Your role does not include this area. Ask a Root user to update your role privileges if you need it.
      </p>
      <Button className="mt-5" onClick={() => navigate(homePath || '/dashboard')}>Go to your workspace</Button>
    </div>
  )
}
