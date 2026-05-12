# TextReach — staging smoke test checklist

Use this on a **staging** deployment (real HTTPS, staging Supabase project, Twilio test/sandbox numbers as appropriate). Record **pass/fail**, timestamps, and notes per step.

**Prerequisites**

- Staging app URL: `https://________________`
- `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `TWILIO_*` set on staging.
- DB schema applied (`prisma migrate deploy` / SQL snapshot aligned).
- Twilio **Messaging Service** or **phone number** owned by the same Twilio account as `TWILIO_ACCOUNT_SID`.
- Inbound webhook on the Twilio number: `https://<staging-host>/api/webhooks/twilio/sms` (POST).
- Optional but recommended: `TWILIO_WEBHOOK_BASE_URL=https://<staging-host>` (stable signature URL).
- Campaign worker: `CAMPAIGN_SEND_WORKER_SECRET` and/or `CRON_SECRET` set; cron or manual worker invocation available.

---

## 1. Signup & session

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 1.1 | Open `/auth/sign-up` | Form loads; no console/network errors on first paint | 5xx, blank page, CSP errors |
| 1.2 | Submit **new** email + password + name + org name | Redirect toward dashboard or sign-in with success path; user can sign in | `409` / “email exists”, `400` validation, stuck on form |
| 1.3 | Open `/auth/sign-in`, sign in | Session established; `/dashboard` reachable without redirect to sign-in | Infinite redirect, `401` on APIs, “Authentication required” on org routes |

**Verify in Supabase (optional):** Auth user exists; app `User` row with `supabaseAuthUserId` set.

---

## 2. Org creation & membership

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 2.1 | After signup, land on `/dashboard` | See org identifier or link to org dashboard | Empty dashboard with no org, 500 |
| 2.2 | Note **organization id** from URL or header (e.g. `/dashboard/<organizationId>/…`) | Non-empty cuid-like id | Cannot determine org id |
| 2.3 | Hit `/dashboard/<organizationId>/contacts` | Contacts UI loads (may be empty) | `403` / forbidden / redirect “not a member” |

**Failure signals:** `403` from `requireOrganizationMember`; redirect away from org routes.

---

## 3. SMS settings (org profile)

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 3.1 | Open `/dashboard/<organizationId>/settings/messaging` | Page loads; Messaging Service + phone sections visible | 404, 403, 500 |
| 3.2 | **Either** save a valid **Messaging Service SID** (`MG` + 32 hex) **or** skip if using numbers only | Success banner / no validation error on save | `400` “Must be a Twilio Messaging Service SID”, save fails |
| 3.3 | Add a **sending number**: E.164 matching Twilio (e.g. `+1…`), Save | Row appears in table; optional “default” | `409` duplicate E.164, `400` invalid phone, generic 500 |

---

## 4. Twilio sender configuration (cross-check)

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 4.1 | In **Twilio Console**, open the number or Messaging Service used for staging | Sender is active; if using Messaging Service, desired number is in the sender pool | Number suspended, wrong account |
| 4.2 | Ensure staging webhook URL on that number matches `https://<staging>/api/webhooks/twilio/sms` | Webhook method POST | Wrong URL, GET-only custom handler |
| 4.3 | Call `GET /api/organizations/<organizationId>/messaging/readiness` (authenticated) | `ready: true` when Twilio env + sender config OK | `ready: false` with reasons (SID/default/sender/env); `401`/`403` |

**Failure signals:** Readiness lists `TWILIO_*` missing; “Set a default sending phone…” / MG messaging; selected phone “not found”.

---

## 5. Contact import

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 5.1 | Open `/dashboard/<organizationId>/contacts/import` | Import UI loads | 404 / 403 |
| 5.2 | Upload a **small CSV** with valid phone column (per UI hints) through preview → execute | Preview shows row count; execute creates contacts | Preview error, execute `400`, timeout |
| 5.3 | Open `/dashboard/<organizationId>/contacts` | New contact(s) visible; phone **ACTIVE** | Empty list after success toast, wrong org |

**Failure signals:** Import API errors in network tab; duplicates skipped messaging if expected rows missing.

---

## 6. Campaign draft

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 6.1 | Open `/dashboard/<organizationId>/campaigns/new` | Composer loads | 404 / 403 |
| 6.2 | Fill **body**, pick **≥1** list/tag/segment, optional sender | No amber readiness **or** readiness cleared after fixing sender/settings | “Choose at least one list…” blocking send |
| 6.3 | **Save draft** | Success message; URL may become `/dashboard/<organizationId>/campaigns/<campaignId>` | `409`/`400` from API, error toast |
| 6.4 | **Estimate recipients** | Positive count matching audience rules | `400` empty audience, count `0` when data expected |

---

## 7. Campaign launch

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 7.1 | From composer, **Send campaign** (confirm dialog) | Redirect to campaign detail or messages view; status moves off pure draft toward **SENDING**/job created | Stuck on composer; `400` readiness; `409` conflict |
| 7.2 | Open `/dashboard/<organizationId>/campaigns/<campaignId>` | Campaign shows **SENDING** or **SENT** (or failed with explicit reason) | Permanently **DRAFT** after “send”, unclear error |

**Failure signals:** Campaign **`FAILED`** with `lastError` mentioning messaging/Twilio; launch returns success but no `CampaignSendJob` activity (check DB or send-job API).

---

## 8. Worker processing

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 8.1 | Within 1–3 minutes of launch (or immediately), invoke worker: **POST** `https://<staging>/api/worker/campaign-send-jobs` with `Authorization: Bearer <CAMPAIGN_SEND_WORKER_SECRET>` OR rely on **Vercel cron GET** with `CRON_SECRET` | **200** JSON with `data.processed` ≥ 0; pending jobs drain over repeated calls | **401**/`403` auth, **503** worker not configured, **500** |
| 8.2 | Poll `GET /api/organizations/<organizationId>/campaigns/<campaignId>/send-job` | Job status progresses **PENDING** → **RUNNING** → **COMPLETED** (or FAILED with message) | Job stuck **PENDING** forever |

**Failure signals:** Logs `campaign_send_worker_unauthorized`; Twilio errors in worker logs; job **FAILED** with `lastError`.

---

## 9. Outbound SMS

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 9.1 | Use a **handset** that is a campaign recipient | SMS received; body matches campaign (allow Twilio prepend/footer) | No SMS after worker **COMPLETED** + reasonable wait |
| 9.2 | Twilio Console → **Monitor → Logs → Messaging** | Message shows **delivered** or queued then delivered | Errors 216xx, 300xx, geo/carrier blocks |

**Failure signals:** Campaign messages stuck **PENDING**; Twilio debugger shows REST failure; wrong From number (not owned by account).

---

## 10. Inbound reply webhook

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 10.1 | Reply **SMS** from test handset **to** the Twilio staging number | HTTP **200** from `/api/webhooks/twilio/sms` in Twilio request inspector | **403** (signature), **503** missing `TWILIO_AUTH_TOKEN`, **400** bad body |
| 10.2 | Twilio webhook request shows **valid** signature when using `TWILIO_WEBHOOK_BASE_URL` | Signature validates | Twilio retries 403; logs “invalid or missing Twilio signature” |

**Failure signals:** **503** “ambiguous routing” / org mapping in app logs; duplicate `SendingPhoneNumber` errors for same E.164.

---

## 11. Dashboard inbox visibility

| Step | Action | Expected outcome | Failure signals |
|------|--------|------------------|-----------------|
| 11.1 | Open `/dashboard/<organizationId>/inbox` | Conversation list loads; thread for replying number appears | Empty when webhook succeeded (investigate org/number mapping) |
| 11.2 | Open thread `/dashboard/<organizationId>/inbox/<conversationId>` | **Inbound** message visible with correct body snippet | 404 conversation, missing inbound bubble |
| 11.3 | (Optional) Send reply from UI if implemented | Outbound appears in thread | Reply API errors |

**Failure signals:** Inbox empty while Twilio shows 200 to webhook; wrong org — user not seeing tenant’s conversations.

---

## Runbook — expected log events & database states

Use alongside sections **1–11**: after each major step, optionally confirm **logs** (no message bodies) and **DB** rows in Supabase SQL Editor or Prisma Studio (`DATABASE_URL`).

| Step | User action | Expected HTTP | Expected log `event` (examples) | Expected DB / UI |
|------|-------------|---------------|----------------------------------|------------------|
| Signup | Submit `/auth/sign-up` | `200` / redirect | (none required); registration may log rate-limit only if enabled | New rows: `User`, `Organization`, `Membership`; Auth user in Supabase Auth |
| Login | `/auth/sign-in` | `200` | — | Session cookie present |
| Org access | Open `/dashboard/<orgId>/contacts` | `200` | — | Dashboard header shows org **name** + id |
| Messaging settings | Save MG SID or add sending number | `200` | `messaging_*` only on failure paths | `OrganizationMessagingProfile`, `SendingPhoneNumber` rows |
| Twilio webhook | Inbound SMS to configured number | Twilio sees **`200`** | Success path: `twilio_inbound_persist_ok` (no `Body` in log); signature fail: `twilio_inbound_signature_invalid`; ambiguous route: `twilio_inbound_route_ambiguous`; HTTP summary: `twilio_webhook_http_4xx` / `twilio_webhook_http_5xx` | New `SmsConversation` / `SmsConversationMessage` |
| Campaign launch | Send campaign from UI | `200` | Post-launch: `campaign_send_after_launch_drain` or `campaign_send_after_launch_drain_failed` on error | `Campaign.status` → **SENDING**; `CampaignSendJob` **PENDING**/**RUNNING** |
| Worker drain | Cron GET or manual POST worker | `200` JSON | `campaign_worker_batch_http_ok` with `processed` ≥ `0` | `CampaignSendJob` → **COMPLETED** or **FAILED** + `lastError` |
| Outbound SMS | Handset receives SMS | — | On failure: `messaging_twilio_outbound_error`, `campaign_send_recipient_failed` | `CampaignMessage.status` **SENT** / **FAILED** |
| Inbound reply | Reply from handset | Twilio **`200`** | Same webhook events as row above | Thread shows inbound in dashboard |
| Inbox UI | Open inbox + thread | `200` | — | List + messages match DB |

**Monitor reference:** [`docs/OBSERVABILITY.md`](OBSERVABILITY.md)

---

## 12. Sign-off

| Check | Pass? |
|-------|-------|
| All sections above completed without blocking failures | ☐ |
| Twilio debugger + app logs reviewed for errors | ☐ |
| Rollback plan documented if staging blocks prod promotion | ☐ |

---

**Related:** Architecture and env details — [`docs/HANDOFF.md`](HANDOFF.md). **Filled staging evidence:** [`docs/STAGING_EXECUTION_RECORD.md`](STAGING_EXECUTION_RECORD.md).
