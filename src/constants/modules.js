export const ACTIONS = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
]

export const APP_MODULES = [
  { key: 'dashboard', label: 'Dashboard', path: '/dashboard', group: 'core', crud: false },
  { key: 'masterData', label: 'Master Data', path: '/master-data', group: 'core', crud: true },
  { key: 'companies', label: 'Company', path: '/companies', group: 'core', crud: true },
  { key: 'strategies', label: 'Strategy', path: '/strategies', group: 'core', crud: true },
  { key: 'contacts', label: 'Contacts', path: '/contacts', group: 'core', crud: true },
  { key: 'leads', label: 'Leads', path: '/leads', group: 'pipeline', crud: true },
  { key: 'accounts', label: 'Accounts', path: '/accounts', group: 'pipeline', crud: true },
  { key: 'deals', label: 'Deals', path: '/deals', group: 'pipeline', crud: true },
  { key: 'meetings', label: 'Meetings', path: '/meetings', group: 'pipeline', crud: true },
  { key: 'liveAccounts', label: 'Live Accounts', path: '/live-accounts', group: 'pipeline', crud: true },
  { key: 'insertionOrders', label: 'Insertion Orders', path: '/insertion-orders', group: 'pipeline', crud: true },
  { key: 'access', label: 'Access Management', path: '/access', group: 'admin', crud: true },
  { key: 'masterLog', label: 'Master Log', path: '/master-log', group: 'admin', crud: false },
  { key: 'websiteLeads', label: 'Website Leads', path: '/website-inquiries', group: 'admin', crud: true },
  { key: 'pocDelivery', label: 'POC Roster', path: '/poc-delivery', group: 'bi', crud: true },
  { key: 'tkt_new',        label: 'Raise Tickets',              path: '/tickets',            group: 'ticketing', crud: false },
  { key: 'tkt_my',         label: 'My Tickets',                 path: '/tickets',            group: 'ticketing', crud: false },
  { key: 'tkt_inbox',      label: 'Ticket Inbox (Agent)',        path: '/tickets',            group: 'ticketing', crud: false },
  { key: 'tkt_teams',      label: 'Ticket Teams (Admin)',        path: '/tickets/teams',      group: 'ticketing', crud: false },
  { key: 'tkt_categories', label: 'Ticket Categories (Admin)',   path: '/tickets/categories', group: 'ticketing', crud: false },
  { key: 'tkt_roles',      label: 'Ticket Roles (Admin)',        path: '/tickets/roles',      group: 'ticketing', crud: false },
  { key: 'tkt_report',     label: 'Ticket Reports',             path: '/tickets/report',     group: 'ticketing', crud: false },
]

export const emptyActions = () => ({ view: false, create: false, edit: false, delete: false })

export const fullActions = (crud = true) => (
  crud
    ? { view: true, create: true, edit: true, delete: true }
    : { view: true, create: false, edit: false, delete: false }
)

export const emptyPrivileges = () =>
  Object.fromEntries(APP_MODULES.map((m) => [m.key, emptyActions()]))

export const fullPrivileges = () =>
  Object.fromEntries(APP_MODULES.map((m) => [m.key, fullActions(m.crud)]))

export const firstAllowedPath = (canFn) => {
  const match = APP_MODULES.find((m) => canFn(m.key, 'view'))
  return match?.path || '/login'
}
