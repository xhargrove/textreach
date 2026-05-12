/**
 * Structured JSON logs for Twilio inbound webhook + `processTwilioInboundSms`.
 * Never include `Body` / message text — only metadata safe for observability.
 */

export const TwilioInboundLogEvents = {
  AUTH_TOKEN_MISSING: "twilio_inbound_auth_token_missing",
  FORM_PARSE_FAILED: "twilio_inbound_form_parse_failed",
  SIGNATURE_INVALID: "twilio_inbound_signature_invalid",
  MESSAGE_SID_MISSING: "twilio_inbound_message_sid_missing",
  PHONE_NORMALIZATION_FAILED: "twilio_inbound_phone_normalization_failed",
  RECEIVER_ROUTE_MISSING: "twilio_inbound_receiver_route_missing",
  ROUTE_AMBIGUOUS: "twilio_inbound_route_ambiguous",
  DUPLICATE_MESSAGE_SID: "twilio_inbound_duplicate_message_sid",
  UNIQUE_CONSTRAINT_IDEMPOTENT: "twilio_inbound_unique_constraint_idempotent",
  PERSIST_OK: "twilio_inbound_persist_ok",
  PERSIST_FAILED: "twilio_inbound_persist_failed",
} as const;

function sanitizeMessage(msg: string, max = 400): string {
  return msg.length <= max ? msg : `${msg.slice(0, max)}…`;
}

export function logTwilioInboundWarn(payload: Record<string, unknown>): void {
  console.warn(JSON.stringify(payload));
}

export function logTwilioInboundError(payload: Record<string, unknown>): void {
  console.error(JSON.stringify(payload));
}

/** Safe error summary for logs (no stack dumps). */
export function twilioInboundErrorSummary(e: unknown): string {
  if (e instanceof Error) {
    return sanitizeMessage(e.message);
  }
  return sanitizeMessage(String(e));
}
