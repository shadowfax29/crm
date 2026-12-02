import React, { Suspense, lazy, useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { STORAGE_KEYS, seedIfEmpty, replaceAll } from './utils/storage'
import { seedActivities, seedEmailThreads, DATA_SEED_VERSION } from './data/seed'
import ProtectedRoute from './routes/ProtectedRoute'
import Loader from './components/ui/Loader'
import SessionExpiredModal from './components/SessionExpiredModal'

import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'

// Each page is its own JS chunk, downloaded only when that page is opened —
// the first load no longer ships every module's code.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Security = lazy(() => import('./pages/Security'))
const NotFound = lazy(() => import('./pages/NotFound'))
const MasterDataList = lazy(() => import('./modules/masterData/MasterDataList'))
const CompanyList = lazy(() => import('./modules/companies/CompanyList'))
const CompanyDetail = lazy(() => import('./modules/companies/CompanyDetail'))
const StrategyList = lazy(() => import('./modules/strategies/StrategyList'))
const StrategyDetail = lazy(() => import('./modules/strategies/StrategyDetail'))
const LeadList = lazy(() => import('./modules/leads/LeadList'))
const LeadDetail = lazy(() => import('./modules/leads/LeadDetail'))
const ContactList = lazy(() => import('./modules/contacts/ContactList'))
const ContactDetail = lazy(() => import('./modules/contacts/ContactDetail'))
const AccountList = lazy(() => import('./modules/accounts/AccountList'))
const AccountDetail = lazy(() => import('./modules/accounts/AccountDetail'))
const DealList = lazy(() => import('./modules/deals/DealList'))
const DealDetail = lazy(() => import('./modules/deals/DealDetail'))
const MeetingList = lazy(() => import('./modules/meetings/MeetingList'))
const MeetingDetail = lazy(() => import('./modules/meetings/MeetingDetail'))
const LiveAccountList = lazy(() => import('./modules/liveAccounts/LiveAccountList'))
const LiveAccountDetail = lazy(() => import('./modules/liveAccounts/LiveAccountDetail'))
const InsertionOrderList = lazy(() => import('./modules/insertionOrders/InsertionOrderList'))
const InsertionOrderDetail = lazy(() => import('./modules/insertionOrders/InsertionOrderDetail'))
const AccessLayout = lazy(() => import('./modules/access/AccessLayout'))
const RoleList = lazy(() => import('./modules/access/RoleList'))
const UserList = lazy(() => import('./modules/access/UserList'))
const TeamList = lazy(() => import('./modules/access/TeamList'))
const SecurityAdminList = lazy(() => import('./modules/access/SecurityAdminList'))
const MasterLogList = lazy(() => import('./modules/masterLog/MasterLogList'))
const WebsiteInquiryList = lazy(() => import('./modules/websiteInquiries/WebsiteInquiryList'))
const PublisherReferralList = lazy(() => import('./modules/publisherReferrals/PublisherReferralList'))
const NewsletterSubscriberList = lazy(() => import('./modules/newsletter/NewsletterSubscriberList'))
const PocDeliveryList = lazy(() => import('./modules/pocDelivery/PocDeliveryList'))
const TappedInExtension = lazy(() => import('./modules/tools/TappedInExtension'))


// Every CRM entity (leads, contacts, accounts, deals, live accounts,
// insertion orders, roles, users) now lives in the backend DB — see
// src/api/client.js. The only thing still seeded into localStorage is the
// EmailThread "log an email" feature, which communicationService/
// activityService (src/services/index.js) haven't been migrated yet.
function bootstrap() {
  const dataVersion = localStorage.getItem(STORAGE_KEYS.dataVersion)
  if (dataVersion !== DATA_SEED_VERSION) {
    replaceAll(STORAGE_KEYS.activities, seedActivities)
    replaceAll(STORAGE_KEYS.emailThreads, seedEmailThreads)
    localStorage.setItem(STORAGE_KEYS.dataVersion, DATA_SEED_VERSION)
  } else {
    seedIfEmpty(STORAGE_KEYS.activities, seedActivities)
    seedIfEmpty(STORAGE_KEYS.emailThreads, seedEmailThreads)
  }
}

export default function App() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    bootstrap()
    setReady(true)
  }, [])

  if (!ready) return <Loader label="Starting TapMind CRM…" />

  return (
    <>
    <SessionExpiredModal />
    <Suspense fallback={<Loader label="Loading…" />}>
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route path="/dashboard" element={<ProtectedRoute module="dashboard"><Dashboard /></ProtectedRoute>} />
      <Route path="/security" element={<ProtectedRoute><Security /></ProtectedRoute>} />

      <Route path="/master-data" element={<ProtectedRoute module="masterData"><MasterDataList /></ProtectedRoute>} />
      <Route path="/companies" element={<ProtectedRoute module="companies"><CompanyList /></ProtectedRoute>} />
      <Route path="/companies/:id" element={<ProtectedRoute module="companies"><CompanyDetail /></ProtectedRoute>} />
      <Route path="/strategies" element={<ProtectedRoute module="strategies"><StrategyList /></ProtectedRoute>} />
      <Route path="/strategies/:id" element={<ProtectedRoute module="strategies"><StrategyDetail /></ProtectedRoute>} />

      <Route path="/leads" element={<ProtectedRoute module="leads"><LeadList /></ProtectedRoute>} />
      <Route path="/leads/:id" element={<ProtectedRoute module="leads"><LeadDetail /></ProtectedRoute>} />

      <Route path="/contacts" element={<ProtectedRoute module="contacts"><ContactList /></ProtectedRoute>} />
      <Route path="/contacts/:id" element={<ProtectedRoute module="contacts"><ContactDetail /></ProtectedRoute>} />

      <Route path="/accounts" element={<ProtectedRoute module="accounts"><AccountList /></ProtectedRoute>} />
      <Route path="/accounts/:id" element={<ProtectedRoute module="accounts"><AccountDetail /></ProtectedRoute>} />

      <Route path="/deals" element={<ProtectedRoute module="deals"><DealList /></ProtectedRoute>} />
      <Route path="/deals/:id" element={<ProtectedRoute module="deals"><DealDetail /></ProtectedRoute>} />

      <Route path="/meetings" element={<ProtectedRoute module="meetings"><MeetingList /></ProtectedRoute>} />
      <Route path="/meetings/:id" element={<ProtectedRoute module="meetings"><MeetingDetail /></ProtectedRoute>} />

      <Route path="/live-accounts" element={<ProtectedRoute module="liveAccounts"><LiveAccountList /></ProtectedRoute>} />
      <Route path="/live-accounts/:id" element={<ProtectedRoute module="liveAccounts"><LiveAccountDetail /></ProtectedRoute>} />

      <Route path="/insertion-orders" element={<ProtectedRoute module="insertionOrders"><InsertionOrderList /></ProtectedRoute>} />
      <Route path="/insertion-orders/:id" element={<ProtectedRoute module="insertionOrders"><InsertionOrderDetail /></ProtectedRoute>} />

      <Route path="/access" element={<ProtectedRoute module="access" />}>
        <Route element={<AccessLayout />}>
          <Route index element={<Navigate to="roles" replace />} />
          <Route path="roles" element={<RoleList />} />
          <Route path="users" element={<UserList />} />
          <Route path="teams" element={<TeamList />} />
          <Route path="2fa" element={<SecurityAdminList />} />
        </Route>
      </Route>

      <Route path="/master-log" element={<ProtectedRoute module="masterLog"><MasterLogList /></ProtectedRoute>} />

      {/* Root-only, same gate as Master Log — reuses its module key rather than
          adding new Access Management privilege rows for two small admin-only
          read views. See docs/Website-Form-CRM-Integration-Plan-v3.docx Section 8. */}
      <Route path="/website-inquiries" element={<ProtectedRoute module="websiteLeads"><WebsiteInquiryList /></ProtectedRoute>} />
      <Route path="/publisher-referrals" element={<ProtectedRoute module="masterLog"><PublisherReferralList /></ProtectedRoute>} />
      <Route path="/newsletter-subscribers" element={<ProtectedRoute module="masterLog"><NewsletterSubscriberList /></ProtectedRoute>} />
      <Route path="/tools/tappedin-extension" element={<ProtectedRoute module="masterLog"><TappedInExtension /></ProtectedRoute>} />

      <Route path="/poc-delivery" element={<ProtectedRoute module="pocDelivery"><PocDeliveryList /></ProtectedRoute>} />

      <Route path="*" element={<ProtectedRoute><NotFound /></ProtectedRoute>} />
    </Routes>
    </Suspense>
    </>
  )
}
