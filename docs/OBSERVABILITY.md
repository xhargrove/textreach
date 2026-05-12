# Observability & alerting (production logs)

TextReach emits **single-line JSON** logs on `stdout` / `stderr` suitable for Vercel Log Drains, Datadog, CloudWatch, Elasticsearch, etc.

## Log envelope

Most production logs include:

- `service` — `"textreach"`
- `severity` — `info` | `warn` | `error` | `alert`
- `event` — stable string (filter here for monitors)

Twilio inbound detail logs (`twilio_inbound_*`) are JSON lines with **`event`** but may omit `service`/`severity`; include them in the same monitors by matching `"event":"twilio_inbound_..."`.

**Never index or alert on:** SMS `Body`, raw campaign copy, `TWILIO_AUTH_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, full E.164, or full Twilio/Messaging SIDs. Examples below use **only** `event`, `severity`, `httpStatus`, `processed`, **suffix** IDs (`lastJobIdSuffix`), `messageSidPrefix`.

---

## Shared helpers

- **`lib/observability/production-log.ts`** — `ProductionLogEvents`, `logProductionInfo|Warn|Error|Alert`, `shortIdForLog`, `truncateForLog`.
- **`lib/inbox/twilio-inbound-log.ts`** — `TwilioInboundLogEvents` for inbound pipeline (no message body).

---

## Monitor specs (actionable)

Use your platform’s JSON parsing. Patterns assume **one JSON object per log line**.

### 1. `campaign_send_worker_secret_missing`

| Field | Rule |
|-------|------|
| Meaning | Worker route returned **503** — neither worker secret configured |
| Alert | Count ≥ **1** in 5m after deploy **or** sustained occurrences |
| Safe query example | `service:textreach AND event:campaign_send_worker_secret_missing` |
| Vercel / grep | `"event":"campaign_send_worker_secret_missing"` |

### 2. `campaign_send_worker_unauthorized`

| Field | Rule |
|-------|------|
| Meaning | **401** — bad or missing `Authorization: Bearer` on worker |
| Alert | Spike vs baseline (possible credential scan or misconfigured cron) |
| Safe query example | `service:textreach AND event:campaign_send_worker_unauthorized` |
| Vercel / grep | `"event":"campaign_send_worker_unauthorized"` |

### 3. Absence of `campaign_worker_batch_http_ok`

| Field | Rule |
|-------|------|
| Meaning | Successful worker batch not logged — cron may be down, auth broken, or route errored before log |
| Alert | **No** log line with `event:campaign_worker_batch_http_ok` for **> 15 minutes** while cron schedule is `*/2 * * * *` (adjust window if you change schedule) |
| Implementation | **Absence** / anomaly monitor (requires baseline). Do **not** alert on zero processed during idle if your platform cannot distinguish “no jobs” — pair with **503/401** monitors above. |
| Safe query example | Alert when `count( event:campaign_worker_batch_http_ok ) == 0` over 15m **AND** traffic expected (e.g. known pending jobs) — or use Vercel Cron “failed execution” native alert |
| Fields when present | `processed` (number), `trigger` (`get`|`post`), `lastJobIdSuffix` (short id only) |

### 4. `twilio_webhook_http_4xx`

| Field | Rule |
|-------|------|
| Meaning | Inbound webhook responded **4xx** after handling (Twilio sees client error) |
| Alert | Rate > baseline per 5m |
| Safe query example | `service:textreach AND event:twilio_webhook_http_4xx` |
| Typical dimensions | `httpStatus`, `inboundStatus`, `messageSidPrefix` (≤10 chars — safe) |

### 5. `twilio_webhook_http_5xx`

| Field | Rule |
|-------|------|
| Meaning | Inbound webhook **5xx** — Twilio will retry |
| Alert | **Any** occurrence → page or high priority |
| Safe query example | `severity:alert AND event:twilio_webhook_http_5xx` OR `event:twilio_webhook_http_5xx` |

### 6. `twilio_inbound_signature_invalid`

| Field | Rule |
|-------|------|
| Meaning | **403** path — signature validation failed (`X-Twilio-Signature` vs URL/token) |
| Alert | Spike → misconfigured `TWILIO_WEBHOOK_BASE_URL` or token mismatch |
| Safe query example | `"event":"twilio_inbound_signature_invalid"` |
| Safe fields | `hasTwilioSignatureHeader` (boolean only) |

### 7. `twilio_inbound_route_ambiguous`

| Field | Rule |
|-------|------|
| Meaning | Multiple `SendingPhoneNumber` rows for same `To` — inbound routing unsafe |
| Alert | Any occurrence |
| Safe query example | `"event":"twilio_inbound_route_ambiguous"` |

### 8. `campaign_send_recipient_failed`

| Field | Rule |
|-------|------|
| Meaning | Per-recipient send failure (Twilio/validation/DB after enqueue) |
| Alert | Rate spike vs baseline; daily digest acceptable for low volume |
| Safe query example | `service:textreach AND event:campaign_send_recipient_failed` |
| Do not log | Recipient phone full number — confirm code uses truncation only |

### 9. `messaging_twilio_outbound_error`

| Field | Rule |
|-------|------|
| Meaning | Twilio REST error on outbound send |
| Alert | Spike or any `severity:alert` pairing |
| Safe query example | `service:textreach AND event:messaging_twilio_outbound_error` |
| Safe fields | `httpStatus`, truncated provider message (if present in payload) |

### 10. `campaign_send_after_launch_drain_failed`

| Field | Rule |
|-------|------|
| Meaning | Next.js `after()` post-launch drain threw |
| Alert | Any occurrence in prod |
| Safe query example | `service:textreach AND event:campaign_send_after_launch_drain_failed` |

---

## Quick reference tables (legacy)

### Twilio inbound webhook (HTTP outcome)

| Monitor idea | Filter |
|--------------|--------|
| Webhook **5xx** | `event:twilio_webhook_http_5xx` |
| Webhook **4xx** | `event:twilio_webhook_http_4xx` |
| Detailed causes | `twilio_inbound_*` events |

### Campaign worker (`GET|POST /api/worker/campaign-send-jobs`)

| Monitor idea | Filter |
|--------------|--------|
| Worker misconfigured | `event:campaign_send_worker_secret_missing` |
| Auth failures | `event:campaign_send_worker_unauthorized` |
| Batch ran | `event:campaign_worker_batch_http_ok` |
| Job logic failure | `severity:alert` + `event` prefix `campaign_send_job_*` |

### Post-launch drain (`after()` on launch)

| Monitor idea | Filter |
|--------------|--------|
| Drain completed | `event:campaign_send_after_launch_drain` |
| Drain threw | `event:campaign_send_after_launch_drain_failed` |

### Outbound / messaging

| Monitor idea | Filter |
|--------------|--------|
| Org not send-ready | `event:messaging_send_not_ready` |
| Invalid explicit sender id | `event:messaging_send_invalid_explicit_sender` |
| Twilio REST failure | `event:messaging_twilio_outbound_error` |
| Service-role DB errors | `event:messaging_send_db_error` |
| Per-recipient failure | `event:campaign_send_recipient_failed` |

## Related docs

- [`docs/supabase-client-audit.md`](./supabase-client-audit.md) — service role vs user client (RLS future).
- [`docs/LAUNCH_EXECUTION_CHECKLIST.md`](./LAUNCH_EXECUTION_CHECKLIST.md) — owner tasks + rollback notes.
