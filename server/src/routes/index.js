import { Router } from 'express'
import {
  login, logout, me, listDemoUsers, setOwnPassword, resetPasswordWithToken, forgotPassword,
  completeForcedPasswordReset,
  totpSetupStart, totpSetupVerify, totpVerify, totpRecover,
  getTotpStatus, meTotpDisable, meTotpRegenerateBackupCodes,
  listUsersTotpStatus, setUserTotpEnabled,
} from '../controllers/authController.js'
import { authRequired, pendingAuthRequired } from '../middleware/auth.js'
import { getTappedInExtension, logTappedInExtensionDownload } from '../controllers/toolsController.js'
import {
  listMasterData, bulkUpload, uploadMiddleware, downloadMasterDataTemplate, bulkUpdate,
  listCompanies, getCompany, setCompanyChannel, convertCompanyToLead, exportCompanies,
  createCompany, downloadCompanyCreateTemplate, bulkCreateCompanies, suggestCompanies,
  deleteMasterDataRow, deleteMasterDataBulk, exportMasterData,
  getMasterDataFacets, getCompanyFacets,
  deleteCompany, deleteCompanyBulk,
} from '../controllers/masterController.js'
import {
  listContacts, getContact, createContact, updateContact, deleteContact, assignContact,
  contactUploadMiddleware, downloadContactTemplate, bulkUploadContacts,
} from '../controllers/contactsController.js'
import {
  listLeads, getLead, createLead, updateLead, deleteLead, assignLead, convertLeadToAccount, convertAccountToDeal,
  listLeadNotes, createLeadNote, updateLeadNote,
} from '../controllers/pipelineController.js'
import {
  listAccounts, getAccount, createAccount, updateAccount, deleteAccount, assignAccount,
} from '../controllers/accountsController.js'
import {
  listDeals, getDeal, createDeal, updateDeal, deleteDeal, assignDeal,
} from '../controllers/dealsController.js'
import {
  listMeetings, getMeeting, createMeeting, updateMeeting, deleteMeeting, assignMeeting,
  listMeetingNotes, createMeetingNote, updateMeetingNote,
} from '../controllers/meetingsController.js'
import {
  listStrategies, getStrategy, previewStrategyCompanies, createStrategy, updateStrategy, downloadStrategyData,
  getStrategyFacets,
} from '../controllers/strategyController.js'
import { listMasterLog } from '../controllers/masterLogController.js'
import { dashboard, health } from '../controllers/dashboardController.js'
import {
  listUsers, listRoles, listSdPods, listByTitle,
  createRole, updateRole, deleteRole,
  createUser, updateUser, deleteUser, sendResetLink,
} from '../controllers/usersController.js'
import {
  listPocRoster, updatePocUserFrequency, runPocDistributionNow, listPocEmailLogs,
} from '../controllers/pocController.js'
import {
  listTeams, createTeam, updateTeam, deleteTeam,
} from '../controllers/teamsController.js'
import {
  listLiveAccounts, getLiveAccount, createLiveAccount, updateLiveAccount, deleteLiveAccount,
} from '../controllers/liveAccountsController.js'
import {
  listInsertionOrders, getInsertionOrder, createInsertionOrder, updateInsertionOrder, deleteInsertionOrder,
} from '../controllers/insertionOrdersController.js'
import {
  listTemplates, getTemplate, getTemplatePdf, createTemplate, templateUploadMiddleware,
  listSignRequests, createSignRequest, pollSignRequest, syncSignRequests, getSignFieldValues,
  downloadSignedPdf, submitDraftRequest,
} from '../controllers/zohoSignController.js'
import {
  submitWebsiteInquiry, subscribeNewsletter, unsubscribeNewsletter,
  listWebsiteInquiries, exportWebsiteInquiries, listNewsletterSubscribers, exportNewsletterSubscribers,
  submitPublisherReferral, listPublisherReferrals, exportPublisherReferrals,
  deleteWebsiteInquiries, deleteNewsletterSubscribers, deletePublisherReferrals,
  convertWebsiteLeads,
} from '../controllers/publicController.js'
import { publicApiKeyRequired } from '../middleware/publicApiAuth.js'
import { rateLimit } from '../middleware/rateLimiter.js'

const router = Router()

router.get('/health', health)
router.post('/auth/login', login)
router.post('/auth/logout', authRequired, logout)
router.get('/auth/demo-users', listDemoUsers)
router.get('/auth/me', authRequired, me)
router.put('/auth/me/password', authRequired, setOwnPassword)
router.post('/auth/forgot-password', forgotPassword)
router.post('/auth/reset-password', resetPasswordWithToken)

// Forced first-login password reset — gated by the short-lived pending token
// from /auth/login when must_reset_password is set. Must be cleared before
// the 2FA pending-token steps below are ever reachable.
router.post('/auth/password-reset/complete', pendingAuthRequired('password-reset'), completeForcedPasswordReset)

// 2FA — login-time steps, gated by the short-lived pending token from /auth/login
router.post('/auth/2fa/setup', pendingAuthRequired('totp-setup'), totpSetupStart)
router.post('/auth/2fa/setup/verify', pendingAuthRequired('totp-setup'), totpSetupVerify)
router.post('/auth/2fa/verify', pendingAuthRequired('totp-login'), totpVerify)
router.post('/auth/2fa/recover', pendingAuthRequired('totp-login'), totpRecover)

// 2FA — Security settings (already-authenticated user viewing/managing their own 2FA)
router.get('/auth/me/2fa', authRequired, getTotpStatus)
router.post('/auth/me/2fa/disable', authRequired, meTotpDisable)
router.post('/auth/me/2fa/backup-codes/regenerate', authRequired, meTotpRegenerateBackupCodes)

// 2FA — Security Module (Root/Super only, manage any user's 2FA enforcement)
router.get('/auth/admin/2fa-users', authRequired, listUsersTotpStatus)
router.post('/auth/admin/2fa-users/:userId', authRequired, setUserTotpEnabled)

// Public, unauthenticated — the dev.tapmind.com marketing site's own forms
// POST here directly (no CRM login exists on that site). Gated by a shared
// secret (publicApiKeyRequired) + a per-IP rate limit instead of JWT — see
// docs/Website-Form-CRM-Integration-Plan-v3.docx and middleware/publicApiAuth.js
// for what that protection does and does not guarantee.
const publicFormLimiter = rateLimit({ windowMs: 60_000, max: 10 })
router.post('/public/website-leads', publicApiKeyRequired, publicFormLimiter, submitWebsiteInquiry)
router.post('/public/newsletter-subscribe', publicApiKeyRequired, publicFormLimiter, subscribeNewsletter)
router.post('/public/newsletter-unsubscribe', publicApiKeyRequired, publicFormLimiter, unsubscribeNewsletter)
router.post('/public/publisher-referral', publicApiKeyRequired, publicFormLimiter, submitPublisherReferral)

// Admin-only read views of the raw public submissions above (Root only,
// same tier as Master Log) — normal JWT auth, not the public-form gate.
router.get('/website-inquiries', authRequired, listWebsiteInquiries)
router.get('/website-inquiries/export', authRequired, exportWebsiteInquiries)
router.delete('/website-inquiries', authRequired, deleteWebsiteInquiries)
router.post('/website-inquiries/convert', authRequired, convertWebsiteLeads)
router.get('/newsletter-subscribers', authRequired, listNewsletterSubscribers)
router.get('/newsletter-subscribers/export', authRequired, exportNewsletterSubscribers)
router.delete('/newsletter-subscribers', authRequired, deleteNewsletterSubscribers)
router.get('/publisher-referrals', authRequired, listPublisherReferrals)
router.get('/publisher-referrals/export', authRequired, exportPublisherReferrals)
router.delete('/publisher-referrals', authRequired, deletePublisherReferrals)
router.get('/tools/tappedin-extension', authRequired, getTappedInExtension)
router.post('/tools/tappedin-extension/log-download', authRequired, logTappedInExtensionDownload)

router.get('/dashboard', authRequired, dashboard)

router.get('/master-log', authRequired, listMasterLog)

router.get('/master-data', authRequired, listMasterData)
router.get('/master-data/facets', authRequired, getMasterDataFacets)
router.post('/master-data/export', authRequired, exportMasterData)
router.post('/master-data/bulk-upload', authRequired, uploadMiddleware, bulkUpload)
router.get('/master-data/template', authRequired, downloadMasterDataTemplate)
router.put('/master-data/:id', authRequired, (_req, res) => {
  res.status(403).json({ error: 'Master Data cannot be edited after upload.' })
})
router.patch('/master-data/:id', authRequired, (_req, res) => {
  res.status(403).json({ error: 'Master Data cannot be edited after upload.' })
})
// Unlike edit, delete is NOT a blanket 403 — BA (and Root) can remove rows,
// see deleteMasterDataRow/deleteMasterDataBulk's own privilege check.
router.delete('/master-data/:id', authRequired, deleteMasterDataRow)
router.delete('/master-data', authRequired, deleteMasterDataBulk)

router.get('/companies', authRequired, listCompanies)
router.get('/companies/facets', authRequired, getCompanyFacets)
router.get('/companies/suggest', authRequired, suggestCompanies)
router.post('/companies', authRequired, createCompany)
router.post('/companies/export', authRequired, exportCompanies)
router.get('/companies/create-template', authRequired, downloadCompanyCreateTemplate)
router.post('/companies/bulk-create', authRequired, uploadMiddleware, bulkCreateCompanies)
router.post('/companies/bulk-update', authRequired, uploadMiddleware, bulkUpdate)
router.get('/companies/:id', authRequired, getCompany)
router.post('/companies/:id/channel', authRequired, setCompanyChannel)
router.post('/companies/:id/convert-lead', authRequired, convertCompanyToLead)
router.post('/companies/:companyId/contacts', authRequired, createContact)
// BA + Root only — see deleteCompany/deleteCompanyBulk's own privilege check.
router.delete('/companies/:id', authRequired, deleteCompany)
router.delete('/companies', authRequired, deleteCompanyBulk)

router.get('/strategies', authRequired, listStrategies)
router.get('/strategies/facets', authRequired, getStrategyFacets)
router.post('/strategies/preview', authRequired, previewStrategyCompanies)
router.post('/strategies', authRequired, createStrategy)
router.put('/strategies/:id', authRequired, updateStrategy)
router.post('/strategies/:id/download', authRequired, downloadStrategyData)
router.get('/strategies/:id', authRequired, getStrategy)

router.get('/contacts', authRequired, listContacts)
router.get('/contacts/template', authRequired, downloadContactTemplate)
router.post('/contacts/bulk-upload', authRequired, contactUploadMiddleware, bulkUploadContacts)
router.post('/contacts', authRequired, createContact)
router.get('/contacts/:id', authRequired, getContact)
router.put('/contacts/:id', authRequired, updateContact)
router.delete('/contacts/:id', authRequired, deleteContact)
router.post('/contacts/:id/assign', authRequired, assignContact)

router.get('/leads', authRequired, listLeads)
router.post('/leads', authRequired, createLead)
router.get('/leads/:id', authRequired, getLead)
router.put('/leads/:id', authRequired, updateLead)
router.delete('/leads/:id', authRequired, deleteLead)
router.post('/leads/:id/assign', authRequired, assignLead)
router.post('/leads/:id/convert-account', authRequired, convertLeadToAccount)
router.get('/leads/:id/notes', authRequired, listLeadNotes)
router.post('/leads/:id/notes', authRequired, createLeadNote)
router.put('/leads/:id/notes/:noteId', authRequired, updateLeadNote)

router.get('/accounts', authRequired, listAccounts)
router.post('/accounts', authRequired, createAccount)
router.get('/accounts/:id', authRequired, getAccount)
router.put('/accounts/:id', authRequired, updateAccount)
router.delete('/accounts/:id', authRequired, deleteAccount)
router.post('/accounts/:id/assign', authRequired, assignAccount)
router.post('/accounts/:id/convert-deal', authRequired, convertAccountToDeal)

router.get('/deals', authRequired, listDeals)
router.post('/deals', authRequired, createDeal)
router.get('/deals/:id', authRequired, getDeal)
router.put('/deals/:id', authRequired, updateDeal)
router.delete('/deals/:id', authRequired, deleteDeal)
router.post('/deals/:id/assign', authRequired, assignDeal)
router.get('/zoho-sign/templates', authRequired, listTemplates)
router.get('/zoho-sign/templates/:templateId', authRequired, getTemplate)
router.get('/zoho-sign/templates/:templateId/pdf', authRequired, getTemplatePdf)
router.post('/zoho-sign/templates', authRequired, templateUploadMiddleware, createTemplate)
router.get('/deals/:id/sign-requests', authRequired, listSignRequests)
router.get('/deals/:id/sign-requests/field-values', authRequired, getSignFieldValues)
router.post('/deals/:id/zoho-sign', authRequired, createSignRequest)
router.post('/deals/:id/sign-requests/sync', authRequired, syncSignRequests)
router.post('/deals/:id/sign-requests/:signId/poll', authRequired, pollSignRequest)
router.post('/deals/:id/sign-requests/:signId/submit', authRequired, submitDraftRequest)
router.get('/deals/:id/sign-requests/:signId/pdf', authRequired, downloadSignedPdf)

router.get('/meetings', authRequired, listMeetings)
router.post('/meetings', authRequired, createMeeting)
router.get('/meetings/:id', authRequired, getMeeting)
router.put('/meetings/:id', authRequired, updateMeeting)
router.delete('/meetings/:id', authRequired, deleteMeeting)
router.post('/meetings/:id/assign', authRequired, assignMeeting)
router.get('/meetings/:id/notes', authRequired, listMeetingNotes)
router.post('/meetings/:id/notes', authRequired, createMeetingNote)
router.put('/meetings/:id/notes/:noteId', authRequired, updateMeetingNote)

router.get('/users', authRequired, listUsers)
router.get('/users/by-title', authRequired, listByTitle)
router.post('/users', authRequired, createUser)
router.put('/users/:id', authRequired, updateUser)
router.delete('/users/:id', authRequired, deleteUser)
router.post('/users/:id/reset-link', authRequired, sendResetLink)

router.get('/roles', authRequired, listRoles)
router.post('/roles', authRequired, createRole)
router.put('/roles/:id', authRequired, updateRole)
router.delete('/roles/:id', authRequired, deleteRole)

router.get('/teams', authRequired, listTeams)
router.post('/teams', authRequired, createTeam)
router.put('/teams/:id', authRequired, updateTeam)
router.delete('/teams/:id', authRequired, deleteTeam)

router.get('/live-accounts', authRequired, listLiveAccounts)
router.post('/live-accounts', authRequired, createLiveAccount)
router.get('/live-accounts/:id', authRequired, getLiveAccount)
router.put('/live-accounts/:id', authRequired, updateLiveAccount)
router.delete('/live-accounts/:id', authRequired, deleteLiveAccount)

router.get('/insertion-orders', authRequired, listInsertionOrders)
router.post('/insertion-orders', authRequired, createInsertionOrder)
router.get('/insertion-orders/:id', authRequired, getInsertionOrder)
router.put('/insertion-orders/:id', authRequired, updateInsertionOrder)
router.delete('/insertion-orders/:id', authRequired, deleteInsertionOrder)

router.get('/sd-pods', authRequired, listSdPods)

router.get('/poc/roster', authRequired, listPocRoster)
router.put('/poc/:userId/frequency', authRequired, updatePocUserFrequency)
router.post('/poc/run-distribution', authRequired, runPocDistributionNow)
router.get('/poc/logs', authRequired, listPocEmailLogs)

export default router
