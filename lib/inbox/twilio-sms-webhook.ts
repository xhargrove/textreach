import twilio from "twilio";

/**
 * URL Twilio used when signing the webhook. Must match the URL configured on the Twilio phone number
 * (scheme, host, path; query string included if present in both).
 */
export function getTwilioWebhookPublicUrl(request: Request): string {
  const headers = request.headers;
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  const proto = headers.get("x-forwarded-proto") ?? "https";
  const path = new URL(request.url).pathname;
  return `${proto}://${host}${path}`;
}

export function formDataToStringRecord(formData: FormData): Record<string, string> {
  const params: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string") {
      params[key] = value;
    }
  });
  return params;
}

export function validateTwilioSmsSignature(
  authToken: string,
  request: Request,
  params: Record<string, string>,
): boolean {
  const signature = request.headers.get("X-Twilio-Signature") ?? "";
  const url = getTwilioWebhookPublicUrl(request);
  return twilio.validateRequest(authToken, signature, url, params);
}

export const EMPTY_SMS_TWIML =
  '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
