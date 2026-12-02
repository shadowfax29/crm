# TapMind CRM — Project Documentation

This is the narrative onboarding document: what the product does, how the pieces fit together,
and the hard-won conventions. It is a companion to **[CLAUDE.md](./CLAUDE.md)**, not a
replacement for it.

> **Read CLAUDE.md first if you're opening a Claude Code / Claude agent session on this repo.**
> CLAUDE.md is loaded automatically into every Claude Code session as its project instructions —
> it is the precise, current reference for commands, file layout, and architectural rules, and it
> is kept accurate. This document is the longer-form tour for a human (or an agent) building a
> full mental model of the product before diving into code: the business workflows, a full module
> tour, the database shape, and lessons learned the hard way. When you establish a new convention,
> update CLAUDE.md (precise, auto-loaded) and this doc (narrative, for onboarding) together.

---

## 1. What TapMind CRM is

TapMind CRM is an **internal** tool — not customer-facing — used by TapMind's own Business
Development (BD), Sales Development (SD), and Account Management (AM) teams to run the full
lifecycle of acquiring and managing publisher/app-developer relationships (TapMind's clients are
app/web publishers they monetize via ad mediation, not end consumers).

The core lifecycle the whole app is built around:

```
Master Data (bulk upload) → Company → Lead → Account → Deal + Insertion Order → Live Account
```

- **Master Data** is the raw, row-level data BD Ops bulk-uploads (one row per publisher
  "property" — an app, a website, etc.), sourced from spreadsheets.
- Uploading rolls each row up into a **Company** (one Company per unique Seller Name, with fields
  aggregated across every property row it owns — see §6).
- BD engages a Company and converts it into a **Lead**.
- A Lead converts into an **Account** (the formal publisher/client record).
- An Account becomes a **Deal**, which creates an **Insertion Order** (IO) alongside it.
- When a Deal is marked **Won**, the app automatically creates a **Live Account** — the account
  is now actively monetizing with TapMind and is handed to the AM team.

Supporting modules sit around this spine: Contacts (people, not companies), Meetings, Strategy
(saved filters that export Company lists as CSV for outreach), Access Management (users/roles/
teams/RBAC/2FA), a Root-only Master Log (global audit trail), and a small set of public-website
intake modules (Website Leads, Newsletter Sign-ups, Publisher Referrals) that capture form
submissions from TapMind's public marketing site without requiring a CRM login.

This CRM is **deliberately scoped** to this lifecycle. Features like Campaigns, Products, Quotes,
Cases/Tickets, or Forecasting are explicitly out of scope — don't add them unless specifically
requested.

---

## 2. Tech stack

Two separate apps in one repo:

| | Frontend (repo root) | Backend (`server/`) |
|---|---|---|
| Runtime | Vite 5 + React 18 | Node.js + Express 4 |
| Routing | React Router 6 | Single flat router (`routes/index.js`) |
| Styling | Tailwind CSS 3 | — |
| Data access | `fetch` via `src/api/client.js` | `mysql2/promise`, raw parameterized SQL, no ORM |
| Database | — | MySQL/MariaDB |
| Icons | lucide-react | — |
| Auth | JWT stored client-side, `AuthContext` | JWT signed/verified in `middleware/auth.js` |

No TypeScript, no test suite, no linter configured in either package (confirmed in CLAUDE.md —
there is no `npm test`). Build/compile verification is `npm run build` (frontend, type-checks via
esbuild/JSX) and `node --check <file>.js` (syntax-check a single backend file).

The frontend talks to the backend exclusively through `/api` (same-origin, Vite-proxied in dev —
see CLAUDE.md's "Dev environment specifics" for the exact ports and the deliberate IPv6-loopback
proxy target).

---

## 3. Getting set up

See **CLAUDE.md → Commands** for the exact command list (`npm run server:install/init/seed/dev`,
`npm run dev`, required `.env` keys). Summary of the sequence:

1. `npm run server:install` — installs backend deps.
2. Copy `server/.env.example` → `server/.env`, fill in `DB_*` and `JWT_SECRET` at minimum.
3. `npm run server:init` — creates the database and runs every `server/src/sql/*.sql` file plus
   the idempotent `alters` array in `initDb.js` (see §7 — there is no migration framework).
4. `npm run server:seed` — seeds the org (roles, a Root user, demo teams/users).
5. `npm run server:dev` — starts the API on port 4000.
6. From the repo root, `npm run dev` — starts the Vite dev server on port 4001, proxying `/api`
   to the backend.
7. Log in with the seeded Root account (check `server/src/seed/orgData.js` / `seed.js` for the
   actual seeded credentials — don't assume they match any older demo-login list).

**Standing convention**: after a backend code change, restart only the Node API process. Never
restart or kill the user's own Vite dev server — they run and manage that themselves.

---

## 4. Module tour

The sidebar groups modules the same way the backend's privilege system groups them
(`src/components/layout/Sidebar.jsx`, `src/constants/modules.js`). Every module below that has
`crud: true` is fully privilege-gated (view/create/edit/delete, per role, per CLAUDE.md's RBAC
section); a few admin/tools pages deliberately **ride on another module's privilege** rather than
getting their own row in Access Management (see the "reuses privilege" notes below) — this was a
deliberate choice to avoid adding Access Management rows for small admin-only read views.

### Business Intelligence
- **Master Data** (`/master-data`) — the raw bulk-uploaded property rows (one per app/website).
  **Immutable by design**: edit/delete on an individual row always returns 403 — this is not a
  bug (see §8). Uploading is how new Companies enter the system.
- **Company** (`/companies`) — one record per unique Seller Name, auto-rolled-up from every
  Master Data row that company owns (see §6's enrichment model). The real "account universe"
  before anything is converted to a Lead.
- **Contacts** (`/contacts`) — individual people (POCs), linked to a Lead, Account, and/or
  Company.
- **POC Roster** (`/poc-delivery`) — the Company-data-delivery pipeline to the POC team (daily/
  weekly quota distribution — see `distributionService.js` and `schema_poc.sql`).

### OutReach Plan
- **Strategy** (`/strategies`) — saved filter presets over Companies, with a daily/weekly
  download cycle. Creating a Strategy only saves the filter + frequency; the actual company
  selection and CSV export happens on-demand via the Download button, gated by cycle rules in
  `strategyController.js`. Once a Company is pulled into someone's Strategy download, it's
  claimed for that user for 14 days (`strategy_company_claims`) so it won't double up in someone
  else's outreach list.

### CRM (the core pipeline)
- **Leads** (`/leads`) — created either by converting a Company, or directly via "Add Lead".
  Carries its own Primary Contact, Lead Source, Lead Type (channel), Inventory Type, and a
  Context/Description field for BDR notes on the publisher conversation.
- **Meetings** (`/meetings`) — logged against a Lead/Account/Contact/Deal, with multi-assignee
  support (`meeting_assignees` table).
- **Accounts** (`/accounts`) — created by converting a Lead. The formal publisher/client record.
- **Deals** (`/deals`) — created by converting an Account; a Deal and its Insertion Order are
  created together in one step (see §5).
- **Insertion Orders** (`/insertion-orders`) — the commercial document tied 1:1 to a Deal at
  creation, with its own status lifecycle (Internal Sent → Internal Approved → Internal Signed →
  External Sent → External Approved → External Signed → Stored).

### Account Management
- **Live Accounts** (`/live-accounts`) — auto-created the moment a Deal's stage becomes `Won`
  (see §5 — this logic lives in the backend, not the frontend). Represents a publisher actively
  monetizing with TapMind.

### Admin
- **Access Management** (`/access`) — Roles, Users, Teams, and 2FA/security administration (see
  §7 for the RBAC model).
- **Master Log** (`/master-log`) — Root-only global audit trail reading from the shared
  `activities` table (every module writes into this one table).
- **Website Leads** (`/website-inquiries`) — raw capture of the public marketing site's "Get
  Started" form submissions. Does **not** auto-convert to Company/Lead/Contact/Master Data on
  submission; a Root (or privilege-granted) user manually selects rows and clicks "Convert to
  Lead", which creates the Company, Master Data row, Contact (if not already known), and Lead in
  one cascade, attributed to the converting user. Has its own `websiteLeads` privilege module.
- **Newsletter Sign-ups** (`/newsletter-subscribers`) and **Publisher Referral**
  (`/publisher-referrals`) — raw capture of the site's newsletter forms and "Refer a Publisher"
  form respectively. Both currently **reuse the `masterLog` privilege** rather than having their
  own Access Management row (Root-only in practice today).

### Tools
- **TappedIn - Extension** (`/tools/tappedin-extension`) — a static tools/download page for an
  internal browser extension, with download-tracking logged to the Master Log. Also **reuses the
  `masterLog` privilege**.

### Not module-gated
- **Dashboard** (`/dashboard`) — pipeline summary, view-only privilege.
- **Login / Reset Password / Security** — auth pages, outside the RBAC system.

---

## 5. The core lifecycle, in detail

1. **Master Data bulk upload** (`bulkUploadService.js`, `masterController.js`) — an Excel/CSV
   file is parsed row-by-row. Each row becomes a `master_data` row; if its Seller Name doesn't
   match an existing Company, a new Company is created (`upsertCompany()` — reused across every
   Company-creation entry point, including the Website Leads conversion flow).
2. **Company → Lead conversion** — `createLeadFromCompany()` (shared helper, also reused by the
   Website Leads "Convert to Lead" action) creates a `leads` row from the Company's rolled-up
   data, blocks the Company from further Strategy-pool selection (`status = 'Converted to Lead'`),
   and optionally resolves a primary contact.
3. **Lead → Account conversion** (`pipelineController.js::convertLeadToAccount`) — creates an
   `accounts` row, marks the Lead `Converted`, and re-points any Contacts tied to that Lead/
   Company onto the new Account.
4. **Account → Deal + IO** (`pipelineController.js::convertAccountToDeal`) — creates a `deals` row
   **and** an `insertion_orders` row together in one call, not as two separate steps.
5. **Deal → Won → Live Account** — `ensureLiveAccountForWonDeal()` lives inside the backend's
   `updateDeal` controller (`server/src/controllers/dealsController.js`), **not** in the frontend.
   The moment a Deal's `stage` is set to `Won`, this checks whether a Live Account already exists
   for that Deal and, if not, creates one, copying account/deal/owner/MRR details across.

A parallel, smaller flow exists for the public website:

- **Website Leads intake → manual conversion** — a public form POST creates a raw
  `website_inquiries` row only (no side effects). A privileged user reviews it in the Website
  Leads list and clicks "Convert to Lead" on selected rows, which runs the same
  `upsertCompany()` / `createLeadFromCompany()` helpers as the bulk-upload path, additionally
  creating the Master Data row that never existed for this intake path before, and a Contact if
  the email isn't already known. Already-converted rows are skipped idempotently on re-attempt.

---

## 6. Company enrichment / rollup model

A Company does **not** freeze its fields at first upload. Every time any Master Data property row
for that company changes (new upload, edit via re-upload, etc.), the Company's displayed fields
are recomputed by aggregating **every** `master_data` row with that `company_id` —
`server/src/services/companyEnrichment.js`:

- `NUMERIC_FIELDS` (e.g. `dau`, `mau`, `installs`, `last_30_days_downloads`) are summed/combined
  numerically across rows.
- `COMBINE_FIELDS` (e.g. inventory type, OS type, GAM partner — the exact list is in the file)
  are combined as a deduped, comma-joined set across rows (so a company with both an iOS and a
  Web property correctly shows `"iOS, Web"`, not whichever was uploaded first).
- `SELECT_FIELDS` is auto-derived from the two arrays above, so adding a new rollup field only
  means adding it to one of those two arrays.

If you're debugging "why does this Company's Tier/Category/Inventory Type look wrong," the answer
is almost always here, not in the Company table's own stored columns.

---

## 7. RBAC / Access Management

- Every role has a `privileges` JSON column: `{ [moduleKey]: { view, create, edit, delete } }`.
- `can(user, module, action)` — implemented **identically in spirit** on both sides:
  - Backend: `middleware/auth.js`, checked fresh from the DB on every request (no stale-token
    privilege data — a role change takes effect on the user's very next request).
  - Frontend: `AuthContext.can()`, same shape, used by `ProtectedRoute` (whole-route gating) and
    `components/Can.jsx` (inline UI gating — buttons, actions within a page).
- `user.isRoot` bypasses every check. `user.isSuper` is a tier **above** Root — only a Super User
  can create or delete Root users, and Super Users themselves can never be deleted.
- **Module keys must stay in sync between frontend and backend.** The frontend's single source of
  truth is `APP_MODULES` in `src/constants/modules.js` (currently: dashboard, masterData,
  companies, strategies, contacts, leads, accounts, deals, meetings, liveAccounts,
  insertionOrders, access, masterLog, websiteLeads, pocDelivery). The backend's equivalent default
  privilege shape lives in `server/src/seed/orgData.js`'s `base()` helper (non-Root defaults) plus
  Root's own literal privileges object. **Adding a new gated module means updating both.**
- A few sidebar items (Newsletter Sign-ups, Publisher Referral, TappedIn Extension) deliberately
  have **no module key of their own** — they gate on an existing module's privilege (`masterLog`
  today) via a `permKey` override in `Sidebar.jsx`, rather than adding a new Access Management row
  for a small admin-only page. If one of these needs independent access control later, give it its
  own `APP_MODULES` entry and backend default, the same way `websiteLeads` was added.

---

## 8. Database shape

No ORM, no migration framework. Schema changes are **hand-written idempotent SQL**: add the
`CREATE TABLE IF NOT EXISTS` to the right `server/src/sql/*.sql` file for fresh installs, and add
a matching entry to the `alters` array (with its try/catch fallback loop — some MySQL/MariaDB
versions reject `ADD COLUMN IF NOT EXISTS`) in `server/src/seed/initDb.js` for existing installs.
Run `npm run server:init` to apply either.

Table groups, by SQL file:

**`schema.sql`** — core pipeline entities: `roles`, `users` (incl. 2FA/TOTP, lockout, and
single-active-session columns), `leads` (the pipeline Lead entity — note the file's own top
comment is a stale carryover from before Master Data/Company were split out; the real Master Data
table lives in `schema_companies.sql`), `lead_notes`, `meeting_notes`, `meeting_assignees`,
`upload_batches`, `contacts`, `accounts`, `deals`, `meetings`, `insertion_orders`,
`live_accounts`, `email_threads` (the one feature still mid-migration — see CLAUDE.md), the shared
`activities` audit-log table, and `distribution_logs` (POC quota tracking).

**`schema_companies.sql`** — `companies` (one row per unique Seller Name, heavily indexed for
list/facet filtering at hundred-thousand-row scale) and `master_data` (every uploaded property
row, FK'd to `companies`).

**`schema_strategies.sql`** — `strategies` (saved filter + frequency presets) and
`strategy_company_claims` (the 14-day per-user Company claim/lock, checked live via
`expires_at > NOW()`, no cron needed).

**`schema_poc.sql`** — `poc_settings`, `poc_company_deliveries` (UNIQUE on `company_id` — a
company can only ever be delivered to one POC, ever), `poc_email_logs`.

**`schema_teams.sql`** — `teams`, a CRUD-managed list of valid team names. `users.team` and
`roles.team` store the team **name** directly as a plain string (not this table's `id`) — this
table exists purely so Access Management can govern which names are valid/active, not to
introduce a real foreign key relationship.

**`schema_website.sql`** — `website_inquiries` (raw "Get Started" form capture),
`newsletter_subscribers` (both newsletter forms, deduped by `(email, type)` in application code,
not a DB constraint), `publisher_referrals` (raw "Refer a Publisher" capture — unlike Website
Leads, this one never auto-converts at all; Admin reviews and converts manually, and today has no
dedicated convert action in the UI — check `publicController.js` for current state before
assuming one exists).

---

## 9. Where to find things

| Domain | Backend controller | Backend service (if any) | Frontend module folder |
|---|---|---|---|
| Master Data / bulk upload | `masterController.js` | `bulkUploadService.js` | `src/modules/masterData/` |
| Companies / enrichment | `masterController.js` | `companyEnrichment.js` | `src/modules/companies/` |
| Strategy | `strategyController.js` | — | `src/modules/strategies/` |
| Contacts | `contactsController.js` | `contactBulkUploadService.js` | `src/modules/contacts/` |
| Leads / Accounts / Deals (pipeline conversions) | `pipelineController.js` | — | `src/modules/leads/`, `src/modules/accounts/` |
| Deals (CRUD + Won→Live Account) | `dealsController.js` | — | `src/modules/deals/` |
| Meetings | `meetingsController.js` | — | `src/modules/meetings/` |
| Live Accounts | `liveAccountsController.js` | — | `src/modules/liveAccounts/` |
| Insertion Orders | `insertionOrdersController.js` | — | `src/modules/insertionOrders/` |
| Auth / login / 2FA | `authController.js` | — | `src/context/AuthContext.jsx`, `src/pages/Login.jsx`, `src/pages/Security.jsx` |
| Users (Access Mgmt) | `usersController.js` | — | `src/modules/access/UserList.jsx`, `UserForm.jsx` |
| Roles / privileges | `usersController.js` (see `routes/index.js` for `/roles` routes) | — | `src/modules/access/RoleList.jsx`, `PrivilegeMatrix.jsx` |
| Teams | `teamsController.js` | — | `src/modules/access/TeamList.jsx` |
| Master Log | `masterLogController.js` | `utils/activityLog.js` | `src/modules/masterLog/` |
| Website Leads / Newsletter / Referrals (public intake) | `publicController.js` | `websiteIngestService.js` | `src/modules/websiteInquiries/`, `newsletter/`, `publisherReferrals/` |
| POC Roster / delivery | `pocController.js` | `pocDeliveryService.js`, `distributionService.js` | `src/modules/pocDelivery/` |
| Dashboard | `dashboardController.js` | — | `src/pages/Dashboard.jsx` |
| TappedIn Extension tools page | `toolsController.js` | — | `src/modules/tools/TappedInExtension.jsx` |

Every backend endpoint is mounted in the single flat `server/src/routes/index.js` — there are no
per-module router files, so that's the fastest place to find "what's the URL for X."

Every frontend module folder follows `List.jsx` / `Detail.jsx` / `Form.jsx` (Deals additionally
has `DealKanban.jsx`). `src/api/client.js` is the **only** file that knows the HTTP request shape
— components never call `fetch` directly.

---

## 10. Conventions and lessons learned

- **Master Data is immutable by design.** `PUT`/`PATCH`/`DELETE` on an individual Master Data row,
  and the bulk `DELETE /master-data` route, always return 403. This is intentional — the raw
  upload record is meant to stay as-submitted; corrections happen by re-uploading, which
  re-enriches the owning Company. Don't "fix" this into an editable form.
- **Activity logging has two call patterns that both land in the same table.** The shared
  `logActivity()` helper (`utils/activityLog.js`) and raw inline `INSERT INTO activities` calls
  (present in `pipelineController.js`, `masterController.js`, `strategyController.js`) both write
  to the one `activities` table that both the Master Log page and every record's detail-page
  activity trail read from. `EXCLUDED_LOG_ACTIONS` filters out view/open noise. New code can use
  either pattern — just make sure it actually writes to `activities`, with a `module` value that
  matches what the relevant List/Detail page expects.
- **Insert order matters across foreign keys.** `contacts.lead_id` has an FK to `leads.id`
  (`ON DELETE SET NULL`). If a code path creates a Lead and a Contact together, the Lead row must
  be `INSERT`ed (and committed) **before** the Contact that references its `lead_id` — inserting
  them in the wrong order throws a foreign-key-constraint error, even though the ids themselves
  are freshly generated and "look" valid.
- **`contacts` has several `NOT NULL` columns with no default**: `first_name`, `designation`,
  `email`, `linkedin_id`, `contact_no`, `poc_country`, `country_code`, `contact_category`. Any new
  Contact-creation code path — not just the forms that happen to collect all of these — must
  supply a value (an empty string `''` is the established convention, see
  `websiteIngestService.js` and the Create Lead form's contact-creation path in
  `pipelineController.js`) for every one of them, even fields its own form never asks the user
  for.
- **Company fields are a live rollup, not a snapshot** — see §6. Don't assume a Company's stored
  columns are the source of truth; `companyEnrichment.js` recomputes them from every Master Data
  row on relevant changes.
- **Cascade-delete design**: deleting a Company cascades to its Master Data, Contacts, Leads,
  Accounts, Deals, and POC deliveries. Deleting a Master Data row cascades back up to its parent
  Company **only** when it was that company's last remaining property row. Deleting a Lead reverts
  its originating Company back to `Active` (unconverted) so it can be converted again.
- **The Vite proxy targets `http://[::1]:4000` (IPv6 loopback), not `127.0.0.1`** — deliberate, to
  avoid collisions with tooling that auto-forwards `127.0.0.1` on active ports. Don't "simplify"
  this back to `127.0.0.1` if you see it.
- **Email sending degrades gracefully.** If `SMTP_*` env vars are unset, the app doesn't fail —
  reset links/temp passwords are just shown directly in the admin UI instead of emailed
  (`utils/mail.js`). All transactional emails route through `utils/emailTemplate.js`'s shared
  branded wrapper (`renderEmail` for internal/dark-styled CRM emails, `renderSiteEmail` for
  public-form-facing confirmations) — don't inline raw HTML in a controller.
- **Production deployment is fully manual, with no CI/CD.** Production is EC2 + nginx + pm2 +
  MariaDB. Deploying a change means copying the changed files over by hand, running any new SQL
  manually (e.g. via MySQL Workbench), and restarting **only the API process via pm2** — never
  touch anything that would affect the live Vite/static frontend serving unless you're
  specifically redeploying the frontend build.
- **Dropdown option provenance matters.** `src/constants/options.js` documents, per field, whether
  its value set came verbatim from the original requirements spec or was an inferred/standard
  convention. Keep that documentation habit when adding new dropdowns — it saves someone later
  from "fixing" a value set that was actually intentional.

---

## 11. If you're picking this up fresh

1. Read **CLAUDE.md** in full — it's short, precise, and auto-loaded into any Claude Code session
   on this repo.
2. Read this document's §4 (module tour) and §5 (lifecycle) to build the product mental model
   before reading code.
3. Run the setup steps in §3, log in, and click through the lifecycle once by hand: upload a tiny
   Master Data file → find the resulting Company → convert it to a Lead → convert to an Account →
   convert to a Deal+IO → mark the Deal Won → confirm a Live Account appeared.
4. Skim `server/src/routes/index.js` top to bottom once — it's a flat list and the fastest way to
   see the full backend surface area in one pass.
5. Before touching any specific module, re-check §9 ("Where to find things") and grep for that
   module's `*Service`/`*Api` usage across `src/modules/**`, not just its own folder — cross-module
   reference lag is the most common class of bug in a codebase like this one (a picker in another
   module still pointing at stale data).
