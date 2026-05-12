# TextReach — launch execution checklist

Owner-ready tasks derived from production NO-GO gates. **Do not mark production GO** until every **Staging verification** row is **Done** with evidence attached (ticket link, log screenshot redacted, or run record).

**Rollback (general):** Disable Vercel Cron or revoke `CRON_SECRET`; revert deployment to previous stable preview/production; Twilio webhook → maintenance TwiML or previous URL only after traffic drain—document org-specific rollback in your incident tracker.

Legend: **☐** not started · **◐** in progress · **☑** done

---

## 1. Quality gates (CI / artifact)

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | Merge only after CI green: lint, `tsc`, Vitest, build | Eng | PR checks link | Revert PR |
| ☐ | `npm run db:schema:check` passes on release branch | Eng | CI or manual log | Schema drift blocks ship |

---

## 2. Environment & secrets (hosting)

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | `NEXT_PUBLIC_SUPABASE_*` + `SUPABASE_SERVICE_ROLE_KEY` set; prod boot does not throw `textreach_env_fatal` | Eng/Ops | First-request log OK | Restore env snapshot |
| ☐ | `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` set | Eng/Ops | No recurring `textreach_production_twilio_missing` after deploy | Disable SMS features |
| ☐ | `TWILIO_WEBHOOK_BASE_URL=https://<public-host>` matches Twilio console webhook origin | Eng/Ops | Twilio debugger: signature valid | Revert URL + env |
| ☐ | `CRON_SECRET` set; matches Vercel Cron `Authorization` | Eng/Ops | Vercel env screenshot (secret masked) | Rotate secret + pause cron |
| ☐ | Optional `CAMPAIGN_SEND_WORKER_SECRET` for POST-only triggers | Eng/Ops | Stored in secrets manager | Rotate if leaked |

**Log events to spot misconfig (startup):** `textreach_env_fatal`, `textreach_production_twilio_missing`, `textreach_production_twilio_webhook_base_missing`, `textreach_production_worker_secrets_missing`

---

## 3. Database

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | `prisma migrate deploy` (or equivalent) applied to prod | Eng | Migration history / Supabase migration table | Run down migration plan if exists |
| ☐ | SQL snapshot aligned per [`docs/SCHEMA_SYNC.md`](SCHEMA_SYNC.md) | Eng | `db:schema:check` output | — |

---

## 4. Twilio (HTTPS webhook)

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | Phone / Messaging Service webhook = `https://<host>/api/webhooks/twilio/sms` POST | Eng/Ops | Twilio console export / screenshot | Point webhook to safe stub |
| ☐ | Inbound test returns **200**; no sustained **403** signature failures | Eng/Ops | Twilio request inspector | Fix `TWILIO_WEBHOOK_BASE_URL` |

**Monitor:** [`docs/OBSERVABILITY.md`](OBSERVABILITY.md) — `twilio_webhook_http_4xx`, `twilio_webhook_http_5xx`, `twilio_inbound_signature_invalid`

---

## 5. Campaign worker & cron

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | Vercel Cron hits `GET /api/worker/campaign-send-jobs` per `vercel.json` | Eng/Ops | Vercel cron execution logs | Pause cron |
| ☐ | Successful batches emit `campaign_worker_batch_http_ok` regularly | Eng/Ops | Log drain query (see OBSERVABILITY) | Fix auth / route |
| ☐ | Launch + worker drains test job to **COMPLETED** | Eng | Staging record / DB row | See [`docs/STAGING_SMOKE_TEST_CHECKLIST.md`](STAGING_SMOKE_TEST_CHECKLIST.md) |

**Monitor:** `campaign_send_worker_secret_missing`, `campaign_send_worker_unauthorized`, absence of `campaign_worker_batch_http_ok` (see OBSERVABILITY)

---

## 6. Observability & alerting

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | Log drain connected (Vercel → Datadog / etc.) | Ops | Integration screenshot | — |
| ☐ | Alerts wired per [`docs/OBSERVABILITY.md`](OBSERVABILITY.md) monitor specs | Ops | Alert definitions export (no secrets) | Disable noisy alerts |

---

## 7. Staging verification (mandatory for GO)

**Human / operator only:** Coding agents and CI **cannot** complete this section (no HTTPS staging, Supabase, Twilio, or handset access). After **you** run the pass on staging, fill **[`docs/STAGING_EXECUTION_RECORD.md`](STAGING_EXECUTION_RECORD.md)** and mark the row below **☑**.

Execute **[`docs/STAGING_SMOKE_TEST_CHECKLIST.md`](STAGING_SMOKE_TEST_CHECKLIST.md)** (all sections + **Runbook**: expected logs & DB states).

**Record evidence in:** **[`docs/STAGING_EXECUTION_RECORD.md`](STAGING_EXECUTION_RECORD.md)** — per-step screenshots/links, DB checks, structured log `event` lines (redacted), Twilio Debugger refs. Include steps **1–12** (signup through inbox reply UI) per that template.

| ☑ | Task | Owner | Evidence required | Rollback note |
|---|------|-------|-------------------|---------------|
| ☐ | Full smoke path + **12-step execution record** completed | Eng/Ops | [`STAGING_EXECUTION_RECORD.md`](STAGING_EXECUTION_RECORD.md) filled + final signoff | Block prod promotion |

---

## 8. Post-launch (first 24h)

| ☑ | Task | Owner | Evidence required |
|---|------|-------|-------------------|
| ☐ | Dashboard: worker 401/503 rate, webhook 5xx rate | Ops | Monitor screenshots |
| ☐ | `campaign_send_recipient_failed` spike review | Eng | Top error codes (sanitized) |

---

## Production verdict

| Status | Condition |
|--------|------------|
| **NO-GO** | Any staging verification failed; Twilio/cron not proven; no alerts |
| **GO** | All sections **☑** with evidence; on-call knows rollback |

**Note:** Codebase GO ≠ production GO. This checklist requires **live** HTTPS verification.
