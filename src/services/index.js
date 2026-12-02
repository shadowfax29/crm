// Every entity service that used to live here (leads, contacts, accounts,
// deals, live accounts, insertion orders, roles, users) has been migrated
// to the backend API — see src/api/client.js. What's left is genuinely
// still localStorage-only: the activity/communication log EmailThread.jsx
// writes to when a user logs an email against a Deal.
export * from './activityService'
export { communicationService } from './communicationService'
