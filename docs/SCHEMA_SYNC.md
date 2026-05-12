# Database schema: source of truth & drift prevention

TextReach keeps **three artifacts** in sync with Postgres:

| Artifact | Role |
|----------|------|
| `prisma/schema.prisma` | Human-editable model + Prisma Migrate authoring |
| `prisma/migrations/*.sql` | Ordered migration history (what `prisma migrate deploy` applies) |
| `supabase/sql/textreach_public_schema.sql` | **Full DDL snapshot** for hosted Supabase (SQL Editor, greenfield bootstrap, diff review) |
| `lib/supabase/database.types.ts` | TypeScript `Database` type for `@supabase/supabase-js` |

## Source of truth (how to think about it)

- **Deployed shape:** Whatever Postgres actually runs (Supabase project or other host) is the runtime truth.
- **Repo contract:** `supabase/sql/textreach_public_schema.sql` should describe that shape **end-to-end** (tables, enums, FKs, indexes), including constructs Prisma cannot express (e.g. partial unique indexes).
- **Prisma** is the usual **authoring** path: edit `schema.prisma`, run migrations, then **reconcile the SQL snapshot** so operators applying SQL-only workflows stay aligned.

If you change production **only** via Supabase SQL Editor, update `textreach_public_schema.sql` and backfill `prisma/schema.prisma` + a migration (or baseline) so history does not lie.

## Drift found (2026-05) and fixed

- **Partial unique index** `CampaignSendJob_active_campaign_unique` existed in `prisma/migrations/20260422120000_campaign_send_job/migration.sql` but was **missing** from `supabase/sql/textreach_public_schema.sql`. It is now included so the snapshot matches migrations.

## Repeatable commands

```bash
# Validate Prisma schema (wired as npm script)
npm run db:schema:validate

# Confirm SQL snapshot still carries migration-only constructs
npm run db:schema:check

# After editing prisma/schema.prisma
npx prisma migrate dev --name describe_your_change

# Regenerate Prisma Client (also runs on postinstall / build)
npm run db:generate
```

Optional — regenerate TS types from Supabase instead of hand-editing:

```bash
supabase gen types typescript --project-id <ref> > lib/supabase/database.types.ts
# or --local when using Supabase CLI stack
```

## Checklist — every schema change

1. [ ] Edit `prisma/schema.prisma` (or plan raw SQL if Prisma cannot model it).
2. [ ] Run `npx prisma migrate dev --name …` (adds `prisma/migrations/…/migration.sql`).
3. [ ] If you used **raw SQL** in the migration (partial indexes, triggers, policies), add a comment on the Prisma model pointing to the migration + snapshot (see `CampaignSendJob`).
4. [ ] Update `supabase/sql/textreach_public_schema.sql` so it matches the **resulting** database (merge new DDL; keep indexes/FKs consistent).
5. [ ] Update `lib/supabase/database.types.ts` (`Tables`, `Enums`, `Relationships`) or regenerate via Supabase CLI.
6. [ ] Run `npm run db:schema:check`, `npm run test`, and `npm run build` (or CI equivalent).

## Prisma vs snapshot limitations

- **Partial / filtered indexes** (e.g. `WHERE status IN ('PENDING','RUNNING')`) are not first-class in `schema.prisma`; they live in SQL migrations + `textreach_public_schema.sql` and should be documented on the model.
- **RLS policies** are not in this repo’s Prisma schema; manage in Supabase and document separately if they affect the app.
