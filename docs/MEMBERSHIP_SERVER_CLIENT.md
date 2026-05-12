# Membership checks vs `getSupabaseServerClient()`

## Question

Can `verifyOrgMembership` or dashboard membership reads move from **`getSupabaseAdminClient()`** to **`getSupabaseServerClient()`** (publishable key + user JWT)?

## Answer today: **not safe to switch without Phase 0 RLS applied and verified**

### Reasons

1. **No RLS on app tables in production** — `authenticated` role via PostgREST would rely on database grants only. Without policies, reads may **fail open or closed** depending on Supabase defaults; neither is an acceptable substitute for explicit RLS.

2. **JWT identity is Supabase Auth `sub`, not `User.id`** — policies must join `"User"."supabaseAuthUserId" = auth.uid()::text`. That linkage is exactly what the draft policies in [`docs/migrations_draft/rls_phase0_user_org_membership.sql`](migrations_draft/rls_phase0_user_org_membership.sql) encode.

3. **`verifyOrgMembership` is security-critical** — it gates dashboard shell access (`app/dashboard/[organizationId]/layout.tsx`). A regression here is account-wide. Keeping **service role + explicit query** after app-layer session resolution preserves behavior until RLS is proven in staging.

4. **Tests** — Vitest does not run Postgres RLS today. Proof requires **staging integration** (two Supabase sessions, two orgs) after policies exist.

## After Phase 0 RLS is applied (future)

**Optional narrow refactor:**

- Replace `verifyOrgMembership` implementation with:

  ```ts
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("Membership")
    .select("userId")
    .eq("organizationId", organizationId)
    .maybeSingle();
  ```

  With Phase 0 policies, the user only sees their own membership rows, so an empty result means “not a member.”

- **Do not** remove `requireOrganizationMember` from org APIs until a later phase moves those queries off service role.

## Two-org isolation tests (when RLS + refactor land)

1. User **A** session: `select` / dashboard `/dashboard/orgA/...` → **200** when member.
2. User **A** session: `/dashboard/orgB/...` where **not** member → redirect / **403** from APIs.
3. Same checks for User **B** swapped orgs.

Track in staging QA; optionally add E2E later — not substituted by unit mocks alone.
