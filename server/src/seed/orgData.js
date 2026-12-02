import bcrypt from 'bcryptjs'
import { newId } from '../utils/id.js'

const crud = { view: true, create: true, edit: true, delete: true }
const viewOnly = { view: true, create: false, edit: false, delete: false }
const noDelete = { view: true, create: true, edit: true, delete: false }
/** Master Data: BA can upload AND now delete (bulk-select) uploaded rows —
 * still never "edit" a row's values in place, only remove it entirely.
 * Every other team gets masterData: viewOnly via coreFour below (View +
 * Refresh only — no Download Template, Bulk Upload, Bulk Download, or
 * Delete). */
const masterDataBA = { view: true, create: true, edit: false, delete: true }
const none = { view: false, create: false, edit: false, delete: false }

const base = (overrides = {}) => ({
  dashboard: viewOnly,
  masterData: viewOnly,
  companies: viewOnly,
  strategies: viewOnly,
  contacts: viewOnly,
  leads: none,
  accounts: none,
  deals: none,
  meetings: none,
  liveAccounts: none,
  insertionOrders: none,
  access: none,
  masterLog: none,
  // Root-only today, same as masterLog — but routed through the real
  // privilege system (not a hardcoded isRoot check) so Convert-to-Lead
  // access can be opened to another team later via Access Management,
  // without another code change.
  websiteLeads: none,
  ...overrides,
})

export const ROLE_IDS = {
  root: 'role-root',
  ba: 'role-ba',
  poc: 'role-poc',
  outreach: 'role-outreach',
  calling: 'role-calling',
  sdm: 'role-sdm',
  sda: 'role-sda',
  tam: 'role-tam',
  am: 'role-am',
}

// Shared defaults for every non-Root, non-BA role. masterData/contacts/leads/
// companies are deliberately view-only here — BA, POC, and Outreach each
// explicitly re-grant themselves the elevated access their job actually
// needs (see each role below); every other role falls through to this
// view-only baseline unless it has its own override.
const coreFour = {
  dashboard: viewOnly,
  masterData: viewOnly,
  companies: viewOnly,
  strategies: noDelete,
  contacts: viewOnly,
  leads: viewOnly,
}

export const roles = [
  {
    id: ROLE_IDS.root,
    name: 'Root',
    is_system: 1,
    description: 'MD / CEO / PM / PD — full CRM + Access Management.',
    privileges: {
      dashboard: crud,
      masterData: crud,
      companies: crud,
      strategies: crud,
      contacts: crud,
      leads: crud, accounts: crud, deals: crud,
      meetings: crud, liveAccounts: crud, insertionOrders: crud, access: crud,
      masterLog: viewOnly,
      websiteLeads: crud,
    },
  },
  {
    id: ROLE_IDS.ba,
    name: 'BA — Business Analyst',
    is_system: 0,
    description: 'Bulk upload (and, uniquely, bulk-delete) Master Data and Company records. Rows are never edited in place, only replaced or removed.',
    privileges: base({
      ...coreFour,
      masterData: masterDataBA,
      companies: crud,
      strategies: crud,
      accounts: viewOnly,
      deals: viewOnly,
    }),
  },
  {
    id: ROLE_IDS.poc,
    name: 'POC — Contact Sourcing',
    is_system: 0,
    description: 'Core modules + the only team with Contacts module access.',
    privileges: base({
      ...coreFour,
      contacts: crud,
    }),
  },
  {
    id: ROLE_IDS.outreach,
    name: 'BD — Outreach',
    is_system: 0,
    description: 'Core modules; the only team that can Convert a Company to Lead (gated by team, not this privilege matrix) and add/schedule Meetings.',
    privileges: base({
      ...coreFour,
      leads: noDelete,
      meetings: crud,
    }),
  },
  {
    id: ROLE_IDS.calling,
    name: 'BD — Calling',
    is_system: 0,
    description: 'Core modules; engage companies and qualify.',
    privileges: base({
      ...coreFour,
      meetings: crud,
    }),
  },
  {
    id: ROLE_IDS.sdm,
    name: 'SDM — Sales Development Manager',
    is_system: 0,
    description: 'Core modules + Lead → Account → Deal → IO.',
    privileges: base({
      ...coreFour,
      leads: crud, accounts: crud, deals: crud, meetings: crud,
      liveAccounts: noDelete, insertionOrders: crud,
    }),
  },
  {
    id: ROLE_IDS.sda,
    name: 'SDR — Sales Development Representative',
    is_system: 0,
    description: 'Sales Development Representative; works assigned leads.',
    privileges: base({
      ...coreFour,
      leads: noDelete, accounts: noDelete, deals: noDelete,
      meetings: noDelete, insertionOrders: noDelete,
    }),
  },
  {
    id: ROLE_IDS.tam,
    name: 'TAM — Technical Account Manager',
    is_system: 0,
    description: 'Core modules + Integration / Testing.',
    privileges: base({
      ...coreFour,
      accounts: viewOnly, deals: crud, meetings: noDelete,
      liveAccounts: crud, insertionOrders: noDelete,
    }),
  },
  {
    id: ROLE_IDS.am,
    name: 'AM — Account Manager',
    is_system: 0,
    description: 'Core modules; may create Accounts directly.',
    privileges: base({
      ...coreFour,
      leads: viewOnly, accounts: crud, deals: crud, meetings: crud,
      liveAccounts: crud, insertionOrders: crud,
    }),
  },
]

const AV = ['#18181b', '#e85417', '#0ea472', '#8b5cf6', '#0ea5e9', '#d97757', '#f59e0b', '#e0663b']

const emailOf = (name) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')}@tapmind.com`

/** Default demo password for all seeded users */
export const DEMO_PASSWORD = 'tapmind123'

export async function buildUsers(passwordHash) {
  const u = (id, name, roleId, team, title, opts = {}) => ({
    id,
    name,
    email: opts.email || emailOf(name),
    password_hash: passwordHash,
    role_id: roleId,
    team,
    sub_team: opts.subTeam || null,
    title,
    is_root: opts.isRoot ? 1 : 0,
    is_super: opts.isSuper ? 1 : 0,
    is_team_lead: opts.isTeamLead ? 1 : 0,
    status: 'Active',
    avatar_color: opts.color || AV[1],
  })

  return [
    // Root
    u('u-md', 'Naveen Chennala', ROLE_IDS.root, 'Root', 'MD', { isRoot: true, color: AV[0], email: 'naveen@tapmind.com' }),
    u('u-ceo', 'Raja Chakraborthy', ROLE_IDS.root, 'Root', 'CEO', { isRoot: true, isSuper: true, color: AV[0], email: 'raja@tapmind.com' }),
    u('u-pm', 'John Britto', ROLE_IDS.root, 'Root', 'PM', { isRoot: true, color: AV[0], email: 'john@tapmind.com' }),
    u('u-pd', 'Prashant Ilager', ROLE_IDS.root, 'Root', 'PD', { isRoot: true, color: AV[0], email: 'prashant@tapmind.com' }),

    // BA
    u('u-ba-1', 'Neha Sinha', ROLE_IDS.ba, 'BA', 'BA', { color: AV[4], email: 'neha.sinha@tapmind.com' }),
    u('u-ba-2', 'Krishna Sriya', ROLE_IDS.ba, 'BA', 'BA', { color: AV[4], email: 'krishna@tapmind.com' }),

    // POC — Contact Sourcing
    u('u-poc-1', 'Kadirappa', ROLE_IDS.poc, 'POC', 'POC', { color: AV[6], email: 'kadirappa@tapmind.com' }),
    u('u-poc-2', 'Hemalatha', ROLE_IDS.poc, 'POC', 'POC', { color: AV[6], email: 'hemalatha@tapmind.com' }),

    // Outreach Team 1
    u('u-out-t1-1', 'Archana', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T1', isTeamLead: true, color: AV[1], email: 'archana@tapmind.com' }),
    u('u-out-t1-2', 'Fenisha', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T1', color: AV[1], email: 'fenisha@tapmind.com' }),
    u('u-out-t1-3', 'Soumya', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T1', color: AV[1], email: 'soumya@tapmind.com' }),
    u('u-out-t1-4', 'Prajitha', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T1', color: AV[1], email: 'prajitha@tapmind.com' }),

    // Outreach Team 2
    u('u-out-t2-1', 'Venkatesh', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T2', isTeamLead: true, color: AV[7], email: 'venkatesh@tapmind.com' }),
    u('u-out-t2-2', 'Shruthi', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T2', color: AV[7], email: 'shruthi@tapmind.com' }),
    u('u-out-t2-3', 'Najma', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T2', color: AV[7], email: 'najma@tapmind.com' }),
    u('u-out-t2-4', 'Jyothi', ROLE_IDS.outreach, 'Outreach', 'Outreach', { subTeam: 'Outreach-T2', color: AV[7], email: 'jyothi@tapmind.com' }),

    // Calling
    u('u-call-1', 'Jyothika', ROLE_IDS.calling, 'Calling', 'Calling', { color: AV[5], email: 'jyothika@tapmind.com' }),

    // SD pods (1 SDM + 1 SDA each)
    u('u-sdm-1', 'Deepika', ROLE_IDS.sdm, 'SD', 'SDM', { subTeam: 'SD1', isTeamLead: true, color: AV[2], email: 'deepika@tapmind.com' }),
    u('u-sda-1', 'EMP 1', ROLE_IDS.sda, 'SD', 'SDR', { subTeam: 'SD1', color: AV[2], email: 'emp1@tapmind.com' }),
    u('u-sdm-2', 'Preetham', ROLE_IDS.sdm, 'SD', 'SDM', { subTeam: 'SD2', isTeamLead: true, color: AV[2], email: 'preetham@tapmind.com' }),
    u('u-sda-2', 'EMP 2', ROLE_IDS.sda, 'SD', 'SDR', { subTeam: 'SD2', color: AV[2], email: 'emp2@tapmind.com' }),
    u('u-sdm-3', 'Rahul', ROLE_IDS.sdm, 'SD', 'SDM', { subTeam: 'SD3', isTeamLead: true, color: AV[2], email: 'rahul.sd@tapmind.com' }),
    u('u-sda-3', 'EMP 3', ROLE_IDS.sda, 'SD', 'SDR', { subTeam: 'SD3', color: AV[2], email: 'emp3@tapmind.com' }),
    u('u-sdm-4', 'Pradeep', ROLE_IDS.sdm, 'SD', 'SDM', { subTeam: 'SD4', isTeamLead: true, color: AV[2], email: 'pradeep@tapmind.com' }),
    u('u-sda-4', 'EMP 4', ROLE_IDS.sda, 'SD', 'SDR', { subTeam: 'SD4', color: AV[2], email: 'emp4@tapmind.com' }),

    // TAM placeholders (Integration / Testing)
    u('u-tam-1', 'TAM 1', ROLE_IDS.tam, 'SD', 'TAM', { subTeam: 'SD1', color: AV[3], email: 'tam1@tapmind.com' }),
    u('u-tam-2', 'TAM 2', ROLE_IDS.tam, 'SD', 'TAM', { subTeam: 'SD2', color: AV[3], email: 'tam2@tapmind.com' }),

    // AM
    u('u-am-1', 'Akshay V', ROLE_IDS.am, 'AM', 'AM', { color: AV[1], email: 'akshay@tapmind.com' }),
    u('u-am-2', 'Shiva S', ROLE_IDS.am, 'AM', 'AM', { color: AV[1], email: 'shiva@tapmind.com' }),
  ]
}

export async function hashDemoPassword() {
  return bcrypt.hash(DEMO_PASSWORD, 10)
}

export { newId }
