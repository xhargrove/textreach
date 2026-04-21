import twilio from "twilio";

/**
 * Canonical public origin for Twilio webhook signature validation.
 * Set `TWILIO_WEBHOOK_BASE_URL` in production (scheme + host only, e.g. `https://your-domain.com`).
 * Twilio signs the full URL (origin + pathname + query); it must match what Twilio POSTs to.
 *
 * Deploy: use the same URL in the Twilio console as the Messaging webhook. Do not rely on
 * client-controlled `X-Forwarded-*` headers for signing — they are not a trusted source.
 */

export function resolveTwilioWebhookPublicOrigin(): string | null {
  const raw = process.env.TWILIO_WEBHOOK_BASE_URL?.trim();
  if (!raw) {
    return null;
  }
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return null;
    }
    if (!u.host) {
      return null;
    }
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/**
 * Builds the exact URL string Twilio signed: origin + pathname + search from this request.
 * `publicOrigin` must be scheme+host only (e.g. https://example.com).
 */
export function buildTwilioSmsSignatureUrl(publicOrigin: string, request: Request): string {
  const origin = publicOrigin.replace(/\/+$/, "");
  const u = new URL(request.url);
  return `${origin}${u.pathname}${u.search}`;
}

/**
 * Last-resort origin when `TWILIO_WEBHOOK_BASE_URL` is unset.
 *
 * Precedence:
 * 1. Origin from `request.url` (Next/Vercel usually populate this with the public URL the edge saw).
 * 2. `Host` header only (no `X-Forwarded-Host` / `X-Forwarded-Proto` — those can be spoofed if not stripped).
 *
 * For reliable production validation, set `TWILIO_WEBHOOK_BASE_URL` explicitly.
 */
export function inferTwilioWebhookPublicOriginFromRequest(request: Request): string {
  try {
    const u = new URL(request.url);
    if (
      u.host &&
      (u.protocol === "http:" || u.protocol === "https:")
    ) {
      return `${u.protocol}//${u.host}`;
    }
  } catch {
    // fall through
  }

  const host = request.headers.get("host")?.trim();
  if (host) {
    const h = host.replace(/\/+$/, "");
    // Twilio production webhooks use HTTPS; localhost dev often has Host without TLS on the edge.
    const proto =
      process.env.NODE_ENV === "development" ? "http" : "https";
    return `${proto}://${h}`;
  }

  // Should not happen for real HTTP requests; avoid throwing in validation path.
  return "https://invalid.invalid";
}

export function resolveTwilioSmsSignatureUrlForRequest(request: Request): string {
  const configured = resolveTwilioWebhookPublicOrigin();
  const origin = configured ?? inferTwilioWebhookPublicOriginFromRequest(request);
  return buildTwilioSmsSignatureUrl(origin, request);
}

export function formDataToStringRecord(formData: FormData): Record<string, string> {
  const params: Record<string, string> = {};
  formData.forEach((value, key) => {
    // Twilio SMS webhooks use string fields; multipart file parts are ignored on purpose.
    if (typeof value === "string") {
      params[key] = value;
    }
  });
  return params;
}

export function validateTwilioSmsSignature(
  authToken: string,
  twilioSignatureUrl: string,
  request: Request,
  params: Record<string, string>,
): boolean {
  const signature = request.headers.get("X-Twilio-Signature") ?? "";
  return twilio.validateRequest(authToken, signature, twilioSignatureUrl, params);
}

export const EMPTY_SMS_TWIML =
  '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
