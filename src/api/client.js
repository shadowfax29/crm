// Same-origin `/api` works with Vite proxy + Cursor/port-forward.
// Override with VITE_API_URL only if the API is on another host.
const API_BASE = import.meta.env.VITE_API_URL || '/api'

function getToken() {
  try {
    return localStorage.getItem('crm_api_token') || ''
  } catch {
    return ''
  }
}

export function setToken(token) {
  if (token) localStorage.setItem('crm_api_token', token)
  else localStorage.removeItem('crm_api_token')
}

// Bulk uploads of tens of thousands of rows legitimately take minutes to
// parse and insert server-side — the default request timeout is for ordinary
// JSON calls and would abort them mid-flight.
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000

export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json'
  }
  const token = options.token || getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  // "Rows per page" now goes up to 5000 on every list page (shared
  // Pagination component) — a large page, especially a deep one (jumping to
  // Last), legitimately takes longer to build than a normal request. 12s was
  // sized for ordinary small-page requests and was aborting valid large-page
  // ones (surfacing as "Failed to fetch"), not catching anything actually stuck.
  const timeoutMs = options.timeoutMs ?? 45000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { error: text || 'Invalid response' }
    }
    if (!res.ok) {
      const err = new Error(data?.error || `Request failed (${res.status})`)
      err.status = res.status
      err.data = data
      // Only the STORED session token (not a one-off pendingToken override
      // used mid-login for 2FA) getting rejected as SESSION_INVALID means an
      // actual logged-in session ended — expired, or invalidated by a login
      // elsewhere. Clear it and let the global listener show the popup;
      // callers still get a normal rejected promise for their own handling.
      // The logout call itself is exempt: if the token happened to already
      // be expired/invalidated the instant the user deliberately logged
      // out, that's not a surprise session loss worth a scary popup — the
      // user is already intentionally leaving.
      if (!options.token && !options.suppressSessionExpired && data?.code === 'SESSION_INVALID') {
        setToken(null)
        window.dispatchEvent(new CustomEvent('crm:session-expired', { detail: { reason: data?.reason } }))
      }
      throw err
    }
    return data
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('The server took too long to respond. Please try again.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export const authApi = {
  // Password step only — never returns a session token directly. Always
  // resolves to { requires2FASetup, pendingToken } or { requires2FA, pendingToken }.
  login: (email, password) => api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => api('/auth/logout', { method: 'POST', body: '{}', suppressSessionExpired: true }),
  me: () => api('/auth/me'),
  demoUsers: () => api('/auth/demo-users'),
  setPassword: (password) => api('/auth/me/password', { method: 'PUT', body: JSON.stringify({ password }) }),
  resetPassword: (token, password) => api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),
  forgotPassword: (email) => api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),

  // Forced first-login password reset — authorized with the short-lived
  // pendingToken from login() when must_reset_password is set. Resolves the
  // same way login() itself would once satisfied: { requires2FASetup, ... }
  // or { requires2FA, ... }.
  completePasswordReset: (pendingToken, password) => api('/auth/password-reset/complete', { method: 'POST', body: JSON.stringify({ password }), token: pendingToken }),

  // 2FA — login-time steps, authorized with the short-lived pendingToken from login() (not the stored session token)
  totpSetupStart: (pendingToken) => api('/auth/2fa/setup', { method: 'POST', body: '{}', token: pendingToken }),
  totpSetupVerify: (pendingToken, otp) => api('/auth/2fa/setup/verify', { method: 'POST', body: JSON.stringify({ otp }), token: pendingToken }),
  totpVerify: (pendingToken, otp) => api('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ otp }), token: pendingToken }),
  totpRecover: (pendingToken, backupCode) => api('/auth/2fa/recover', { method: 'POST', body: JSON.stringify({ backupCode }), token: pendingToken }),

  // 2FA — Security settings, for an already-signed-in user viewing/managing their own 2FA.
  // A logged-in user has always already completed setup (login() won't issue
  // a real session otherwise), so there's no QR/setup step here anymore —
  // only Root/Super can flip enforcement on/off, via the admin endpoints below.
  me2fa: () => api('/auth/me/2fa'),
  me2faDisable: (password) => api('/auth/me/2fa/disable', { method: 'POST', body: JSON.stringify({ password }) }),
  me2faRegenerateBackupCodes: (password) => api('/auth/me/2fa/backup-codes/regenerate', { method: 'POST', body: JSON.stringify({ password }) }),

  // 2FA — Security Module (Root/Super only): manage any user's enforcement, including their own
  adminList2faUsers: () => api('/auth/admin/2fa-users'),
  adminSetUserTotp: (userId, enabled) => api(`/auth/admin/2fa-users/${userId}`, { method: 'POST', body: JSON.stringify({ enabled }) }),
}

export const masterLogApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/master-log${qs ? `?${qs}` : ''}`)
  },
}

// Root-only admin views of what the dev.tapmind.com public forms have
// submitted — not the public submission endpoints themselves, which the
// marketing site calls directly (see docs/Website-Form-CRM-Integration-Plan-v3.docx).
export const websiteInquiryApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/website-inquiries${qs ? `?${qs}` : ''}`)
  },
  export: async (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    const res = await fetch(`${API_BASE}/website-inquiries/export${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not export website inquiries.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tapmind-website-inquiries-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },
  removeMany: (ids) => api('/website-inquiries', { method: 'DELETE', body: JSON.stringify({ ids }) }),
  convert: (ids) => api('/website-inquiries/convert', { method: 'POST', body: JSON.stringify({ ids }) }),
}

export const publisherReferralApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/publisher-referrals${qs ? `?${qs}` : ''}`)
  },
  export: async (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    const res = await fetch(`${API_BASE}/publisher-referrals/export${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not export publisher referrals.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tapmind-publisher-referrals-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },
  removeMany: (ids) => api('/publisher-referrals', { method: 'DELETE', body: JSON.stringify({ ids }) }),
}

export const newsletterApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/newsletter-subscribers${qs ? `?${qs}` : ''}`)
  },
  export: async (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    const res = await fetch(`${API_BASE}/newsletter-subscribers/export${qs ? `?${qs}` : ''}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not export newsletter subscribers.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tapmind-newsletter-subscribers-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },
  removeMany: (ids) => api('/newsletter-subscribers', { method: 'DELETE', body: JSON.stringify({ ids }) }),
}

export const toolsApi = {
  getTappedInExtension: () => api('/tools/tappedin-extension'),
  logTappedInExtensionDownload: () => api('/tools/tappedin-extension/log-download', { method: 'POST' }),
}

export const dashboardApi = {
  get: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/dashboard${qs ? `?${qs}` : ''}`)
  },
}

export const masterApi = {
  // Multi-select filters arrive as arrays — appended as repeated keys
  // (?tier=A&tier=B) rather than q.set(), which would stringify the array
  // into one garbled "A,B" value. Express's default query parser turns
  // repeated keys back into an array on the server, so this round-trips.
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v == null || v === '') return
      if (Array.isArray(v)) v.forEach((item) => { if (item !== '' && item != null) q.append(k, item) })
      else q.set(k, v)
    })
    const qs = q.toString()
    return api(`/master-data${qs ? `?${qs}` : ''}`)
  },
  // Filter picker options — fetched once (on mount / after upload), not on
  // every page/filter change, see getMasterDataFacets in masterController.js.
  facets: () => api('/master-data/facets'),
  upload: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api('/master-data/bulk-upload', { method: 'POST', body: fd, timeoutMs: UPLOAD_TIMEOUT_MS })
  },
  downloadTemplate: async () => {
    const res = await fetch(`${API_BASE}/master-data/template`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not download template.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'TapMind-MasterData-Template.xlsx'
    a.click()
    URL.revokeObjectURL(url)
  },
  // "Bulk Download" — BA only (server-enforced). Pass `masterDataIds` (from
  // checkbox selection) to export an explicit set, otherwise exports
  // everything matching the current filters — same split as Company's export.
  export: async ({ masterDataIds, ...filters } = {}) => {
    const res = await fetch(`${API_BASE}/master-data/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(masterDataIds?.length ? { masterDataIds } : filters),
    })
    if (!res.ok) {
      let message = `Export failed (${res.status})`
      try {
        const data = await res.json()
        if (data?.error) message = data.error
      } catch { /* non-JSON error body */ }
      throw new Error(message)
    }
    const rowCount = res.headers.get('X-Export-Row-Count')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tapmind-master-data-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
    return { message: `Exported ${rowCount || ''} Master Data row${rowCount === '1' ? '' : 's'}.` }
  },
  // Single-row and bulk delete — BA only (server-enforced). The one
  // deliberate exception to "Master Data is immutable": rows can be removed
  // entirely, just never edited in place.
  remove: (id) => api(`/master-data/${id}`, { method: 'DELETE' }),
  removeMany: (ids) => api('/master-data', { method: 'DELETE', body: JSON.stringify({ ids }) }),
}

export const companyApi = {
  // Same repeated-key array handling as masterApi.list above.
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v == null || v === '') return
      if (Array.isArray(v)) v.forEach((item) => { if (item !== '' && item != null) q.append(k, item) })
      else q.set(k, v)
    })
    const qs = q.toString()
    return api(`/companies${qs ? `?${qs}` : ''}`)
  },
  // Same reasoning as masterApi.facets above.
  facets: () => api('/companies/facets'),
  get: (id) => api(`/companies/${id}`),
  suggest: (q) => api(`/companies/suggest?q=${encodeURIComponent(q)}`),
  create: (payload) => api('/companies', { method: 'POST', body: JSON.stringify(payload) }),
  setChannel: (id, channel) => api(`/companies/${id}/channel`, { method: 'POST', body: JSON.stringify({ channel }) }),
  convertLead: (id, payload) => api(`/companies/${id}/convert-lead`, { method: 'POST', body: JSON.stringify(payload || {}) }),
  // Streams a real CSV file (not a JSON-wrapped one) straight to disk — at
  // real scale (150k-200k+ companies) building one giant in-memory string
  // and JSON payload was the actual failure mode, not just a slow request,
  // so this bypasses api()'s JSON parsing and fixed timeout entirely. Pass
  // `companyIds` (from checkbox selection) to export an explicit set instead
  // of "everything matching the current filters".
  export: async ({ companyIds, ...filters } = {}) => {
    const res = await fetch(`${API_BASE}/companies/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(companyIds?.length ? { companyIds } : filters),
    })
    if (!res.ok) {
      let message = `Export failed (${res.status})`
      try {
        const data = await res.json()
        if (data?.error) message = data.error
      } catch { /* body wasn't JSON */ }
      throw new Error(message)
    }
    const companyCount = Number(res.headers.get('X-Export-Company-Count') || 0)
    const propertyCount = Number(res.headers.get('X-Export-Property-Count') || 0)
    const blob = await res.blob()
    const fileName = `tapmind-companies-${Date.now()}.csv`
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
    return { companyCount, propertyCount, message: `Exported ${companyCount} companies (${propertyCount} properties).` }
  },
  // Single-row and bulk delete — BA/Root only (server-enforced). Cascades to
  // the company's own Master Data rows + Contacts; blocked server-side if the
  // company has a Lead/Account/Deal.
  remove: (id) => api(`/companies/${id}`, { method: 'DELETE' }),
  removeMany: (ids) => api('/companies', { method: 'DELETE', body: JSON.stringify({ ids }) }),
  bulkUpdate: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api('/companies/bulk-update', { method: 'POST', body: fd, timeoutMs: UPLOAD_TIMEOUT_MS })
  },
  bulkCreate: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api('/companies/bulk-create', { method: 'POST', body: fd, timeoutMs: UPLOAD_TIMEOUT_MS })
  },
  downloadCreateTemplate: async () => {
    const res = await fetch(`${API_BASE}/companies/create-template`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not download template.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'TapMind-Company-Create-Template.xlsx'
    a.click()
    URL.revokeObjectURL(url)
  },
}

export const pocApi = {
  roster: () => api('/poc/roster'),
  setFrequency: (userId, frequency) => api(`/poc/${userId}/frequency`, { method: 'PUT', body: JSON.stringify({ frequency }) }),
  runNow: () => api('/poc/run-distribution', { method: 'POST', body: '{}' }),
  logs: () => api('/poc/logs'),
}

export const strategyApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') q.set(k, v) })
    const qs = q.toString()
    return api(`/strategies${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/strategies/${id}`),
  // Same reasoning as masterApi.facets above — fetched once, not per filter click.
  facets: () => api('/strategies/facets'),
  download: (id, payload = {}) => api(`/strategies/${id}/download`, { method: 'POST', body: JSON.stringify(payload) }),
  preview: (filters = {}) => api('/strategies/preview', { method: 'POST', body: JSON.stringify({ filters }) }),
  create: (payload) => api('/strategies', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/strategies/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
}

export const usersApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/users${qs ? `?${qs}` : ''}`)
  },
  byTitle: (title) => api(`/users/by-title?title=${encodeURIComponent(title)}`),
  create: (payload) => api('/users', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/users/${id}`, { method: 'DELETE' }),
  sendResetLink: (id) => api(`/users/${id}/reset-link`, { method: 'POST', body: '{}' }),
}

export const roleApi = {
  list: () => api('/roles'),
  create: (payload) => api('/roles', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/roles/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/roles/${id}`, { method: 'DELETE' }),
}

export const teamApi = {
  list: () => api('/teams'),
  create: (payload) => api('/teams', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/teams/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/teams/${id}`, { method: 'DELETE' }),
}

export const contactApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/contacts${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/contacts/${id}`),
  create: (payload) => api('/contacts', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/contacts/${id}`, { method: 'DELETE' }),
  assign: (id, payload) => api(`/contacts/${id}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
  bulkUpload: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api('/contacts/bulk-upload', { method: 'POST', body: fd })
  },
  downloadTemplate: async () => {
    const res = await fetch(`${API_BASE}/contacts/template`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
    if (!res.ok) throw new Error('Could not download template.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'TapMind-Contacts-Template.xlsx'
    a.click()
    URL.revokeObjectURL(url)
  },
}

export const accountApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/accounts${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/accounts/${id}`),
  create: (payload) => api('/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/accounts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/accounts/${id}`, { method: 'DELETE' }),
  assign: (id, payload) => api(`/accounts/${id}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
  convertDeal: (id, payload) => api(`/accounts/${id}/convert-deal`, { method: 'POST', body: JSON.stringify(payload || {}) }),
}

export const dealApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/deals${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/deals/${id}`),
  create: (payload) => api('/deals', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/deals/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/deals/${id}`, { method: 'DELETE' }),
  assign: (id, payload) => api(`/deals/${id}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
}

export const signApi = {
  listTemplates: () => api('/zoho-sign/templates'),
  getTemplate: (templateId) => api(`/zoho-sign/templates/${templateId}`),
  getTemplatePdfUrl: (templateId) => `/api/zoho-sign/templates/${templateId}/pdf`,
  createTemplate: (formData) => api('/zoho-sign/templates', { method: 'POST', body: formData }),
  list: (dealId) => api(`/deals/${dealId}/sign-requests`),
  fieldValues: (dealId, templateId) => api(`/deals/${dealId}/sign-requests/field-values?templateId=${encodeURIComponent(templateId)}`),
  create: (dealId, payload = {}) => api(`/deals/${dealId}/zoho-sign`, { method: 'POST', body: JSON.stringify(payload) }),
  poll: (dealId, signId) => api(`/deals/${dealId}/sign-requests/${signId}/poll`, { method: 'POST' }),
  submit: (dealId, signId) => api(`/deals/${dealId}/sign-requests/${signId}/submit`, { method: 'POST' }),
  sync: (dealId) => api(`/deals/${dealId}/sign-requests/sync`, { method: 'POST' }),
  signedPdfUrl: (dealId, signId) => `${API_BASE}/deals/${dealId}/sign-requests/${signId}/pdf`,
}

export const liveAccountApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/live-accounts${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/live-accounts/${id}`),
  create: (payload) => api('/live-accounts', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/live-accounts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/live-accounts/${id}`, { method: 'DELETE' }),
}

export const insertionOrderApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/insertion-orders${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/insertion-orders/${id}`),
  create: (payload) => api('/insertion-orders', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/insertion-orders/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/insertion-orders/${id}`, { method: 'DELETE' }),
}

export const tktApi = {
  me: () => api('/ticketing/me'),
  catalog: () => api('/ticketing/catalog'),
  report: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') q.set(k, v) })
    return api(`/ticketing/report${q.toString() ? `?${q}` : ''}`)
  },
  mine: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') q.set(k, v) })
    return api(`/ticketing/tickets/mine${q.toString() ? `?${q}` : ''}`)
  },
  inbox: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') q.set(k, v) })
    return api(`/ticketing/tickets/inbox${q.toString() ? `?${q}` : ''}`)
  },
  get: (key) => api(`/ticketing/tickets/${key}`),
  history: (key) => api(`/ticketing/tickets/${key}/history`),
  create: (payload) => api('/ticketing/tickets', { method: 'POST', body: JSON.stringify(payload) }),
  reply: (key, body) => api(`/ticketing/tickets/${key}/reply`, { method: 'POST', body: JSON.stringify({ body }) }),
  note: (key, body) => api(`/ticketing/tickets/${key}/note`, { method: 'POST', body: JSON.stringify({ body }) }),
  transfer: (key, teamId, reason) => api(`/ticketing/tickets/${key}/transfer`, { method: 'POST', body: JSON.stringify({ teamId, reason }) }),
  status: (key, status, text) => api(`/ticketing/tickets/${key}/status`, { method: 'POST', body: JSON.stringify({ status, ...(text ? { text } : {}) }) }),
  priority: (key, priority) => api(`/ticketing/tickets/${key}/priority`, { method: 'POST', body: JSON.stringify({ priority }) }),
  assign: (key, userId) => api(`/ticketing/tickets/${key}/assign`, { method: 'POST', body: JSON.stringify({ userId }) }),
  take: (key) => api(`/ticketing/tickets/${key}/take`, { method: 'POST', body: '{}' }),
  reopen: (key, reason) => api(`/ticketing/tickets/${key}/reopen`, { method: 'POST', body: JSON.stringify({ reason }) }),
  categories: () => api('/ticketing/settings/categories'),
  saveCategory: (data, id) => id
    ? api(`/ticketing/settings/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    : api('/ticketing/settings/categories', { method: 'POST', body: JSON.stringify(data) }),
  saveSub: (catId, data, id) => id
    ? api(`/ticketing/settings/categories/${catId}/subcategories/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    : api(`/ticketing/settings/categories/${catId}/subcategories`, { method: 'POST', body: JSON.stringify(data) }),
  setFields: (subId, fields) => api(`/ticketing/settings/subcategories/${subId}/fields`, { method: 'PUT', body: JSON.stringify({ fields }) }),
  deleteSub: (catId, subId) => api(`/ticketing/settings/categories/${catId}/subcategories/${subId}`, { method: 'DELETE' }),
  setRules: (catId, rules) => api(`/ticketing/settings/categories/${catId}/rules`, { method: 'PUT', body: JSON.stringify({ rules }) }),
  teams: () => api('/ticketing/settings/teams'),
  saveTeam: (data, id) => id
    ? api(`/ticketing/settings/teams/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    : api('/ticketing/settings/teams', { method: 'POST', body: JSON.stringify(data) }),
  deleteTeam: (id) => api(`/ticketing/settings/teams/${id}`, { method: 'DELETE' }),
  teamMembers: (id) => api(`/ticketing/settings/teams/${id}/members`),
  setMembers: (id, members) => api(`/ticketing/settings/teams/${id}/members`, { method: 'PUT', body: JSON.stringify({ members }) }),
  addTeamMember: (teamId, userId, privilege = 'ASSOCIATE') => api(`/ticketing/settings/teams/${teamId}/members/${userId}`, { method: 'POST', body: JSON.stringify({ privilege }) }),
  removeTeamMember: (teamId, userId) => api(`/ticketing/settings/teams/${teamId}/members/${userId}`, { method: 'DELETE' }),
  allUserRoles: () => api('/ticketing/settings/user-roles'),
  listRoles: () => api('/ticketing/settings/roles'),
  saveRole: (data, id) => id
    ? api(`/ticketing/settings/roles/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    : api('/ticketing/settings/roles', { method: 'POST', body: JSON.stringify(data) }),
  deleteRole: (id) => api(`/ticketing/settings/roles/${id}`, { method: 'DELETE' }),
  roleUsers: (id) => api(`/ticketing/settings/roles/${id}/users`),
  setUserRole: (roleId, userId) => api(`/ticketing/settings/roles/${roleId}/users/${userId}`, { method: 'POST' }),
  removeUserRole: (roleId, userId) => api(`/ticketing/settings/roles/${roleId}/users/${userId}`, { method: 'DELETE' }),
  uploadAttachments: (key, files) => {
    const fd = new FormData()
    files.forEach((f) => fd.append('files', f))
    return api(`/ticketing/tickets/${key}/attachments`, { method: 'POST', body: fd })
  },
  users: (q = '') => api(`/ticketing/settings/users?q=${encodeURIComponent(q)}`),
}

export const meetingApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/meetings${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/meetings/${id}`),
  create: (payload) => api('/meetings', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/meetings/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/meetings/${id}`, { method: 'DELETE' }),
  assign: (id, payload) => api(`/meetings/${id}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
  listNotes: (id) => api(`/meetings/${id}/notes`),
  addNote: (id, body) => api(`/meetings/${id}/notes`, { method: 'POST', body: JSON.stringify({ body }) }),
  updateNote: (id, noteId, body) => api(`/meetings/${id}/notes/${noteId}`, { method: 'PUT', body: JSON.stringify({ body }) }),
}

export const leadApi = {
  list: (params = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v != null && v !== '') q.set(k, v)
    })
    const qs = q.toString()
    return api(`/leads${qs ? `?${qs}` : ''}`)
  },
  get: (id) => api(`/leads/${id}`),
  create: (payload) => api('/leads', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => api(`/leads/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  remove: (id) => api(`/leads/${id}`, { method: 'DELETE' }),
  assign: (id, payload) => api(`/leads/${id}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
  convertAccount: (id) => api(`/leads/${id}/convert-account`, { method: 'POST', body: '{}' }),
  listNotes: (id) => api(`/leads/${id}/notes`),
  addNote: (id, body) => api(`/leads/${id}/notes`, { method: 'POST', body: JSON.stringify({ body }) }),
  updateNote: (id, noteId, body) => api(`/leads/${id}/notes/${noteId}`, { method: 'PUT', body: JSON.stringify({ body }) }),
}
