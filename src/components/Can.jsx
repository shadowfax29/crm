import React from 'react'
import { useAuth } from '../context/AuthContext'

export default function Can({ module, action = 'view', children, fallback = null }) {
  const { can } = useAuth()
  if (!can(module, action)) return fallback
  return children
}
