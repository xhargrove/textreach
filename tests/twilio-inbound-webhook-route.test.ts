import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import twilio from "twilio";
import {
  EMPTY_SMS_TWIML,
  resolveTwilioSmsSignatureUrlForRequest,
} from "@/lib/inbox/twilio-sms-webhook";

const processInboundMock = vi.hoisted(() =>
  vi.fn(async (params: Record<string, string>) => {
    void params;
    return {
      status: 200,
      twiml: EMPTY_SMS_TWIML,
    };
  }),
);

vi.mock("@/lib/inbox/sms-inbox-service", () => ({
  processTwilioInboundSms: (params: Record<string, string>) =>
    processInboundMock(params),
}));

import { POST } from "@/app/api/webhooks/twilio/sms/route";
import { TwilioInboundLogEvents } from "@/lib/inbox/twilio-inbound-log";
import {
  TWILIO_INBOUND_TEST_SECRET_BODY,
  assertLogsExcludeSecretBody,
  expectEventPresent,
  parseConsoleJsonPayloads,
} from "./twilio-inbound-log-helpers";

const AUTH = "test-auth-token-for-signature";

function baseParams(): Record<string, string> {
  return {
    MessageSid: "SM_route_test",
    From: "+15551234001",
    To: "+15559876543",
    Body: TWILIO_INBOUND_TEST_SECRET_BODY,
  };
}

describe("POST /api/webhooks/twilio/sms", () => {
  let envSnap: Record<string, string | undefined>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    envSnap = {
      TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
      TWILIO_WEBHOOK_BASE_URL: process.env.TWILIO_WEBHOOK_BASE_URL,
    };
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.TWILIO_AUTH_TOKEN = AUTH;
    processInboundMock.mockClear();
    processInboundMock.mockResolvedValue({
      status: 200,
      twiml: EMPTY_SMS_TWIML,
    });
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
    for (const k of ["TWILIO_AUTH_TOKEN", "TWILIO_WEBHOOK_BASE_URL"] as const) {
      const v = envSnap[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  function assertNoSecretInLogs(): void {
    assertLogsExcludeSecretBody([warnSpy, errorSpy], TWILIO_INBOUND_TEST_SECRET_BODY);
  }

  async function signedPost(opts: {
    /** URL on the Request object (may be internal / edge). */
    requestUrl: string;
    /** Full URL Twilio signed (must match `resolveTwilioSmsSignatureUrlForRequest` for this request). */
    signatureUrl: string;
    params: Record<string, string>;
    signatureHeader?: string;
  }) {
    const sig =
      opts.signatureHeader ??
      twilio.getExpectedTwilioSignature(AUTH, opts.signatureUrl, opts.params);
    const body = new URLSearchParams(opts.params).toString();
    return POST(
      new Request(opts.requestUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body,
      }),
    );
  }

  it("returns 503 when TWILIO_AUTH_TOKEN is unset", async () => {
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_WEBHOOK_BASE_URL;

    const params = baseParams();
    const reqUrl = "https://edge.example.com/api/webhooks/twilio/sms";
    const sigUrl = resolveTwilioSmsSignatureUrlForRequest(new Request(reqUrl));
    const res = await signedPost({
      requestUrl: reqUrl,
      signatureUrl: sigUrl,
      params,
    });
    expect(res.status).toBe(503);
    expect(processInboundMock).not.toHaveBeenCalled();
    expectEventPresent(parseConsoleJsonPayloads(errorSpy), TwilioInboundLogEvents.AUTH_TOKEN_MISSING);
    assertNoSecretInLogs();
  });

  it("accepts a valid signature when TWILIO_WEBHOOK_BASE_URL matches Twilio’s signed URL", async () => {
    process.env.TWILIO_WEBHOOK_BASE_URL = "https://public.example.com";
    const params = baseParams();
    const internalRequestUrl =
      "http://127.0.0.1:3000/api/webhooks/twilio/sms?token=abc";
    const sigUrl = resolveTwilioSmsSignatureUrlForRequest(
      new Request(internalRequestUrl),
    );
    expect(sigUrl).toBe(
      "https://public.example.com/api/webhooks/twilio/sms?token=abc",
    );

    const res = await signedPost({
      requestUrl: internalRequestUrl,
      signatureUrl: sigUrl,
      params,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<Response");
    expect(processInboundMock).toHaveBeenCalledOnce();
    expect(processInboundMock).toHaveBeenCalledWith(params);
    assertNoSecretInLogs();
  });

  it("returns 403 when signature does not match (wrong secret)", async () => {
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    const params = baseParams();
    const reqUrl = "https://edge.example.com/api/webhooks/twilio/sms";
    const sigUrl = resolveTwilioSmsSignatureUrlForRequest(new Request(reqUrl));
    const badSig = twilio.getExpectedTwilioSignature(
      "wrong-token",
      sigUrl,
      params,
    );

    const res = await signedPost({
      requestUrl: reqUrl,
      signatureUrl: sigUrl,
      params,
      signatureHeader: badSig,
    });
    expect(res.status).toBe(403);
    expect(processInboundMock).not.toHaveBeenCalled();
    const sigLog = parseConsoleJsonPayloads(warnSpy).find(
      (p) => p.event === TwilioInboundLogEvents.SIGNATURE_INVALID,
    );
    expect(sigLog?.hasTwilioSignatureHeader).toBe(true);
    assertNoSecretInLogs();
  });

  it("returns 403 on proxy/public URL mismatch (signature used real Twilio URL, env points elsewhere)", async () => {
    process.env.TWILIO_WEBHOOK_BASE_URL = "https://configured.example.com";
    const params = baseParams();
    const internalUrl = "http://internal/api/webhooks/twilio/sms";
    const wronglyConfiguredSigUrl =
      resolveTwilioSmsSignatureUrlForRequest(new Request(internalUrl));
    expect(wronglyConfiguredSigUrl).toBe(
      "https://configured.example.com/api/webhooks/twilio/sms",
    );

    const whatTwilioActuallySigned = "https://real-public.example.com/api/webhooks/twilio/sms";
    const sig = twilio.getExpectedTwilioSignature(
      AUTH,
      whatTwilioActuallySigned,
      params,
    );

    const res = await POST(
      new Request(internalUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": sig,
        },
        body: new URLSearchParams(params).toString(),
      }),
    );
    expect(res.status).toBe(403);
    expect(processInboundMock).not.toHaveBeenCalled();
    expectEventPresent(parseConsoleJsonPayloads(warnSpy), TwilioInboundLogEvents.SIGNATURE_INVALID);
    assertNoSecretInLogs();
  });

  it("returns 400 when form body cannot be parsed", async () => {
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    const reqUrl = "https://edge.example.com/api/webhooks/twilio/sms";
    const params = baseParams();
    const sigUrl = resolveTwilioSmsSignatureUrlForRequest(new Request(reqUrl));
    const sig = twilio.getExpectedTwilioSignature(AUTH, sigUrl, params);

    const req = new Request(reqUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": sig,
      },
      body: new URLSearchParams(params).toString(),
    });
    vi.spyOn(req, "formData").mockRejectedValue(new Error("invalid form"));

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(processInboundMock).not.toHaveBeenCalled();
    expectEventPresent(parseConsoleJsonPayloads(warnSpy), TwilioInboundLogEvents.FORM_PARSE_FAILED);
    assertNoSecretInLogs();
  });

  it("maps processTwilioInboundSms 503 to HTTP 503 for ambiguous routing", async () => {
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    const params = baseParams();
    const reqUrl = "https://edge.example.com/api/webhooks/twilio/sms";
    const sigUrl = resolveTwilioSmsSignatureUrlForRequest(new Request(reqUrl));
    processInboundMock.mockResolvedValueOnce({
      status: 503,
      twiml: EMPTY_SMS_TWIML,
    });

    const res = await signedPost({
      requestUrl: reqUrl,
      signatureUrl: sigUrl,
      params,
    });
    expect(res.status).toBe(503);
    assertNoSecretInLogs();
  });
});
