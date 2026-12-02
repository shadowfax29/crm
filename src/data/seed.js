import { seedUsers } from './seedAccess'

export const DATA_SEED_VERSION = 'v5-lost-paused-deals'

const iso = (daysAgo, hour = 10) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, (daysAgo * 7) % 60, 0, 0)
  return d.toISOString()
}

const COMPANY = [
  'Nimbus Gaming', 'Vortex Stream', 'Simuland Interactive', 'Everpeak Apps', 'Lumen CTV',
  'PixelForge Studios', 'Harbor Media', 'Kite Utility', 'Northstar OTT', 'Cedar Games',
  'Orbit Publishers', 'Maple Adtech', 'Saffron Mobile', 'Bluebell Web', 'Ironleaf Gaming',
  'Cinder Apps', 'Willow TV', 'Summit Network', 'Drift Utility', 'Nova Blocks',
  'Ashoka Media', 'Helix Studios', 'Quartz Play', 'Mango CTV', 'Silverline Apps',
]

const POCS = [
  ['Aarav Sharma', 'Business Head'], ['Elena Ward', 'VP Monetization'], ['Budi Santoso', 'Growth Lead'],
  ['Mina Choi', 'Revenue Manager'], ['Omar Haddad', 'Ad Ops Lead'], ['Sofia Alvarez', 'Director Sales'],
  ['Kenji Watanabe', 'Publisher POC'], ['Lila Mensah', 'Partnerships'], ['Noah Berg', 'Monetization'],
  ['Priya Sen', 'Account Lead'],
]

const pick = (arr, n) => arr[n % arr.length]

const PIPELINE_STAGES = ['New', 'Discussion', 'Paused', 'Lost', 'Won']
const LEAD_FOR_STAGE = { New: 'New', Discussion: 'Contacted', Paused: 'Qualified', Lost: 'Unqualified', Won: 'Converted' }
const BD_FNS = ['Outreach', 'Calling', 'Email']
const TYPES = ['App', 'Web', 'CTV', 'OTT', 'Gaming']
const CATS = ['Gaming', 'Utility', 'Simulator']
const COUNTRIES = ['India', 'United States', 'United Kingdom', 'Germany', 'Singapore', 'Indonesia', 'Vietnam', 'UAE', 'Brazil']
const SOLUTIONS = ['MarketPlace', 'Publishing', 'User Acquisition', 'Platform']
const MTG_TYPES = ['Intro Call', 'Discovery', 'TAM Deep-dive', 'Negotiation', 'Onboarding', 'QBR', 'Check-in']
const IO_STATUSES = ['Draft', 'Sent', 'Under TapMind Approval', 'Sent to Publisher', 'Publisher Signed']

function modulesFor(user) {
  if (user.isRoot || user.team === 'AM' || user.title === 'SDM' || user.title === 'TAM' || user.title === 'SDR') {
    return { lead: true, contact: true, meeting: true, account: true, deal: true, live: true, io: true }
  }
  if (user.title === 'SDA') {
    return { lead: true, contact: true, meeting: true, account: true, deal: true, live: false, io: true }
  }
  if (user.team === 'BD') {
    return { lead: true, contact: true, meeting: true, account: false, deal: false, live: false, io: false }
  }
  return { lead: true, contact: true, meeting: true, account: true, deal: true, live: false, io: false }
}

function stamp(user, daysAgo) {
  return {
    createdAt: iso(daysAgo + 4),
    updatedAt: iso(daysAgo),
    createdBy: user.name,
    createdById: user.id,
    updatedBy: user.name,
    updatedById: user.id,
    assignedToId: user.id,
    assignedToName: user.name,
    assignedTeam: user.team === 'Root' ? 'AM' : user.team,
    assignedBy: user.name,
    assignedById: user.id,
  }
}

function act(id, module, recordId, recordLabel, action, detail, user, daysAgo) {
  return {
    id,
    module,
    recordId,
    recordLabel,
    action,
    detail,
    actor: user.name,
    actorId: user.id,
    createdAt: iso(daysAgo, 11),
  }
}

const workers = seedUsers.filter((u) => u.status === 'Active')

export const seedLeads = []
export const seedContacts = []
export const seedAccounts = []
export const seedDeals = []
export const seedMeetings = []
export const seedLiveAccounts = []
export const seedInsertionOrders = []
export const seedActivities = []
export const seedEmailThreads = []

let actN = 1000
let emlN = 1000
const nextAct = () => `ACT-${++actN}`
const nextEml = () => `EML-${++emlN}`

workers.forEach((user, uIdx) => {
  const mods = modulesFor(user)
  for (let i = 0; i < 5; i += 1) {
    const n = uIdx * 5 + i
    const company = `${pick(COMPANY, n)} ${pick(['Studios', 'Media', 'Network', 'Labs', 'Digital'], n)}`
    const property = `${company.split(' ')[0]} ${pick(['Play', 'TV', 'App', 'Web', 'Lite'], n)}`
    const poc = pick(POCS, n)
    const days = 40 - i * 3 - (uIdx % 5)
    const stage = PIPELINE_STAGES[i]
    const status = LEAD_FOR_STAGE[stage]
    const own = stamp(user, days)
    const leadId = `LEAD-${String(2000 + n).padStart(4, '0')}`
    const contactId = `CON-${String(3000 + n).padStart(4, '0')}`
    const accountId = `ACC-${String(4000 + n).padStart(4, '0')}`
    const dealId = `DEAL-${String(5000 + n).padStart(4, '0')}`
    const meetingId = `MTG-${String(6000 + n).padStart(4, '0')}`
    const liveId = `LA-${String(7000 + n).padStart(4, '0')}`
    const ioId = `IO-${String(8000 + n).padStart(4, '0')}`

    if (mods.lead) {
      seedLeads.push({
        id: leadId, leadCreatedBy: user.name, companyName: company, tier: pick(['Tier 1', 'Tier 2', 'Tier 3'], i),
        publisherType: pick(TYPES, n), property, publisherCategory: pick(CATS, n), adsTxt: pick(['Verified', 'Pending', 'Not Found'], i),
        publisherCountry: pick(COUNTRIES, n), propertyUrl: `https://${property.replace(/\s+/g, '').toLowerCase()}.io`,
        leadType: pick(['New Publisher', 'Existing Publisher Expansion', 'Reactivation', 'Referral'], i),
        leadFlow: pick(['Email', 'LinkedIn', 'Whatsapp', 'Calling', 'Inbound'], i),
        mediationPlatform: pick(['ironSource', 'AppLovin MAX', ''], i),
        bdrRep: user.team === 'BD' ? user.name : 'Priya Nair',
        meetingLink: i % 2 ? 'https://meet.google.com/tapmind-intro' : '',
        publisherHistory: stage === 'Lost'
          ? `${user.name} worked this publisher; the opportunity was later marked lost.`
          : stage === 'Paused'
            ? `${user.name} paused outreach while the publisher reviews internally.`
            : `${user.name} opened this publisher conversation (${user.title}).`,
        leadOwner: user.title === 'BDR' ? 'BDR — Business Development Representative' : `${user.title} — ${user.team}`,
        status, bdFunction: pick(BD_FNS, i), ...own,
      })
      seedActivities.push(
        act(nextAct(), 'Lead', leadId, company, 'created', `Lead created for ${company}`, user, days + 4),
        act(nextAct(), 'Lead', leadId, company, 'updated', `Status set to ${status}`, user, days + 2),
        act(nextAct(), 'Lead', leadId, company, 'assigned', `Assigned to ${user.name} (${user.team})`, user, days + 1),
      )
    }

    if (mods.contact) {
      seedContacts.push({
        id: contactId, leadId: mods.lead ? leadId : '', accountId: mods.account ? accountId : '',
        pocName: poc[0], pocDesignation: poc[1], pocLinkedIn: `linkedin.com/in/${poc[0].toLowerCase().replace(/\s+/g, '')}`,
        pocEmail: `${poc[0].split(' ')[0].toLowerCase()}@${property.replace(/\s+/g, '').toLowerCase()}.io`,
        seniority: pick(['Associate', 'Manager', 'Director', 'Stakeholder'], i),
        primaryMedium: pick(['Email', 'LinkedIn', 'Calling'], i),
        department: pick(['Ad Ops', 'Finance', 'Business Development', 'Sales', 'Management'], i),
        status: pick(['Active', 'Active', 'Active', 'OOO', 'Inactive'], i), ...own,
      })
      seedActivities.push(
        act(nextAct(), 'Contact', contactId, poc[0], 'created', `Contact ${poc[0]} added`, user, days + 3),
        act(nextAct(), 'Contact', contactId, poc[0], 'assigned', `Contact assigned to ${user.name}`, user, days + 1),
      )
    }

    if (mods.account) {
      seedAccounts.push({
        id: accountId, leadId: mods.lead ? leadId : '', accountName: company, legalName: `${company} Pvt. Ltd.`,
        accountType: pick(['App Publisher', 'Web Publisher', 'CTV/OTT Publisher', 'Gaming Publisher'], n),
        status: stage === 'Won' ? 'Won' : stage === 'Lost' ? 'Lost' : pick(['Active', 'Active', 'Inactive'], i),
        country: pick(COUNTRIES, n), hqAddress: pick(['Bengaluru', 'Austin', 'London', 'Singapore', 'Jakarta'], n),
        website: `https://${property.replace(/\s+/g, '').toLowerCase()}.io`,
        companyLinkedIn: `linkedin.com/company/${property.replace(/\s+/g, '-').toLowerCase()}`,
        primaryContactId: mods.contact ? contactId : '', publisherProperties: property,
        accountOwner: user.name, accountOwnerId: user.id, accountSource: pick(['LinkedIn Outbound', 'Referral', 'Inbound'], i),
        parentAccount: '', emailTracking: true,
        notes: `Owner ${user.name} is responsible for this publisher relationship.`, ...own,
      })
      seedActivities.push(
        act(nextAct(), 'Account', accountId, company, 'created', `Account created from ${company}`, user, days + 2),
        act(nextAct(), 'Account', accountId, company, 'assigned', `${user.name} is the responsible account owner`, user, days + 1),
      )
    }

    if (mods.deal) {
      seedDeals.push({
        id: dealId, accountId: mods.account ? accountId : '', leadId: mods.lead ? leadId : '', accountName: company,
        primaryContactId: mods.contact ? contactId : '', dealName: `${company} — ${pick(SOLUTIONS, n)}`,
        publisherProperties: property, dealOwnerName: user.name, dealOwnerId: user.id,
        dealOwnerDesignation: user.title === 'BDR' ? 'SDR' : user.title,
        dealType: pick(['New', 'Existing', 'Cross-sell', 'Up-sell', 'Reactivation'], i),
        stage, tapmindSolution: pick(SOLUTIONS, n), lastInteractionDate: iso(days),
        currentAdServer: pick(['Google Ad Manager', 'FreeWheel', 'ironSource'], i),
        currentMonetization: pick(['Programmatic', 'Direct', 'Programmatic + Direct'], i),
        currentDemandPartners: 'Google, Amazon, PubMatic', inventoryType: pick(['Rewarded Video', 'CTV Pre-roll', 'Banner'], i),
        monthlyImpressions: `${12 + i}0,000,000`, monetizableImpressions: `${9 + i}0,000,000`,
        primaryGeo: pick(COUNTRIES, n), trafficShare: `${30 + i * 8}%`,
        currentAdStack: pick(['ironSource Mediation', 'MAX', 'FreeWheel SSP'], i),
        monetizationNeed: 'Additional programmatic demand', tapmindFit: pick(['High', 'Medium', 'Low'], i),
        expansionPotential: pick(['High', 'Medium', 'Low'], i + 1),
        currentMrr: stage === 'Won' ? `$${8 + i},200` : `$${2 + i},400`, previousMrr: `$${1 + i},800`,
        revenueGrowth: stage === 'Won' ? '+22%' : '—',
        notes: stage === 'Lost'
          ? `Lost deal. Publisher stayed with incumbent demand. Logged by ${user.name}.`
          : stage === 'Paused'
            ? `Paused pending legal / commercial review. Owner ${user.name} will resume after sign-off.`
            : `Deal owned by ${user.name}. Goal is closure and clean handoff.`, ...own,
      })
      seedActivities.push(
        act(nextAct(), 'Deal', dealId, `${company} deal`, 'created', `Deal opened at ${stage}`, user, days + 2),
        act(nextAct(), 'Deal', dealId, `${company} deal`, 'updated',
          stage === 'Lost' ? `Deal marked Lost — publisher declined ${pick(SOLUTIONS, n)}`
            : stage === 'Paused' ? `Deal paused while ${company} completes internal review`
              : `Stage moved to ${stage}`, user, days),
        act(nextAct(), 'Deal', dealId, `${company} deal`, 'email', `Logged publisher email on ${company}`, user, days),
      )
      seedEmailThreads.push({
        id: nextEml(), dealId, accountId: mods.account ? accountId : '',
        subject: `Re: ${company} — commercial next steps`,
        direction: 'outbound', toEmail: `${poc[0].split(' ')[0].toLowerCase()}@publisher.io`,
        body: `Hi ${poc[0].split(' ')[0]},\n\nSharing the ${pick(SOLUTIONS, n)} proposal and requested inventory split. Happy to jump on a call this week.\n\nThanks,\n${user.name}\n${user.title} · TapMind`,
        fromName: user.name, fromUserId: user.id, fromTeam: user.team, createdAt: iso(days, 14),
      })
      seedEmailThreads.push({
        id: nextEml(), dealId, accountId: mods.account ? accountId : '',
        subject: `Re: ${company} — commercial next steps`,
        direction: 'inbound', toEmail: user.email,
        body: `Thanks ${user.name.split(' ')[0]} — we reviewed internally. Legal will revert with redlines by Friday.`,
        fromName: poc[0], fromUserId: '', fromTeam: '', createdAt: iso(Math.max(0, days - 1), 16),
      })
    }

    if (mods.meeting) {
      seedMeetings.push({
        id: meetingId, title: `${company} — ${pick(MTG_TYPES, i)}`,
        accountId: mods.account ? accountId : '', contactId: mods.contact ? contactId : '',
        dealId: mods.deal ? dealId : '', owner: user.name, type: pick(MTG_TYPES, i),
        status: pick(['Scheduled', 'Completed', 'Completed', 'Rescheduled'], i),
        dateTime: iso(i % 2 === 0 ? days : -i - 1, 15),
        followUpDate: iso(Math.max(-10, days - 5)),
        notes: `${user.name} ran this ${pick(MTG_TYPES, i).toLowerCase()} with ${poc[0]}.`, ...own,
      })
      seedActivities.push(
        act(nextAct(), 'Meeting', meetingId, `${company} meeting`, 'created', `Meeting logged by ${user.name}`, user, days),
      )
    }

    if (mods.live && mods.deal) {
      seedLiveAccounts.push({
        id: liveId, accountId, dealId, accountName: company, liveDate: iso(days),
        accountManager: user.name, status: stage === 'Won' ? 'Active' : stage === 'Paused' ? 'Paused' : stage === 'Lost' ? 'Churned' : pick(['Active', 'At Risk'], i),
        currentMrr: `$${6 + i},400`,
        renewalDate: iso(-300 - i * 10),
        onboardingStage: pick(['Kickoff', 'SDK Live', 'Fully Integrated'], i),
        notes: `Live account owned by ${user.name}.`, ...own,
      })
      seedActivities.push(
        act(nextAct(), 'LiveAccount', liveId, company, 'created', `Live account opened for ${company}`, user, days),
      )
    }

    if (mods.io && mods.deal) {
      seedInsertionOrders.push({
        id: ioId, version: pick(['V1.0', 'V1.1', 'V1.2'], i), status: pick(IO_STATUSES, i),
        effectiveDate: iso(days), dealId, accountId, primaryContactId: contactId, billingContactId: contactId,
        generatedBy: user.name, offeredSolution: pick(SOLUTIONS, n),
        inventoryType: pick(['Rewarded Video', 'CTV Pre-roll', 'Interstitial'], i),
        productAdFormat: pick(['Rewarded Video', 'CTV 30s', 'Banner 300x250'], i),
        publisherProperties: property, dealType: pick(['New', 'Existing', 'Up-sell'], i),
        flightStartDate: iso(days), flightEndDate: iso(-180),
        geography: pick(COUNTRIES, n), paymentTerms: pick(['Net 30', 'Net 45'], i),
        paymentThreshold: pick(['$500', '$1,000'], i), taxId: i % 2 ? '29AACCN1234F1Z8' : '—', ...own,
      })
      seedActivities.push(
        act(nextAct(), 'InsertionOrder', ioId, ioId, 'created', `IO generated by ${user.name}`, user, days),
        act(nextAct(), 'InsertionOrder', ioId, ioId, 'updated', `IO status ${pick(IO_STATUSES, i)}`, user, Math.max(0, days - 1)),
      )
    }
  }
})
