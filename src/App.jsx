import React, { useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { STORAGE_KEYS, seedIfEmpty, replaceAll } from './utils/storage'
import { seedActivities, seedEmailThreads, DATA_SEED_VERSION } from './data/seed'
import ProtectedRoute from './routes/ProtectedRoute'
import { useAuth } from './context/AuthContext'
import Loader from './components/ui/Loader'
import SessionExpiredModal from './components/SessionExpiredModal'

import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import WorkspaceSelect from './pages/WorkspaceSelect'
import Dashboard from './pages/Dashboard'
import Security from './pages/Security'
import NotFound from './pages/NotFound'

import MasterDataList from './modules/masterData/MasterDataList'
import CompanyList from './modules/companies/CompanyList'
import CompanyDetail from './modules/companies/CompanyDetail'
import StrategyList from './modules/strategies/StrategyList'
import StrategyDetail from './modules/strategies/StrategyDetail'
import LeadList from './modules/leads/LeadList'
import LeadDetail from './modules/leads/LeadDetail'
import ContactList from './modules/contacts/ContactList'
import ContactDetail from './modules/contacts/ContactDetail'
import AccountList from './modules/accounts/AccountList'
import AccountDetail from './modules/accounts/AccountDetail'
import DealList from './modules/deals/DealList'
import DealDetail from './modules/deals/DealDetail'
import MeetingList from './modules/meetings/MeetingList'
import MeetingDetail from './modules/meetings/MeetingDetail'
import LiveAccountList from './modules/liveAccounts/LiveAccountList'
import LiveAccountDetail from './modules/liveAccounts/LiveAccountDetail'
import InsertionOrderList from './modules/insertionOrders/InsertionOrderList'
import InsertionOrderDetail from './modules/insertionOrders/InsertionOrderDetail'
import AccessLayout from './modules/access/AccessLayout'
import RoleList from './modules/access/RoleList'
import UserList from './modules/access/UserList'
import TeamList from './modules/access/TeamList'
import SecurityAdminList from './modules/access/SecurityAdminList'
import MasterLogList from './modules/masterLog/MasterLogList'
import WebsiteInquiryList from './modules/websiteInquiries/WebsiteInquiryList'
import PublisherReferralList from './modules/publisherReferrals/PublisherReferralList'
import NewsletterSubscriberList from './modules/newsletter/NewsletterSubscriberList'
import PocDeliveryList from './modules/pocDelivery/PocDeliveryList'
import TappedInExtension from './modules/tools/TappedInExtension'
import TicketList from './modules/ticketing/TicketList'
import TicketDetail from './modules/ticketing/TicketDetail'
import SettingsTeams from './modules/ticketing/SettingsTeams'
import SettingsCategories from './modules/ticketing/SettingsCategories'
import SettingsRoles from './modules/ticketing/SettingsRoles'
import TicketReport from './modules/ticketing/TicketReport'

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

function WorkspaceSelectGuard() {
  const { user, ready } = useAuth()
  if (!ready) return <Loader label="Loading…" />
  if (!user) return <Navigate to="/login" replace />
  return <WorkspaceSelect />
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
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/workspace" element={<WorkspaceSelectGuard />} />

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

      {/* Ticketing — no module gate on the list/detail routes; the page itself
          handles the agent vs. requester view based on tkt_* privileges. */}
      <Route path="/tickets" element={<ProtectedRoute><TicketList /></ProtectedRoute>} />
      <Route path="/tickets/teams" element={<ProtectedRoute module="tkt_teams"><SettingsTeams /></ProtectedRoute>} />
      <Route path="/tickets/categories" element={<ProtectedRoute module="tkt_categories"><SettingsCategories /></ProtectedRoute>} />
      <Route path="/tickets/roles" element={<ProtectedRoute module="tkt_roles"><SettingsRoles /></ProtectedRoute>} />
      <Route path="/tickets/report" element={<ProtectedRoute module="tkt_report"><TicketReport /></ProtectedRoute>} />
      <Route path="/tickets/:key" element={<ProtectedRoute><TicketDetail /></ProtectedRoute>} />

      <Route path="*" element={<ProtectedRoute><NotFound /></ProtectedRoute>} />
    </Routes>
    </>
  )
}
