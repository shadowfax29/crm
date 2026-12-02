# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

TapMind CRM — an internal publisher/client relationship CRM for Business Development, Sales
Development, and Account Management teams. It tracks the full lifecycle:

```
Master Data (bulk upload) → Company → Lead → Account → Deal + Insertion Order → Live Account
```

alongside supporting modules: Contacts, Meetings, Strategy (filtered CSV exports), Access
Management (roles/users/RBAC), and a Root-only Master Log (global audit trail).

The repo is **two apps**: a Vite/React frontend at the root, and an Express/MySQL API in
`server/`. It is mid-migration from a Phase 1 (localStorage-only) prototype to a Phase 2 real
backend — see **Migration status** below before assuming any given module talks to the API.

## Commands

Frontend (run from repo root):
```bash
npm run dev          # Vite dev server on :4001 (proxies /api → backend on :4000)
npm run build         # production build → dist/
npm run preview       # preview the production build
```

Backend (run from `server/`, or via the root package.json shortcuts):
```bash
npm run server:install   # npm install --prefix server
npm run server:init      # npm run db:init --prefix server   (creates DB + runs schema/*.sql + alters)
npm run server:seed      # npm run db:seed --prefix server    (seeds org + demo data)
npm run server:dev       # npm run dev --prefix server        (node --watch src/index.js, :4000)
```

No test suite or linter is configured in either package. There is no `npm test`.

To verify a change compiles without running the dev servers:
```bash
node --check server/src/path/to/file.js   # syntax-check a single backend file
npm run build                              # full frontend build (also type-checks via esbuild/JSX)
```

### Dev environment specifics

- Two ports: **4000** = API (Express), **4001** = Vite. The frontend always talks to `/api`
  (same-origin, proxied by Vite — see `vite.config.js`); only override `VITE_API_URL` if the API
  is genuinely on a different host.
- The Vite proxy target is `http://[::1]:4000` (IPv6 loopback), not `127.0.0.1` — this was
  deliberate, to avoid collisions with tooling that auto-forwards `127.0.0.1` on active ports.
- Backend config lives in `server/.env` (copy from `server/.env.example`; gitignored). Required:
  `DB_*`, `JWT_SECRET`. Optional: `SMTP_*` (email sending degrades gracefully to "show link in
  UI" when unset — see `server/src/utils/mail.js`), `APP_URL` (used to build links in emails).
- Standing convention in this project: after a backend change, restart only the Node API
  process — never restart/kill the Vite dev server, the user runs that themselves.

## Architecture

### Backend (`server/`)

Express 4 + `mysql2/promise`, raw parameterized SQL (no ORM). Structure:

```
server/src/
  index.js            App entrypoint — express(), cors, morgan, json, mounts routes/index.js
  config/db.js         mysql2 pool (namedPlaceholders: true, dateStrings: true) + query() helper
  middleware/auth.js    JWT verify → req.user; can(user, module, action) RBAC helper
  middleware/errorHandler.js   asyncHandler wrapper + centralized error responses
  routes/index.js       Single flat router — every endpoint mounted here, no per-module router files
  controllers/*.js      One file per domain area (see below)
  services/             bulkUploadService.js (Excel parsing), distributionService.js (POC quota)
  utils/                id.js (newId), password.js (policy + temp password + reset tokens),
                        mail.js (nodemailer, no-op fallback), emailTemplate.js (shared branded
                        HTML email wrapper — all emails route through this), activityLog.js,
                        pagination.js, constants.js
  seed/                 initDb.js (schema + idempotent ALTERs), seed.js, orgData.js, ensureLeadCols.js
  sql/                  schema.sql, schema_companies.sql, schema_strategies.sql
```

**Auth/RBAC**: JWT signed in `middleware/auth.js` (`signToken`), verified by `authRequired`
middleware which loads the user + role fresh from the DB on every request (no stale-token
privilege data). `can(user, module, action)` checks `user.privileges[module][action]` (a JSON
column on `roles`); `user.isRoot` bypasses all checks. `user.isSuper` is a tier above Root:
only a Super User can create/delete Root users, and Super Users themselves cannot be deleted.
Module keys for privileges come from `src/constants/modules.js` (`APP_MODULES`) on the frontend
— keep both sides in sync when adding a module.

**No schema migration framework.** Schema changes are hand-written idempotent SQL: add to
`server/src/sql/*.sql` for fresh installs, and to the `alters` array (+ its try/catch fallback
loop, since some MySQL/MariaDB versions reject `ADD COLUMN IF NOT EXISTS`) in
`server/src/seed/initDb.js` for existing installs. Run `npm run server:init` to apply.

**Activity logging**: two call patterns exist side by side — the shared `logActivity()` helper
in `utils/activityLog.js`, and raw `INSERT INTO activities` written inline in some controllers
(`pipelineController.js`, `masterController.js`, `strategyController.js`). Both write to the
same `activities` table; `EXCLUDED_LOG_ACTIONS` filters out view/open events. The Master Log
page (Root-only) and each record's detail-page activity trail both read from this one table.

**Password / reset system**: `must_reset_password`, `reset_token`, `reset_token_expires` columns
on `users`. Three flows: (1) admin creates a user → temp password, forced reset on first login;
(2) admin triggers a reset link for an existing user; (3) self-service forgot-password (always
returns a generic success message, token-based). Policy enforced via `passwordPolicyError()` in
`utils/password.js` (8+ chars, upper/lower/digit/special). All reset/welcome emails are built via
`newAccountEmail()` / `resetLinkEmail()` in `utils/emailTemplate.js` — add new transactional
emails there rather than inlining HTML in a controller.

**Master Data is immutable by design**: `PUT/PATCH/DELETE /master-data/:id` and the bulk
`DELETE /master-data` route intentionally always return 403 — this is not a bug to "fix".

### Frontend (`src/`)

React 18 + React Router 6 + Tailwind, Vite build.

```
src/
  App.jsx              Route table + bootstrap() (seeds the one remaining localStorage feature
                        on first load — see Migration status)
  api/client.js         Fetch wrapper (api()) + one *Api object per backend-backed module —
                        the only file that knows the HTTP shape; components import from here
  services/             localStorage repository layer for the one feature NOT on the API
                        (see Migration status) — utils/storage.js is the only file that touches
                        localStorage directly
  context/               AuthContext (session/JWT/can()), ThemeContext (light/dark), ToastContext
  routes/ProtectedRoute.jsx   Auth guard + per-module privilege check, wraps every route in App.jsx
  constants/modules.js   APP_MODULES — single source of truth for module keys/paths/privilege
                        shape; used by both RBAC (frontend + must mirror backend) and routing
  components/            Shared UI kit (components/ui/*) + composite widgets (ListPageHeader,
                        TableToolbar, RelatedList, ActivityTimeline, DateRangeFilter, AssignDialog)
  modules/<name>/        One folder per entity: List.jsx, Detail.jsx, Form.jsx (+ Kanban for Deals)
  pages/                 Login, ResetPassword, Dashboard, NotFound, Forbidden
```

**RBAC on the frontend mirrors the backend exactly**: `APP_MODULES` in `constants/modules.js`
defines the module keys, and both `AuthContext.can()` and the backend's `can()` read the same
`privileges[module][action]` shape from the user's role. `ProtectedRoute` gates whole routes;
`components/Can.jsx` gates inline UI (buttons, actions) within a page.

**UI component split** (deliberate architectural convention, keep it consistent when adding
list pages): `TableToolbar` (search + column picker, lives inside a `<Card>` directly above
`<Table>`) is for per-table controls; `ListPageHeader` (title/subtitle/Add button + a Filters
dropdown) is for page-level actions and filters. Don't merge these two.

### Migration status — check before touching a module

The app started as a pure localStorage prototype (`src/services/*` on top of
`src/utils/storage.js`) and has been moved module-by-module onto the real backend
(`src/api/client.js` → `server/`). As of now every CRM entity is on the backend — Master Data,
Companies, Strategies, Access (Roles/Users/Teams/2FA), Leads, Contacts, Accounts, Deals,
Meetings, Live Accounts, Insertion Orders, Master Log, Dashboard, Auth. `src/services/index.js`
now only exports `activityService` + `communicationService`, backing the EmailThread "log an
email against a Deal" feature — the one piece still on localStorage. `ensureLiveAccountForWonDeal`
(Deal→Won auto-creates a Live Account) lives in the backend `updateDeal` controller
(`server/src/controllers/dealsController.js`), not in the frontend.

**Rule when migrating a module** (for the EmailThread log, or anything new added later): cut it
over completely in one pass — backend controller + route, `src/api/client.js` entry, and every
cross-module reference to that entity (e.g. a Deal form's account picker) — never leave a module
reading from one data source while another part of the app writes to the other. Grep for the
module's `*Service` import across `src/modules/**` after migrating it, not just in its own
folder — cross-module reference lag (another module's picker still pointing at the old
localStorage service) is the most common bug this migration produces.

## Fields & options: source of truth

Dropdown options in `src/constants/options.js` are documented per-field with where the value set
came from (verbatim from the original requirements spec vs. an inferred/standard convention).
No unrequested CRM features (Campaigns, Products, Quotes, Cases, Tickets, Forecasting) should be
added — this CRM is scoped deliberately to the publisher/client lifecycle above.
