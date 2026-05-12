import { NextResponse } from "next/server";
import {
  TwilioInboundLogEvents,
  logTwilioInboundError,
  logTwilioInboundWarn,
} from "@/lib/inbox/twilio-inbound-log";
import {
  formDataToStringRecord,
  resolveTwilioSmsSignatureUrlForRequest,
  validateTwilioSmsSignature,
} from "@/lib/inbox/twilio-sms-webhook";
import { processTwilioInboundSms } from "@/lib/inbox/sms-inbox-service";
import {
  ProductionLogEvents,
  logProductionAlert,
  logProductionWarn,
} from "@/lib/observability/production-log";

export const runtime = "nodejs";

/**
 * Twilio inbound SMS (Messaging / A2P). Configure this URL on your Twilio phone number’s webhook.
 * Validates X-Twilio-Signature using TWILIO_AUTH_TOKEN (same secret as REST API).
 */
export async function POST(request: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!authToken) {
    logTwilioInboundError({
      event: TwilioInboundLogEvents.AUTH_TOKEN_MISSING,
    });
    return new NextResponse("Service unavailable", { status: 503 });
  }

  let params: Record<string, string>;
  try {
    const formData = await request.formData();
    params = formDataToStringRecord(formData);
  } catch (e) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.FORM_PARSE_FAILED,
      errName: e instanceof Error ? e.name : typeof e,
      errMessage:
        e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300),
    });
    return new NextResponse("Bad Request", { status: 400 });
  }

  const signatureUrl = resolveTwilioSmsSignatureUrlForRequest(request);
  if (!validateTwilioSmsSignature(authToken, signatureUrl, request, params)) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.SIGNATURE_INVALID,
      hasTwilioSignatureHeader: Boolean(
        request.headers.get("x-twilio-signature"),
      ),
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const result = await processTwilioInboundSms(params);

  const httpStatus =
    result.status === 400
      ? 400
      : result.status === 503
        ? 503
        : result.status >= 500
          ? 500
          : 200;

  const sidPrefix = params.MessageSid?.trim().slice(0, 10);
  if (httpStatus >= 500) {
    logProductionAlert({
      event: ProductionLogEvents.TWILIO_WEBHOOK_HTTP_5XX,
      httpStatus,
      inboundStatus: result.status,
      messageSidPrefix: sidPrefix,
    });
  } else if (httpStatus >= 400) {
    logProductionWarn({
      event: ProductionLogEvents.TWILIO_WEBHOOK_HTTP_4XX,
      httpStatus,
      inboundStatus: result.status,
      messageSidPrefix: sidPrefix,
    });
  }

  return new NextResponse(result.twiml, {
    status: httpStatus,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}
