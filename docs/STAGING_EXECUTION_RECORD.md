# Staging execution record (operator-filled)

**This file is the canonical signoff artifact** for the pass described in:

- [`STAGING_SMOKE_TEST_CHECKLIST.md`](STAGING_SMOKE_TEST_CHECKLIST.md)
- [`LAUNCH_EXECUTION_CHECKLIST.md`](LAUNCH_EXECUTION_CHECKLIST.md)

**Automation note:** A coding agent **cannot** execute this pass (no access to your HTTPS host, Supabase project, Twilio account, handset, or Twilio Debugger). A human operator runs staging, pastes evidence links, and updates status below.

---

## Environment (fill before starting)

| Field | Value |
|-------|--------|
| Staging base URL (HTTPS) | `https://________________` |
| `TWILIO_WEBHOOK_BASE_URL` on staging | `https://________________` |
| Twilio webhook configured to | `https://<staging-host>/api/webhooks/twilio/sms` (POST) |
| Execution date / TZ | |
| Operator(s) | |
| Supabase project ref (staging) | |
| Twilio account / subaccount (label only) | |

---

## End-to-end steps (12 + checklist sections)

For each step: **☐** not run · **☑** pass · **☒** fail (see §Failures).

**Evidence:** Store screenshots in your secure drive; paste **links** only (no secrets in repo).  
**Logs:** Query your log drain for JSON lines; paste **redacted** excerpts or monitor screenshot links.  
**Twilio:** Debugger / Messaging logs — paste **Request SID** or URL (no auth tokens).

### 1. Signup

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `auth.users` row; `User` with `supabaseAuthUserId`; `Organization`; `Membership` |
| Sample SQL checks | `select id, email from "User" order by "createdAt" desc limit 3;` |
| Log events (optional) | `auth_register` with `outcome:success` on happy path |
| Notes | |

### 2. Login

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected | Session cookie; `/dashboard` reachable |
| Notes | |

### 3. Organization creation

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `Organization`, `Membership` for signing-in user |
| Expected UI | Dashboard shows **org name** + id in header |
| Notes | |

### 4. Contacts import

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | New `Contact` rows for staging org |
| Log events (if failures) | Import route errors (no bodies in prod logs for CSV content — confirm) |
| Notes | |

### 5. Messaging settings

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `OrganizationMessagingProfile` and/or `SendingPhoneNumber` |
| API check | `GET .../messaging/readiness` → `ready: true` when configured |
| Notes | |

### 6. Campaign draft

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `Campaign` **DRAFT** with body + audience refs |
| Notes | |

### 7. Campaign launch

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `Campaign` → **SENDING** (or terminal per flow); `CampaignSendJob` row(s) |
| Log events | `campaign_send_after_launch_drain` or `campaign_send_after_launch_drain_failed` |
| Notes | |

### 8. Worker queue drain

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | Cron dashboard +/or manual `POST` worker |
| Expected HTTP | `200` + JSON `data.processed` |
| Log events | `campaign_worker_batch_http_ok` with `processed`, `trigger` |
| Expected DB | `CampaignSendJob` → **COMPLETED** or **FAILED** + `lastError` |
| Notes | |

### 9. Outbound SMS delivery

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | Handset screenshot / Twilio Messaging log |
| Twilio debugger | Request SID / status **delivered** (or queued→delivered) |
| Expected DB | `CampaignMessage` **SENT** (or **FAILED** + diagnose) |
| Log events (failures) | `messaging_twilio_outbound_error`, `campaign_send_recipient_failed` |
| Notes | |

### 10. Inbound SMS reply

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Twilio debugger | Inbound POST **HTTP 200** to `/api/webhooks/twilio/sms` |
| Log events | `twilio_inbound_persist_ok` (no `Body` in logs); avoid sustained `twilio_inbound_signature_invalid` |
| Failure signals | `twilio_webhook_http_4xx`, `twilio_webhook_http_5xx`, `twilio_inbound_route_ambiguous` |
| Notes | |

### 11. Inbox thread visibility

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected DB | `SmsConversation`, `SmsConversationMessage` **INBOUND** |
| Notes | |

### 12. Reply from inbox UI

| Item | Record |
|------|--------|
| Status | ☐ / ☑ / ☒ |
| Evidence link | |
| Expected | Outbound bubble / Twilio log for reply |
| Log events | Outbound path may emit `messaging_twilio_outbound_error` on failure |
| Notes | |

---

## Failures & remediation log

| Step # | Symptom | Root cause | Fix (PR / config) | Regression test added? | Re-run ☑ |
|--------|---------|------------|-------------------|-------------------------|----------|
| | | | | ☐ | ☐ |

---

## Final staging signoff summary

**Overall:** ☐ **PASS** · ☐ **FAIL** (block production promotion)

**Completed by:** _________________ **Date:** _________________

**Summary (3–5 sentences):**

-

**Production recommendation:** ☐ **GO** · ☐ **NO-GO**

**Links:**

- Launch checklist §7: updated ☐
- [`PRODUCTION_READINESS_AUDIT.md`](PRODUCTION_READINESS_AUDIT.md): updated ☐
