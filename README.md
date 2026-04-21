This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## TextReach (this repo)

Multi-tenant SMS workspace: **contacts**, **CSV import**, **campaigns** (queue-backed outbound sends), **inbox** (Twilio inbound), org-scoped APIs under `/api/organizations/:organizationId/…`.

- **Auth**: Supabase Auth is wired. Use `/auth/sign-up` to create a user + first org and `/auth/sign-in` for existing users. Org APIs still enforce membership via `requireOrganizationMember`.
- **Campaign sends**: Launch creates a `CampaignSendJob`; the launch route schedules processing with Next.js `after()`. Optional: `POST /api/worker/campaign-send-jobs` + `CAMPAIGN_SEND_WORKER_SECRET` for cron or extra throughput.
- **Twilio**: Set account/token, webhook base URL for signature validation, and configure the inbound webhook URL documented in `.env.example`.

Copy `.env.example` to `.env` (set Supabase URL, publishable key, and service role key), apply the SQL schema in `supabase/sql/textreach_public_schema.sql` to your Supabase project (SQL Editor), then `npm run dev`. Create an account at `/auth/sign-up`, then navigate to `/dashboard/<organizationId>/contacts`.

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

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
