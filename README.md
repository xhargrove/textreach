This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## TextReach (this repo)

Multi-tenant SMS workspace: **contacts**, **CSV import**, **campaigns** (queue-backed outbound sends), **inbox** (Twilio inbound), org-scoped APIs under `/api/organizations/:organizationId/…`.

- **Auth**: Supabase Auth is wired. Use `/auth/sign-up` to create a user + first org and `/auth/sign-in` for existing users. Org APIs still enforce membership via `requireOrganizationMember`.
- **Campaign sends**: Launch creates a `CampaignSendJob`; the launch route schedules processing with Next.js `after()`. Optional: `POST /api/worker/campaign-send-jobs` + `CAMPAIGN_SEND_WORKER_SECRET` for cron or extra throughput.
- **Twilio**: Set account/token, webhook base URL for signature validation, and configure the inbound webhook URL documented in `.env.example`. In the app, use **Dashboard → SMS settings** (`/dashboard/<orgId>/settings/messaging`) to set a Messaging Service SID (MG…) and/or default sending number.

Copy `.env.example` to `.env` (set Supabase URL, publishable key, and service role key), apply the SQL schema in `supabase/sql/textreach_public_schema.sql` to your Supabase project (SQL Editor), then `npm run dev`. Create an account at `/auth/sign-up`, then navigate to `/dashboard/<organizationId>/contacts`.

### Production deploy (checklist)

1. **Env**: `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`), optional `TWILIO_WEBHOOK_BASE_URL` for stable inbound signature validation.
2. **Database**: run migrations against prod (`npm run db:migrate` / `prisma migrate deploy`) so schema matches `supabase/sql/textreach_public_schema.sql`.
3. **Campaign worker**: set `CAMPAIGN_SEND_WORKER_SECRET` for manual/authenticated POST; on **Vercel**, add `CRON_SECRET` (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`). Repo includes `vercel.json` cron every 2 minutes—adjust schedule if needed.
4. **Twilio**: set the phone number webhook to `https://<your-domain>/api/webhooks/twilio/sms`.
5. **Smoke test**: sign in, configure org messaging/sending number, send a test campaign, confirm worker runs and inbound replies appear in inbox.

**Engineering handoff** (architecture, tenancy, env, backlog for a tech team): [`docs/HANDOFF.md`](docs/HANDOFF.md).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

Link the repo and deploy; finish the **Production deploy** checklist above. See [Next.js on Vercel](https://nextjs.org/docs/app/building-your-application/deploying).
