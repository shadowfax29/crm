import { emptyPrivileges, fullActions, fullPrivileges } from '../constants/modules'

const crud = fullActions(true)
const viewOnly = fullActions(false)
const noDelete = { view: true, create: true, edit: true, delete: false }

const withBase = (overrides) => {
  const priv = emptyPrivileges()
  priv.dashboard = viewOnly
  Object.entries(overrides).forEach(([key, actions]) => {
    priv[key] = { ...priv[key], ...actions }
  })
  return priv
}

const now = new Date().toISOString()
const meta = { createdAt: now, updatedAt: now, createdBy: 'System', updatedBy: 'System' }

export const ORG_VERSION = 'v3-org-teams'

export const ROLE_IDS = {
  root: 'role-root',
  bdr: 'role-bdr',
  sdm: 'role-sdm',
  sdr: 'role-sdr',
  sda: 'role-sda',
  tam: 'role-tam',
  am: 'role-am',
}

export const seedRoles = [
  {
    id: ROLE_IDS.root, name: 'Root', isSystem: true, status: 'Active', ...meta,
    description: 'MD / CEO / PM. Full CRM visibility across BD, SD and AM, plus Access Management.',
    privileges: fullPrivileges(),
  },
  {
    id: ROLE_IDS.bdr, name: 'BDR — Business Development Representative', isSystem: false, status: 'Active', ...meta,
    description: 'Creates Leads and Contacts, runs Outreach / Calling / Email, assigns to SD or AM. Sees all BD-module records.',
    privileges: withBase({
      leads: crud,
      contacts: crud,
      meetings: crud,
    }),
  },
  {
    id: ROLE_IDS.sdm, name: 'SDM — Sales Development Manager', isSystem: false, status: 'Active', ...meta,
    description: 'Owns assigned publishers through Account → Deal → IO. Sees only created and assigned records.',
    privileges: withBase({
      leads: crud, contacts: crud, accounts: crud, deals: crud, meetings: crud,
      liveAccounts: noDelete, insertionOrders: crud,
    }),
  },
  {
    id: ROLE_IDS.sdr, name: 'SDR — Sales Development Representative', isSystem: false, status: 'Active', ...meta,
    description: 'Works assigned leads into deals and IOs. Sees only created and assigned records.',
    privileges: withBase({
      leads: noDelete, contacts: noDelete, accounts: crud, deals: crud, meetings: noDelete,
      liveAccounts: viewOnly, insertionOrders: noDelete,
    }),
  },
  {
    id: ROLE_IDS.sda, name: 'SDA — Sales Development Associate', isSystem: false, status: 'Active', ...meta,
    description: 'Supports SD pipeline on assigned records. Sees only created and assigned records.',
    privileges: withBase({
      leads: noDelete, contacts: noDelete, accounts: noDelete, deals: noDelete, meetings: noDelete,
      insertionOrders: noDelete,
    }),
  },
  {
    id: ROLE_IDS.tam, name: 'TAM — Technical Account Manager', isSystem: false, status: 'Active', ...meta,
    description: 'Technical deal and live-account work on assigned publishers. Sees only created and assigned records.',
    privileges: withBase({
      leads: noDelete, contacts: noDelete, accounts: noDelete, deals: crud, meetings: noDelete,
      liveAccounts: crud, insertionOrders: crud,
    }),
  },
  {
    id: ROLE_IDS.am, name: 'AM — Account Manager', isSystem: false, status: 'Active', ...meta,
    description: 'Responsible owner of assigned accounts, IOs and ongoing publisher care. Sees only created and assigned records.',
    privileges: withBase({
      leads: crud, contacts: crud, accounts: crud, deals: crud, meetings: crud,
      liveAccounts: crud, insertionOrders: crud,
    }),
  },
]

const AV = ['#18181b', '#e85417', '#0ea472', '#8b5cf6', '#0ea5e9', '#d97757', '#f59e0b', '#e0663b']

const u = (id, name, email, roleId, team, title, color, isRoot = false) => ({
  id, name, email, password: 'tapmind123', roleId, team, title, isRoot, status: 'Active',
  avatarColor: color, ...meta,
})

export const seedUsers = [
  u('u-md', 'Rajiv Menon', 'md@tapmind.com', ROLE_IDS.root, 'Root', 'MD — Managing Director', AV[0], true),
  u('u-ceo', 'Aisha Khan', 'ceo@tapmind.com', ROLE_IDS.root, 'Root', 'CEO — Chief Executive Officer', AV[0], true),
  u('u-pm', 'Karthik Iyer', 'pm@tapmind.com', ROLE_IDS.root, 'Root', 'PM — Product Manager', AV[0], true),

  u('u2', 'Priya Nair', 'priya@tapmind.com', ROLE_IDS.bdr, 'BD', 'BDR', AV[1]),
  u('u-bdr-2', 'Ananya Joshi', 'ananya@tapmind.com', ROLE_IDS.bdr, 'BD', 'BDR', AV[7]),
  u('u-bdr-3', 'Vikram Reddy', 'vikram@tapmind.com', ROLE_IDS.bdr, 'BD', 'BDR', AV[4]),
  u('u-bdr-4', 'Meera Kapoor', 'meera@tapmind.com', ROLE_IDS.bdr, 'BD', 'BDR', AV[6]),
  u('u-bdr-5', 'Rohan Desai', 'rohan@tapmind.com', ROLE_IDS.bdr, 'BD', 'BDR', AV[5]),

  u('u3', 'Arjun Mehta', 'arjun@tapmind.com', ROLE_IDS.sdm, 'SD', 'SDM', AV[2]),
  u('u-sdm-2', 'Neha Kulkarni', 'neha@tapmind.com', ROLE_IDS.sdm, 'SD', 'SDM', AV[2]),
  u('u-sdm-3', 'Farhan Ali', 'farhan@tapmind.com', ROLE_IDS.sdm, 'SD', 'SDM', AV[2]),
  u('u-sdr-1', 'Ishaan Patel', 'ishaan@tapmind.com', ROLE_IDS.sdr, 'SD', 'SDR', AV[4]),
  u('u-sdr-2', 'Sneha Rao', 'sneha@tapmind.com', ROLE_IDS.sdr, 'SD', 'SDR', AV[4]),
  u('u-sdr-3', 'Dev Malhotra', 'dev@tapmind.com', ROLE_IDS.sdr, 'SD', 'SDR', AV[4]),
  u('u-sda-1', 'Aditi Shah', 'aditi@tapmind.com', ROLE_IDS.sda, 'SD', 'SDA', AV[6]),
  u('u-sda-2', 'Kabir Nair', 'kabir@tapmind.com', ROLE_IDS.sda, 'SD', 'SDA', AV[6]),
  u('u-sda-3', 'Pooja Menon', 'pooja@tapmind.com', ROLE_IDS.sda, 'SD', 'SDA', AV[6]),
  u('u4', 'Kavya Iyer', 'kavya@tapmind.com', ROLE_IDS.tam, 'SD', 'TAM', AV[3]),
  u('u-tam-2', 'Nikhil Bose', 'nikhil@tapmind.com', ROLE_IDS.tam, 'SD', 'TAM', AV[3]),
  u('u-tam-3', 'Tara Singh', 'tara@tapmind.com', ROLE_IDS.tam, 'SD', 'TAM', AV[3]),

  u('u1', 'Samarth Rao', 'samarth@tapmind.com', ROLE_IDS.am, 'AM', 'AM', AV[1]),
  u('u5', 'Rahul Shah', 'rahul.am@tapmind.com', ROLE_IDS.am, 'AM', 'AM', AV[5]),
  u('u-am-3', 'Leena Iyer', 'leena@tapmind.com', ROLE_IDS.am, 'AM', 'AM', AV[7]),
]
