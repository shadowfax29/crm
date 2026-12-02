# TapMind CRM Project Documentation

## 1. Project Overview

TapMind CRM is an internal publisher/client relationship CRM built for Business Development, Sales Development, Technical Account Management, and Account Management workflows.

The application tracks the full lifecycle:

```text
Lead -> Contact + Account -> Deal -> Meetings -> Live Account -> Insertion Order
```

This is a Phase 1 frontend implementation. It uses browser `localStorage` for persistence through a service layer that can later be replaced by a backend such as Node.js plus Supabase/PostgreSQL.

## 2. Technology Stack

| Area | Technology |
| --- | --- |
| UI framework | React 18 |
| Routing | React Router DOM 6 |
| Build tool | Vite 5 |
| Styling | Tailwind CSS 3 |
| Icons | lucide-react |
| Data persistence | Browser localStorage |
| Package manager | npm |

## 3. Getting Started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Default local URL:

```text
http://localhost:5173
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## 4. Demo Login

All demo users use the same password:

```text
tapmind123
```

| Name | Email | Role | Team |
| --- | --- | --- | --- |
| Samarth Rao | samarth@tapmind.com | Account Manager | AM |
| Priya Nair | priya@tapmind.com | BD Team Representative | BD |
| Arjun Mehta | arjun@tapmind.com | SD Team Manager | SD |
| Kavya Iyer | kavya@tapmind.com | TAM Representative | TAM |
| Rahul Shah | rahul@tapmind.com | Account Management Representative | AM |

Authentication is implemented in `src/context/AuthContext.jsx`. Passwords are hardcoded only for the Phase 1 demo and are not suitable for production.

## 5. Application Modules

The app contains 8 main modules:

| Module | Purpose |
| --- | --- |
| Authentication | Demo user login, logout, and protected routes |
| Dashboard | Pipeline summary, upcoming meetings, recent activity, and top accounts |
| Leads | Track potential publishers before conversion |
| Contacts | Track individual people related to accounts or leads |
| Accounts | Main publisher/client organization records |
| Deals | Track commercial opportunities and pipeline stages |
| Meetings | Log publisher interactions and follow-ups |
| Live Accounts | Track won accounts that are actively managed |
| Insertion Orders | Track commercial IO details tied to deals and accounts |

Each business module supports create, read, update, and delete operations. List pages include search, filtering, and pagination.

## 6. Route Map

Routes are defined in `src/App.jsx`.

| Route | Screen |
| --- | --- |
| `/` | Redirects to `/dashboard` |
| `/login` | Login page |
| `/dashboard` | Dashboard |
| `/leads` | Lead list |
| `/leads/:id` | Lead detail |
| `/contacts` | Contact list |
| `/contacts/:id` | Contact detail |
| `/accounts` | Account list |
| `/accounts/:id` | Account detail |
| `/deals` | Deal list and kanban |
| `/deals/:id` | Deal detail |
| `/meetings` | Meeting list |
| `/meetings/:id` | Meeting detail |
| `/live-accounts` | Live account list |
| `/live-accounts/:id` | Live account detail |
| `/insertion-orders` | Insertion order list |
| `/insertion-orders/:id` | Insertion order detail |
| `*` | Not found page inside the protected shell |

All routes except `/login` are protected by `src/routes/ProtectedRoute.jsx`.

## 7. Folder Structure

```text
src/
  assets/                 Logo and favicon assets
  components/             Shared UI and cross-module components
    layout/               App shell, sidebar, topbar
    ui/                   Reusable UI primitives
  constants/              Users and dropdown option values
  context/                Auth, theme, and toast providers
  data/                   Seed data
  modules/                CRM entity modules
    accounts/
    contacts/
    deals/
    insertionOrders/
    leads/
    liveAccounts/
    meetings/
  pages/                  Dashboard, login, and not found pages
  routes/                 Route guard
  services/               CRUD services and business rules
  utils/                  Date, ID, and storage helpers
```

Root-level configuration files:

| File | Purpose |
| --- | --- |
| `package.json` | Scripts and dependencies |
| `vite.config.js` | Vite configuration |
| `tailwind.config.js` | Tailwind theme, colors, and content paths |
| `postcss.config.js` | PostCSS plugins |
| `index.html` | HTML shell and initial theme bootstrapping |
| `README.md` | Existing high-level project overview |

## 8. Runtime Architecture

The project follows a simple layered architecture:

```text
React pages/modules
  -> services/index.js
  -> services/createEntityService.js
  -> utils/storage.js
  -> browser localStorage
```

Important rule:

```text
Only src/utils/storage.js reads from or writes to localStorage directly.
```

This keeps data access isolated and makes a future backend migration easier.

## 9. Service Layer

Services are exported from `src/services/index.js`.

| Service | Storage key | ID prefix | Label |
| --- | --- | --- | --- |
| `leadService` | `crm_leads` | `LEAD` | `companyName` |
| `contactService` | `crm_contacts` | `CON` | `pocName` |
| `accountService` | `crm_accounts` | `ACC` | `accountName` |
| `dealService` | `crm_deals` | `DEAL` | `dealName` |
| `meetingService` | `crm_meetings` | `MTG` | `title` |
| `liveAccountService` | `crm_live_accounts` | `LA` | `accountName` |
| `insertionOrderService` | `crm_insertion_orders` | `IO` | `id` |

Each entity service exposes:

| Method | Purpose |
| --- | --- |
| `list()` | Return all records |
| `get(id)` | Return one record by ID |
| `create(data, actor)` | Create a record with audit fields |
| `update(id, patch, actor, detail?)` | Update a record and log activity |
| `remove(id, actor, label?)` | Delete a record and log activity |

The generic behavior is implemented in `src/services/createEntityService.js`.

## 10. Data Persistence

Data is stored in browser `localStorage`.

Storage keys are defined in `src/utils/storage.js`:

| Key constant | localStorage key |
| --- | --- |
| `users` | `crm_current_user` |
| `leads` | `crm_leads` |
| `contacts` | `crm_contacts` |
| `accounts` | `crm_accounts` |
| `deals` | `crm_deals` |
| `meetings` | `crm_meetings` |
| `liveAccounts` | `crm_live_accounts` |
| `insertionOrders` | `crm_insertion_orders` |
| `activities` | `crm_activities` |

On application startup, `src/App.jsx` calls `bootstrap()`, which seeds each entity only if the related key is empty. Existing user edits are not overwritten on refresh.

## 11. Seed Data

Seed data lives in `src/data/seed.js`.

The seed dataset includes interconnected records:

| Entity | Seed count |
| --- | --- |
| Leads | 4 |
| Contacts | 4 |
| Accounts | 2 |
| Deals | 3 |
| Meetings | 4 |
| Live Accounts | 1 |
| Insertion Orders | 2 |

The records are cross-referenced by IDs so the dashboard and detail pages can demonstrate realistic relationships.

## 12. Entity Fields

### Leads

Primary fields:

- `companyName`
- `leadCreatedBy`
- `tier`
- `publisherType`
- `property`
- `publisherCategory`
- `adsTxt`
- `publisherCountry`
- `propertyUrl`
- `leadType`
- `leadFlow`
- `mediationPlatform`
- `bdrRep`
- `meetingLink`
- `publisherHistory`
- `leadOwner`
- `status`

Required fields:

- Company / Publisher
- Property
- Publisher Country

### Contacts

Primary fields:

- `accountId`
- `leadId`
- `pocName`
- `pocDesignation`
- `pocLinkedIn`
- `pocEmail`
- `seniority`
- `primaryMedium`
- `department`
- `status`

Required fields:

- Publisher POC Name
- POC Email

### Accounts

Primary fields:

- `leadId`
- `accountName`
- `legalName`
- `accountType`
- `status`
- `country`
- `hqAddress`
- `website`
- `companyLinkedIn`
- `primaryContactId`
- `publisherProperties`
- `accountOwner`
- `accountSource`
- `parentAccount`
- `emailTracking`
- `notes`

Required fields:

- Account Name

### Deals

Primary fields:

- `accountId`
- `leadId`
- `accountName`
- `primaryContactId`
- `dealName`
- `publisherProperties`
- `dealOwnerName`
- `dealOwnerDesignation`
- `dealType`
- `stage`
- `tapmindSolution`
- `lastInteractionDate`
- `currentAdServer`
- `currentMonetization`
- `currentDemandPartners`
- `inventoryType`
- `monthlyImpressions`
- `monetizableImpressions`
- `primaryGeo`
- `trafficShare`
- `currentAdStack`
- `monetizationNeed`
- `tapmindFit`
- `expansionPotential`
- `currentMrr`
- `previousMrr`
- `revenueGrowth`
- `notes`

Required fields:

- Deal Name
- Account

### Meetings

Primary fields:

- `title`
- `accountId`
- `contactId`
- `dealId`
- `owner`
- `type`
- `status`
- `dateTime`
- `followUpDate`
- `notes`

Required fields:

- Meeting Title
- Date & Time

### Live Accounts

Primary fields:

- `accountId`
- `dealId`
- `accountName`
- `liveDate`
- `accountManager`
- `status`
- `currentMrr`
- `renewalDate`
- `onboardingStage`
- `notes`

Required fields:

- Account

### Insertion Orders

Primary fields:

- `version`
- `status`
- `effectiveDate`
- `dealId`
- `accountId`
- `primaryContactId`
- `billingContactId`
- `generatedBy`
- `offeredSolution`
- `inventoryType`
- `productAdFormat`
- `publisherProperties`
- `dealType`
- `flightStartDate`
- `flightEndDate`
- `geography`
- `paymentTerms`
- `paymentThreshold`
- `taxId`

Required fields:

- Account
- Deal

## 13. Dropdown Options

Dropdown options are centralized in `src/constants/options.js`.

Examples:

- Lead tiers: `Tier 1`, `Tier 2`, `Tier 3`
- Publisher types: `App`, `Web`, `CTV`, `OTT`, `Gaming`
- Lead statuses: `New`, `Contacted`, `Qualified`, `Converted`, `Unqualified`
- Deal stages: `New`, `Discussion`, `Negotiation`, `Proposal`, `Won`, `Lost`
- TapMind solutions: `MarketPlace`, `Publishing`, `User Acquisition`, `Platform`
- IO statuses: `Draft`, `Sent`, `Under TapMind Approval`, `Update Required`, `Sent to Publisher`, `Publisher Approval`, `Publisher Signed`, `Stored`

When adding or changing dropdown values, update `src/constants/options.js` first, then verify all forms that consume that option list.

## 14. Key Workflows

### Lead Conversion

Implemented in `src/modules/leads/LeadDetail.jsx`.

When a lead is converted:

1. A new account is created from lead details.
2. A new contact is created and linked to the account and lead.
3. The account is updated with the new contact as `primaryContactId`.
4. The lead status changes to `Converted`.
5. A conversion activity is logged.
6. The user is redirected to the new account detail page.

### Deal Won to Live Account

Implemented in `src/services/index.js` through `ensureLiveAccountForWonDeal()`.

When a deal stage becomes `Won`:

1. The app checks whether a live account already exists for the deal.
2. If not, a live account is created automatically.
3. The live account copies account, deal, owner, and MRR information from the deal.
4. A renewal date is set 12 months from creation.
5. An activity entry is logged through the live account service.

This workflow is triggered from the deal detail screen, deal form, and deal kanban stage selector.

### Insertion Order From Deal

Implemented through the deal detail and insertion order form.

When an IO is created from a deal:

1. The account and deal are locked in the form.
2. Deal details prefill solution, publisher properties, and deal type.
3. The generated-by field defaults to the logged-in user.
4. The IO is saved and linked back to the deal and account.

## 15. Activity Timeline

Activity logging is implemented in `src/services/activityService.js`.

Activity records include:

- `id`
- `module`
- `recordId`
- `recordLabel`
- `action`
- `detail`
- `actor`
- `createdAt`

Supported action values include:

- `created`
- `updated`
- `deleted`
- `status_changed`
- `converted`
- `reassigned`

Detail pages render record-specific activity through `listActivitiesFor(module, recordId)`. The dashboard renders recent global activity through `listRecentActivities(limit)`.

## 16. UI Architecture

Shared UI primitives live in `src/components/ui/`.

Key components:

| Component | Purpose |
| --- | --- |
| `Button` | Consistent button styles and optional icons |
| `Input` | Text and date inputs |
| `Select` | Dropdown fields |
| `Textarea` | Multiline text field |
| `Modal` | Create/edit modal shell |
| `ConfirmDialog` | Delete and conversion confirmations |
| `Table` | List table layout |
| `Pagination` | List pagination |
| `Badge` | Status and category labels |
| `Card` | Framed content container |
| `EmptyState` | Empty list messaging |
| `Loader` | Loading state |
| `Breadcrumbs` | Detail page navigation context |
| `Avatar` | User/account initials |

Composite CRM components:

| Component | Purpose |
| --- | --- |
| `ActivityTimeline` | Record audit trail |
| `DetailSection` | Detail page information grid |
| `ListPageHeader` | Standard list page heading/actions |
| `RelatedList` | Linked records on detail pages |
| `StatCard` | Dashboard metric card |

Layout components:

| Component | Purpose |
| --- | --- |
| `AppShell` | Authenticated application frame |
| `Sidebar` | Main navigation |
| `Topbar` | Current user controls, responsive menu, theme toggle |

## 17. Theme System

Theme state is managed in `src/context/ThemeContext.jsx`.

Behavior:

- Default theme is dark.
- User preference is stored in `localStorage` as `crm_theme`.
- `index.html` applies the initial `dark` class before React mounts to avoid a theme flash.
- The topbar provides the visible theme toggle.

## 18. Dashboard Metrics

The dashboard calculates:

- Open leads: leads not marked `Converted` or `Unqualified`
- Deals won: deals with stage `Won`
- Live accounts: live accounts with status `Active`
- Upcoming meetings: scheduled meetings in the future
- Pipeline by stage: count of deals per deal stage
- Recent activity: latest activity log entries
- Top accounts: first five account records

## 19. Adding a New Module

Recommended steps:

1. Add a new storage key in `src/utils/storage.js`.
2. Add seed records in `src/data/seed.js` if demo data is needed.
3. Register a service in `src/services/index.js` using `createEntityService()`.
4. Create module files under `src/modules/<moduleName>/`.
5. Add list, detail, and form screens.
6. Add routes in `src/App.jsx`.
7. Add navigation to `src/components/layout/Sidebar.jsx`.
8. Add any dropdown options to `src/constants/options.js`.
9. Ensure create/update/delete calls include the current user for activity logging.

## 20. Migrating to a Backend

The app is intentionally structured so a backend migration can be done with limited UI changes.

Suggested target stack:

- Node.js API or serverless API routes
- Supabase client or REST endpoints
- PostgreSQL relational schema

Migration approach:

1. Replace localStorage operations in `src/utils/storage.js` with API calls.
2. Convert service methods from synchronous to asynchronous.
3. Add `await` where modules call service methods.
4. Move authentication from hardcoded users to a secure auth provider.
5. Move activity logging into the backend to prevent tampering.
6. Add relational constraints for account, contact, deal, meeting, live account, and insertion order links.

## 21. Known Phase 1 Limitations

- Data is browser-local and not shared between users or devices.
- Authentication is demo-only and should not be used in production.
- There is no role-based authorization beyond storing the logged-in user's role.
- Activity logs can be modified by anyone with browser storage access.
- There are no automated tests configured.
- There is no backend validation.
- Integrations such as email, Zoho Sign, reporting exports, and automated reminders are out of scope for this phase.

## 22. Manual Testing Checklist

Use this checklist after changes:

1. Log in with a demo user.
2. Create a lead.
3. Edit the lead.
4. Convert the lead to an account and contact.
5. Add details to the generated contact.
6. Create a deal on the account.
7. Log a meeting against the deal.
8. Move the deal stage to `Won`.
9. Confirm a live account is created automatically.
10. Create an insertion order from the won deal.
11. Refresh the browser and confirm records persist.
12. Toggle light/dark theme and refresh.
13. Delete a test record and confirm activity/toast behavior.
14. Log out and log back in.

## 23. Production Readiness Notes

Before production use, the project should add:

- Real authentication and session management
- Backend API and relational database
- Server-side validation
- Authorization and role permissions
- Automated tests
- Error boundaries
- Loading and error states for asynchronous data
- Data export/import strategy
- Audit log hardening
- Environment-based configuration

