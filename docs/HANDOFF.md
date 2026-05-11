# TextReach — engineering handoff

Document for a tech team continuing development and operations. Last oriented to the repo as a Next.js + Supabase + Twilio multi-tenant SMS workspace.

---

## Canonical repository root

The **only** application tree is at the **repository root**: `package.json`, `app/`, `lib/`, `proxy.ts`, `prisma/`, `tests/`, `docs/`, `supabase/`, and `vercel.json`. Next.js resolves routes from **`app/` next to `package.json`** — not from any subdirectory named `textreach/`.

If you ever see a nested **`textreach/textreach/`** (or `./textreach/` containing a full duplicate project with its own `.git`), that was **not** intentional: delete that folder locally. The parent repo includes **`.gitignore` rule `/textreach/`** so an accidental nested copy is less likely to be committed. This repo does **not** use a git submodule for the app — everything ships from the root.

---

## 1. Product snapshot

**What ships today**

- **Auth**: Supabase Auth (`/auth/sign-in`, `/auth/sign-up`). Registration creates app `User`, Supabase auth user, org, and membership.
- **Multi-tenant CRM-lite**: contacts, lists, tags, CSV import, segments (saved definitions).
- **Campaigns**: draft → launch → `CampaignSendJob` queue; outbound SMS via Twilio; readiness checks (env + org sender config).
- **Inbox**: inbound Twilio webhook → conversations/messages (signature-validated).
- **Dashboard**: org-scoped UI under `/dashboard/[organizationId]/…`; **SMS settings** at `/dashboard/[organizationId]/settings/messaging` (Messaging Service SID `MG…`, sending numbers, default sender).

**What “done” still depends on**

- Live **production validation** (Twilio webhook URL behind real HTTPS, signing URL vs `TWILIO_WEBHOOK_BASE_URL`, cron/worker firing).
- **Postgres RLS** is not implemented; tenant isolation for service-role access is **application-layer** (see §6).

---

## 2. Stack & versions (pin from `package.json`)

| Layer | Choice |
|--------|--------|
| Framework | **Next.js 16** (App Router), **React 19** |
| Language | **TypeScript** |
| Validation | **Zod 4** |
| DB access (runtime) | **Supabase JS** + hand-maintained types (`lib/supabase/database.types.ts`) |
| Migrations / codegen | **Prisma 7** (`prisma/schema.prisma`, `prisma/migrations/`) — **no runtime Prisma client** in HTTP routes; generated types used in a few modules |
| SMS | **Twilio** REST (`twilio` SDK) |
| Tests | **Vitest** (`tests/*.test.ts`) |
| Styling | **Tailwind CSS 4** |

**Repo convention**: follow `AGENTS.md` / `CLAUDE.md` — this Next.js version may differ from older docs; prefer `node_modules/next/dist/docs/` when APIs are unclear.

---

## 3. Local setup

```bash
cp .env.example .env
# Fill Supabase URL, publishable (or anon) key, service role key.
# Optional: Twilio, worker secrets — see .env.example

npm install
npm run dev
```

**Database**

- Canonical SQL snapshot: `supabase/sql/textreach_public_schema.sql` (apply in Supabase SQL Editor or align via Prisma migrations).
- **Prisma**: `npm run db:migrate:dev` (local) / `npm run db:migrate` (deploy).

**Quality gates** (run before merge)

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

---

## 4. Environment variables

Authoritative comments: **`.env.example`**.

**Required for production app boot** (middleware): Supabase URL, publishable or anon key, **service role** key — see `lib/env/deployment.ts` + `proxy.ts`.

**Twilio**: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`. Missing Twilio → **warn** in prod (SMS paths fail until configured), not a global boot failure.

**Campaign worker**

- `CAMPAIGN_SEND_WORKER_SECRET` — `Authorization: Bearer …` for manual/external **POST** (optional JSON `{ "maxJobs": number }`).
- **`CRON_SECRET`** — Vercel Cron sends **GET** with `Authorization: Bearer <CRON_SECRET>` (see `vercel.json`).
- Route: `app/api/worker/campaign-send-jobs/route.ts`; auth helpers: `lib/worker/campaign-worker-auth.ts`.

**Inbound webhook signing**: optional stable origin **`TWILIO_WEBHOOK_BASE_URL`** — see `lib/inbox/twilio-sms-webhook.ts` and `.env.example`.

**Local development-only — `DEV_IMPERSONATE_USER_ID`**

- Documented in **`.env.example`**. When set to an existing app **`User.id`** (`User` table primary key), that id is returned as the logged-in user **only if** no Supabase session resolves — and **only** when all of the following hold: `NODE_ENV === "development"`, **not** `VERCEL_ENV === "production"` or `"preview"`, and **not** during `NEXT_PHASE === "phase-production-build"`.
- Used to exercise dashboard/org APIs locally without a browser session. **Never** enable in shared or production-like environments.

---

## 5. Architecture map

### 5.1 Request paths

| Area | Entry |
|------|--------|
| Org APIs | `app/api/organizations/[organizationId]/**/route.ts` |
| Auth register | `app/api/auth/register/route.ts` |
| Twilio inbound | `app/api/webhooks/twilio/sms/route.ts` |
| Campaign worker | `app/api/worker/campaign-send-jobs/route.ts` |
| Legacy stub | `app/api/auth/[...nextauth]/route.ts` → **410** (NextAuth removed) |

### 5.2 Data access model

- **`getSupabaseAdminClient()`** (`lib/supabase/admin.ts`): service role — **bypasses RLS**. All org routes must enforce tenancy before reads/writes.
- **`getSupabaseServerClient()`** (`lib/supabase/server.ts`): cookie/session client (publishable key) — suitable for user-scoped work if you move toward RLS later.

### 5.3 Tenancy enforcement

- **`requireOrganizationMember`** — `lib/auth/require-org-member.ts` + `lib/auth/org-membership.ts`.
- Dashboard shell: `lib/auth/dashboard-org-shell.ts`, `app/dashboard/[organizationId]/layout.tsx`.
- Regression guard: `tests/org-api-route-tenancy.test.ts` (every `app/api/organizations/**/route.ts` must `await requireOrganizationMember(`).

**Exceptions** (by design): register, NextAuth stub, Twilio webhook (signature), worker (bearer/cron secret).

### 5.4 Campaigns & messaging

- Launch / readiness: `lib/campaigns/campaign-service.ts`, `lib/messaging/messaging-readiness.ts`.
- Audience rule (shared UI + API): `lib/campaigns/campaign-audience.ts`.
- Twilio send path: `lib/messaging/messaging-service.ts`.
- Worker batch: `lib/campaigns/campaign-send-job-service.ts`.

### 5.5 Types & schema drift

- **Runtime typings for PostgREST**: `lib/supabase/database.types.ts` — keep aligned with `supabase/sql/textreach_public_schema.sql` and `prisma/schema.prisma`.
- Prisma schema header documents **SQL ↔ Prisma ↔ hand types** relationship.

### 5.6 Auth session resolution (`lib/auth/session.ts`)

**Resolution order** (`getServerSessionUserId()` — used by dashboard Server Components and indirectly by APIs):

1. Build a Supabase **cookie/session** client via `getSupabaseServerClient()` and read `auth.getUser()` / `auth.getSession()`.
2. Map the Supabase auth user to an app **`User`** row: prefer **`supabaseAuthUserId`**, then fall back to **email** (case-normalized).
3. **Self-heal**: if a Supabase auth user exists but **no** `User` row matches, the code **inserts** a new `User` via **`getSupabaseAdminClient()`** (service role) using auth id, email, and `user_metadata.name`, then returns the new id. This fixes mapping drift (e.g. auth created outside the normal register flow) but means **any valid Supabase session can materialize an app user** — review with security/product before tightening.
4. If there is still no authenticated user, **`DEV_IMPERSONATE_USER_ID`** is consulted (see §4).

**`getSessionUserId(request)` and Route Handlers**

- **`requireOrganizationMember`** calls **`getSessionUserId(request)`**, but the implementation **ignores the `Request` argument** (`void _request`) and calls **`getServerSessionUserId()`** instead.
- Identity therefore comes from **Next.js server cookie state** (`cookies()` inside `getSupabaseServerClient()`), not from headers/body on the passed `Request` object. In normal App Router route handlers this matches the incoming request’s cookies; the signature is **misleading** for code readers — do not assume cross-request isolation from the `Request` parameter alone.

---

## 6. Security & compliance notes (for the team)

1. **Service role is powerful**: treat missing membership checks as **severity-critical** bugs.
2. **RLS**: not deployed; defense-in-depth would require policies + moving sensitive reads/writes off service role where feasible.
3. **Registration**: no rate limiting in-app — consider edge/WAF or Supabase/auth policies before public launch.
4. **Secrets**: never expose service role or worker secrets to the browser; only `NEXT_PUBLIC_*` is client-visible.
5. **Session self-heal** (§5.6): understand when app `User` rows are auto-created from Supabase Auth; **`DEV_IMPERSONATE_USER_ID`** must stay dev-only (§4).

---

## 7. Deployment (Vercel-oriented)

- **`vercel.json`**: cron → `GET /api/worker/campaign-send-jobs` every 2 minutes (tune as needed).
- Set **`CRON_SECRET`** in Vercel project env (matches cron `Authorization` bearer).
- README **Production deploy** checklist: env, migrations, worker, Twilio webhook URL, smoke test.

---

## 8. Test inventory (representative)

| File | Intent |
|------|--------|
| `tests/org-api-route-tenancy.test.ts` | Org routes call `requireOrganizationMember` |
| `tests/require-org-member.test.ts` | Membership helper behavior |
| `tests/dashboard-org-shell.test.ts` | Dashboard access resolution |
| `tests/worker-route.test.ts`, `tests/campaign-worker-auth.test.ts` | Worker auth (GET/POST, secrets) |
| `tests/campaign-audience.test.ts` | Audience required for preview |
| `tests/deployment-env.test.ts` | Production Supabase env assert |
| Others | Campaign send, Twilio pieces, imports, etc. |

---

## 9. Suggested backlog (prioritized for a tech team)

**P0 — Production hardening**

- [ ] End-to-end staging smoke: follow **`docs/STAGING_SMOKE_TEST_CHECKLIST.md`** (signup → SMS settings → campaign → worker → outbound/inbound → inbox).
- [ ] Confirm Twilio signature URL matches deployed URL (`TWILIO_WEBHOOK_BASE_URL` if proxies alter host).
- [ ] Alerts/logs for worker failures, webhook 4xx/5xx, campaign `FAILED`.

**P1 — Security / scale**

- [ ] Rate limit `POST /api/auth/register` (or equivalent edge protection).
- [ ] Postgres **RLS** + phased migration from service-role-only queries where ROI is clear.
- [ ] Review duplicate/global constraints (`SendingPhoneNumber.e164` unique globally — document for ops).

**P2 — Product / DX**

- [ ] Automate `database.types.ts` from Supabase CLI when project is linked (`supabase gen types`).
- [ ] CI workflow: lint, `tsc`, `vitest`, `build` on PRs.
- [ ] Optional: admin tooling, billing, richer RBAC (beyond OWNER/ADMIN/MEMBER).

**P3 — Cleanup**

- [ ] Trim generic `README.md` boilerplate if you want a single public-facing doc; keep this handoff updated.

---

## 10. Contacts & ownership

- **Primary code owners**: assign in your org’s README or internal wiki.
- **Twilio / Supabase projects**: document project refs, webhook URLs, and which env is staging vs prod.

---

## 11. Quick file index

| Topic | Path |
|--------|------|
| Middleware / env gate | `proxy.ts`, `lib/env/deployment.ts` |
| Supabase clients | `lib/supabase/admin.ts`, `server.ts`, `browser.ts`, `config.ts` |
| Org membership | `lib/auth/require-org-member.ts`, `org-membership.ts` |
| Auth session (cookies, self-heal, dev impersonation) | `lib/auth/session.ts` |
| Campaign worker route | `app/api/worker/campaign-send-jobs/route.ts` |
| Twilio inbound | `app/api/webhooks/twilio/sms/route.ts`, `lib/inbox/twilio-sms-webhook.ts` |
| SQL snapshot | `supabase/sql/textreach_public_schema.sql` |

---

*Update this document when major architecture, env, or deployment assumptions change.*
