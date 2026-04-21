import { isApiError } from "@/lib/api/errors";

function isTwilioLikeError(e: unknown): e is {
  status?: number;
  code?: number | string;
  message?: string;
} {
  return typeof e === "object" && e !== null && "status" in e;
}

/**
 * Human- and log-friendly error string for a failed per-recipient send.
 */
export function formatOutboundSendFailure(e: unknown): string {
  if (isApiError(e)) {
    return `[${e.code}] ${e.message}`;
  }
  if (isTwilioLikeError(e)) {
    const st = e;
    const code =
      st.code != null
        ? String(st.code)
        : st.status != null
          ? `HTTP_${st.status}`
          : "UNKNOWN";
    const msg =
      typeof st.message === "string" && st.message.length > 0
        ? st.message
        : "Twilio request failed";
    return `[TWILIO_${code}] ${msg}`;
  }
  if (e instanceof Error) {
    return `[ERROR] ${e.message}`;
  }
  return "[ERROR] Send failed";
}
