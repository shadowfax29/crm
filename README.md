# TapMind CRM — Internal Publisher/Client Relationship CRM

A production-style internal CRM for Business Development, Sales Development, and Account
Management teams to track the full publisher/client lifecycle:

```
Lead → Contact + Account → Deal → Meetings → Live Account → Insertion Order
```

Built with **React 18 + React Router 6 + Tailwind CSS + Vite**, using `localStorage` as the
Phase 1 data layer behind a swappable service layer (see Architecture below).

---

## Getting started

Frontend: React 18 + Vite + Tailwind (this folder). Backend: Node.js + Express + MariaDB/MySQL (`server/`).
Requires **Node.js 18+** and **MariaDB 10.6+ (or MySQL 8)**.

### 1. Install

```bash
npm install                 # frontend
npm install --prefix server # backend
```

### 2. Configure the backend

```bash
cp server/.env.example server/.env
```

Fill in `server/.env` — at minimum `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`,
`TOTP_ENC_KEY` (any long random strings for the last two). Everything else is optional.

### 3. Create the database

```bash
npm run server:init                    # creates the database + all tables
npm run server:seed                    # optional: demo roles/teams/users
npm run db:perf --prefix server        # indexes, full-text search, filter/summary tables
```

All three are safe to re-run. `db:perf` matters once data is large (hundreds of thousands of
rows+); the app works without it but uses slower queries until it has run. On a big existing
database run it outside working hours — building the full-text indexes pauses writes to
`master_data` / `activities` for a few minutes.

### 4. Run

Development (hot reload):

```bash
npm run server:dev   # API on PORT from server/.env (e.g. 4012)
npm run dev          # UI on http://localhost:4011, proxies /api to the API
```

Production:

```bash
npm run build                 # → dist/
npm start --prefix server     # API
npm run preview               # serves dist/ on :4011 with the /api proxy
```

With pm2 (what the server uses):

```bash
pm2 start npm --name CRM-BE --cwd server -- start
pm2 start npm --name CRM-FE -- run preview
pm2 save
```

After changing frontend code in production: `npm run build && pm2 restart CRM-FE`.
After changing backend code: `pm2 restart CRM-BE`.

If the API runs somewhere other than `127.0.0.1:4012`, start the UI with
`API_TARGET=http://host:port npm run dev` (or `npm run preview`).

---

## What's implemented

**8 modules**, matching the brief exactly: Authentication, Leads, Contacts, Accounts, Deals,
Meetings, Live Accounts, Insertion Orders.

- Full **Create / Edit / View / Delete** for every module, with validation, toast feedback,
  and confirmation dialogs on delete.
- **Search + filters** on every list page, plus pagination.
- **Light & dark mode**, defaulting to dark. Toggle from the sun/moon icon in the topbar (or the
  menu on small screens) — the choice is remembered in localStorage (`crm_theme`) and applied
  before first paint (no flash of the wrong theme).
- **Lead → Account/Contact conversion** flow (Leads module).
- **Deal Kanban board** (drag-free, dropdown stage changer) alongside a table view.
- **Deal Won → Live Account automation**: moving a deal to "Won" (from the kanban, the detail
  page, or the edit form) automatically creates a Live Account if one doesn't already exist —
  matching the business flow in the brief.
- **Insertion Orders** created directly from a Deal, auto-populated with the deal's account,
  solution, and publisher properties.
- **Relationship-first detail pages** — the Account detail page is the hub: it surfaces related
  Contacts, Deals, Meetings, the Live Account, and Insertion Orders, with inline "Add" actions
  that pre-fill the account so records stay linked.
- **Activity/audit timeline** on every detail page (`crm_activities` in localStorage) — created,
  updated, deleted, converted, and stage-changed events, each with actor + timestamp, answering
  "what happened with this publisher from beginning to now."
- **Dashboard** with pipeline-by-stage breakdown, upcoming meetings, recent activity feed, and
  top accounts — no vanity metrics, only what's useful for a BD/SD/AM employee.
- **Realistic interconnected dummy data**: 4 leads, 4 contacts, 2 accounts, 3 deals, 4 meetings,
  1 live account, 2 insertion orders — all cross-referenced (e.g. Nimbus Gaming Studios flows
  lead → account → deal → live account → insertion order).
- Data survives refresh (localStorage), and reseeds automatically only if a key is empty — your
  own edits are never overwritten.

## Fields & options: source of truth

Every dropdown in `src/constants/options.js` is documented with where it came from:
- Verbatim from `CRM_Requirements.xlsx` where the sheet enumerated values (e.g. Publisher Type,
  Lead Flow, POC Status, IO Status).
- Clearly commented as an inferred/standard convention where the sheet didn't enumerate values
  (e.g. Lead Status funnel, Deal Stage funnel, Meeting Type) — per the brief's priority order
  (Excel → Screenshots → Business flow doc → Standard CRM conventions).

No unrequested CRM features (Campaigns, Products, Quotes, Cases, Tickets, Forecasting, etc.)
were added, per the brief.

## Architecture (built for the future Node.js + Supabase migration)

```
Component (List / Detail / Form)
        ↓
services/*.js            ← one file per module, generated by createEntityService()
        ↓
services/createEntityService.js   ← standard create/update/remove + activity logging
        ↓
utils/storage.js         ← THE ONLY FILE THAT TOUCHES localStorage
```

No component or module file calls `localStorage` directly. When you're ready to move to a real
backend:

1. Rewrite `utils/storage.js`'s `listAll/getById/create/update/remove` to call your REST API or
   `supabase-js` client instead of `localStorage` (make them `async` and add `await` at each
   call site — the shapes stay identical).
2. Nothing in `services/index.js`, `components/`, or `modules/` needs to change beyond adding
   `await`, since they only ever call the service functions, never storage directly.

**Why Supabase/PostgreSQL**: the entities (Leads, Contacts, Accounts, Deals, Meetings, Live
Accounts, Insertion Orders, Users, Activities) are heavily relational — every module links to
1+ others by ID — which fits a relational database much better than a document store.

### Folder structure

```
src/
  components/       Reusable UI kit (Button, Modal, Table, Badge, ...) + composite
                     cross-module widgets (RelatedList, ActivityTimeline, ListPageHeader)
  constants/        Dropdown options + hardcoded employee directory (single source of truth)
  context/          AuthContext (session), ToastContext (notifications)
  data/seed.js       Interconnected dummy data, seeded once
  modules/          One folder per entity: List.jsx, Detail.jsx, Form.jsx (+ Kanban for Deals)
  pages/            Login, Dashboard, NotFound
  routes/           ProtectedRoute (auth guard + app shell)
  services/         Entity services + activity/audit log + business-rule helpers
  utils/            storage.js (localStorage repository), date.js, id.js
```

## Known Phase-1 scope boundaries

Per the brief's "ask only genuinely necessary questions" guidance, these items from the
Requirements sheet were treated as **Phase 2 / backend-dependent** and are not implemented, since
they need a real backend, email service, or e-signature integration to be meaningful:

- Zoho Sign document sending/tracking, bulk-download restriction, automated follow-up
  reminders/emails, delete/edit email alerts, ticketing to TAM/AM, individual closure
  performance reporting, BD summary reporting.

Two lightweight versions of "audit" requirements from the sheet **are** implemented today via
the Activity Timeline: tier changes and owner reassignments are captured like any other update,
with actor + timestamp, on every record's detail page.

## Testing checklist (matches the brief's section 30)

Login → Create Lead → View → Edit → Convert Lead (creates Account + Contact) → Create Deal on
that Account → Log a Meeting → Move Deal through stages to Won (auto-creates Live Account) →
Create Insertion Order from the Deal → refresh the browser → confirm everything persisted →
Log out → Log back in.
