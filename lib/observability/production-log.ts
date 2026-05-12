/**
 * Structured logs for production observability (Vercel Log Drain, Datadog, CloudWatch, etc.).
 *
 * **Alerting:** Query/filter on `severity:"alert"` or specific `event` values. Do not log SMS bodies,
 * campaign copy, or full Twilio/Messaging SIDs — only truncated IDs and sanitized provider messages.
 *
 * Monitor cookbook: `docs/OBSERVABILITY.md`.
 */

export const PRODUCTION_SERVICE_NAME = "textreach";

/** Stable names for log monitors / metric filters. */
export const ProductionLogEvents = {
  TWILIO_WEBHOOK_HTTP_4XX: "twilio_webhook_http_4xx",
  TWILIO_WEBHOOK_HTTP_5XX: "twilio_webhook_http_5xx",

  CAMPAIGN_WORKER_BATCH_HTTP_OK: "campaign_worker_batch_http_ok",
  CAMPAIGN_WORKER_SECRET_MISSING: "campaign_send_worker_secret_missing",
  CAMPAIGN_WORKER_UNAUTHORIZED: "campaign_send_worker_unauthorized",

  CAMPAIGN_AFTER_LAUNCH_DRAIN_OK: "campaign_send_after_launch_drain",
  CAMPAIGN_AFTER_LAUNCH_DRAIN_FAILED: "campaign_send_after_launch_drain_failed",

  CAMPAIGN_SEND_JOB_STALE_RECOVERED: "campaign_send_job_stale_recovered",
  CAMPAIGN_SEND_JOB_CAMPAIGN_MISSING: "campaign_send_job_campaign_missing",
  CAMPAIGN_SEND_JOB_INVALID_CAMPAIGN_STATUS: "campaign_send_job_invalid_campaign_status",
  CAMPAIGN_SEND_JOB_FINALIZE_SKIPPED: "campaign_send_job_finalize_skipped",
  CAMPAIGN_SEND_JOB_MARK_FAILED_UPDATE_ERROR: "campaign_send_job_mark_failed_update_error",
  CAMPAIGN_SEND_JOB_COMPLETE_UPDATE_ERROR: "campaign_send_job_complete_update_error",
  CAMPAIGN_SEND_JOB_EXECUTION_ERROR: "campaign_send_job_execution_error",
  CAMPAIGN_SEND_TWILIO_WITHOUT_PENDING_ROW: "campaign_send_twilio_without_pending_row",
  CAMPAIGN_SEND_RECIPIENT_FAILED: "campaign_send_recipient_failed",

  MESSAGING_SEND_NOT_READY: "messaging_send_not_ready",
  MESSAGING_SEND_DB_ERROR: "messaging_send_db_error",
  MESSAGING_SEND_INVALID_EXPLICIT_SENDER: "messaging_send_invalid_explicit_sender",
  MESSAGING_TWILIO_OUTBOUND_ERROR: "messaging_twilio_outbound_error",
  MESSAGING_TWILIO_MISSING_FROM: "messaging_twilio_missing_from_on_create",
  MESSAGING_CONFIG_INCONSISTENT: "messaging_config_inconsistent",
} as const;

export type ProductionSeverity = "info" | "warn" | "error" | "alert";

export function truncateForLog(value: string, max = 400): string {
  const t = value.trim();
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

/** Last segment for correlation without logging full resource SIDs. */
export function shortIdForLog(id: string | undefined | null, visible = 6): string | undefined {
  if (!id || id.length === 0) return undefined;
  return id.length <= visible ? id : id.slice(-visible);
}

function basePayload(
  severity: ProductionSeverity,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  return {
    service: PRODUCTION_SERVICE_NAME,
    severity,
    ...fields,
  };
}

export function logProductionInfo(fields: Record<string, unknown>): void {
  console.log(JSON.stringify(basePayload("info", fields)));
}

export function logProductionWarn(fields: Record<string, unknown>): void {
  console.warn(JSON.stringify(basePayload("warn", fields)));
}

/** Operational error — review but not always page-worthy. */
export function logProductionError(fields: Record<string, unknown>): void {
  console.error(JSON.stringify(basePayload("error", fields)));
}

/**
 * High-signal failure (worker/job/Twilio/provider/misconfig). Use for monitors:
 * e.g. `severity:alert` OR `event:campaign_send_job_execution_error`.
 */
export function logProductionAlert(fields: Record<string, unknown>): void {
  console.error(JSON.stringify(basePayload("alert", fields)));
}
