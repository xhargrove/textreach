import { NextResponse } from "next/server";
import {
  formDataToStringRecord,
  validateTwilioSmsSignature,
} from "@/lib/inbox/twilio-sms-webhook";
import { processTwilioInboundSms } from "@/lib/inbox/sms-inbox-service";

export const runtime = "nodejs";

/**
 * Twilio inbound SMS (Messaging / A2P). Configure this URL on your Twilio phone number’s webhook.
 * Validates X-Twilio-Signature using TWILIO_AUTH_TOKEN (same secret as REST API).
 */
export async function POST(request: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!authToken) {
    console.error("[twilio inbound] TWILIO_AUTH_TOKEN is not set");
    return new NextResponse("Service unavailable", { status: 503 });
  }

  let params: Record<string, string>;
  try {
    const formData = await request.formData();
    params = formDataToStringRecord(formData);
  } catch {
    return new NextResponse("Bad Request", { status: 400 });
  }

  if (!validateTwilioSmsSignature(authToken, request, params)) {
    console.warn("[twilio inbound] invalid or missing Twilio signature");
    return new NextResponse("Forbidden", { status: 403 });
  }

  const result = await processTwilioInboundSms(params);
  if (result.status >= 500) {
    console.error("[twilio inbound] processing error", result.status);
  }

  const httpStatus = result.status >= 500 ? 500 : 200;
  return new NextResponse(result.twiml, {
    status: httpStatus,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}
