# Supabase client usage audit

This document classifies every production use of **`getSupabaseAdminClient()`** (service role, bypasses RLS) and **`getSupabaseServerClient()`** (publishable key + user cookies; RLS applies when enabled).

**Schema reference:** `supabase/sql/textreach_public_schema.sql` defines tenant tables but **does not enable row-level security (RLS)** or `GRANT` rules in-repo. The app therefore relies on **service role + application checks** (`requireOrganizationMember`, worker secrets, webhook validation) for tenancy—not on Postgres policies.

**Implication:** Refactoring org-scoped reads/writes to `getSupabaseServerClient()` is only low-risk once **RLS policies** (or narrow `security definer` RPCs) constrain what the `authenticated` role can see. Until then, switching tenant queries to the server client either fails at runtime (no privilege) or can become **unsafe** if broad `GRANT`s expose entire tables to any logged-in user via the REST API.

**Follow-up:** phased RLS rollout (policies, migration order, tests) — [`RLS_MIGRATION_PLAN.md`](./RLS_MIGRATION_PLAN.md). Draft Phase 0 SQL (not applied): [`migrations_draft/rls_phase0_user_org_membership.sql`](./migrations_draft/rls_phase0_user_org_membership.sql). **`verifyOrgMembership` / server client:** [`MEMBERSHIP_SERVER_CLIENT.md`](./MEMBERSHIP_SERVER_CLIENT.md).

---

## `getSupabaseServerClient()` — production

| Location | Classification | Notes |
|----------|----------------|--------|
| `lib/auth/session.ts` | **User-scoped (correct)** | Uses cookie session client for `auth.getUser()` / `auth.getSession()` only. App `User` row resolution and self-heal **still use admin** (see below). |

No other production modules call `getSupabaseServerClient()` today.

---

## `getSupabaseAdminClient()` — by module

Legend:

- **Service-role required** — Must stay on admin: no user JWT, needs Auth Admin API, background/worker execution, or intentional bypass of RLS.
- **User-scoped candidate (after RLS)** — Runs in a user session context (or right after org membership is verified); could move to `getSupabaseServerClient()` **once** policies restrict rows to that user/org.
- **Unsafe** — Anti-pattern (e.g. admin client in browser). **None found.**

| Module | Classification | Notes |
|--------|----------------|--------|
| `lib/auth/session.ts` | **Service-role required** | Select/insert on `User` by `supabaseAuthUserId` / email; self-heal insert. Needs privileges JWT users do not have today. |
| `lib/auth/org-membership.ts` | **User-scoped candidate (after RLS)** | Membership lookup for `requireOrganizationMember`. Today **service-role required** without membership-scoped RLS. |
| `app/dashboard/page.tsx` | **User-scoped candidate (after RLS)** | Loads first `Membership` for redirect. Filtered by session `userId` in code; DB layer still admin. |
| `app/api/organizations/.../lists/route.ts` | **User-scoped candidate (after RLS)** | Direct `List` select after membership check. |
| `app/api/organizations/.../tags/route.ts` | **User-scoped candidate (after RLS)** | Direct `Tag` select after membership check. |
| `app/api/auth/register/route.ts` | **Service-role required** | `auth.admin.createUser`, inserts `User` / `Organization` / `Membership`, slug uniqueness. |
| `lib/messaging/messaging-readiness.ts` | **User-scoped candidate (after RLS)** | Reads `OrganizationMessagingProfile` / `SendingPhoneNumber` after org API auth. |
| `lib/messaging/messaging-service.ts` | **Mixed** | Org messaging reads/writes: **candidate after RLS**. Twilio sends use secrets regardless of client choice. |
| `lib/inbox/sms-inbox-service.ts` | **User-scoped candidate (after RLS)** | Conversation/message CRUD after route membership checks. |
| `lib/contacts/contact-repository.ts` | **User-scoped candidate (after RLS)** | All contact/list/tag graph access used from org APIs. |
| `lib/contacts/contact-import-service.ts` | **User-scoped candidate (after RLS)** | CSV import after membership. |
| `lib/segments/segment-service.ts` | **User-scoped candidate (after RLS)** | Segment CRUD and membership listing. |
| `lib/campaigns/campaign-service.ts` | **User-scoped candidate (after RLS)** | Campaign CRUD, previews, reconcile from org APIs. |
| `lib/campaigns/resolve-recipients.ts` | **Service-role required** | Recipient resolution for sends; called from launch/worker paths without per-request user JWT semantics. |
| `lib/campaigns/campaign-launch-execution.ts` | **Service-role required** | Launch-side execution (large writes, job scheduling). Same process as user sometimes, but operation is privileged pipeline work. |
| `lib/campaigns/campaign-recipient-send.ts` | **Service-role required** | Sending pipeline / Twilio side effects. |
| `lib/campaigns/campaign-send-job-service.ts` | **Service-role required** | Worker/cron job claiming, batch sends, job status—no browser session. |

---

## Remaining service-role usage (summary)

Keep **`getSupabaseAdminClient()`** for:

1. **Auth Admin API** — `register` route (`auth.admin.createUser`).
2. **Session bridge** — Mapping Supabase Auth users to app `User` rows + self-heal insert (`session.ts`).
3. **Background / worker paths** — Campaign send jobs, recipient resolution, launch execution segments that must run with stable privileges without relying on a specific user cookie.
4. **Tenancy without RLS** — All org-scoped repositories and services listed as **user-scoped candidate** above: they **remain on service role** until RLS (or equivalent) allows safe use of the server client.

---

## Follow-up: enabling user-scoped server client

1. Add **RLS** on tenant tables (`Membership`, `Contact`, `Campaign`, …) with policies tying `auth.uid()` to `User.supabaseAuthUserId` and org membership.
2. Grant **`authenticated`** only what policies allow (avoid blanket `SELECT` on multi-tenant tables without RLS).
3. Migrate **high-read, low-blast-radius** paths first (e.g. membership check, list/tag GET) under tests.
4. Leave **workers**, **webhooks**, and **Auth admin** on service role permanently unless replaced by dedicated DB roles or Edge functions with least privilege.
