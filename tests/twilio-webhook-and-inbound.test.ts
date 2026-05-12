import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_SMS_TWIML,
  inferTwilioWebhookPublicOriginFromRequest,
  resolveTwilioSmsSignatureUrlForRequest,
} from "@/lib/inbox/twilio-sms-webhook";
import { TwilioInboundLogEvents } from "@/lib/inbox/twilio-inbound-log";
import {
  TWILIO_INBOUND_TEST_SECRET_BODY,
  assertLogsExcludeSecretBody,
  expectEventPresent,
  parseConsoleJsonPayloads,
} from "./twilio-inbound-log-helpers";

const {
  messageMaybeSingleMock,
  routeEqMock,
  contactMaybeSingleMock,
  convUpsertSingleMock,
  messageInsertMock,
  conversationUpdateEqMock,
} = vi.hoisted(() => ({
  messageMaybeSingleMock: vi.fn(),
  routeEqMock: vi.fn(),
  contactMaybeSingleMock: vi.fn(),
  convUpsertSingleMock: vi.fn(),
  messageInsertMock: vi.fn(),
  conversationUpdateEqMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === "SmsConversationMessage") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle: messageMaybeSingleMock })),
          })),
          insert: messageInsertMock,
        };
      }
      if (table === "SendingPhoneNumber") {
        return {
          select: vi.fn(() => ({
            eq: routeEqMock,
          })),
        };
      }
      if (table === "Contact") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({ maybeSingle: contactMaybeSingleMock })),
              })),
            })),
          })),
        };
      }
      if (table === "SmsConversation") {
        return {
          upsert: vi.fn(() => ({
            select: vi.fn(() => ({ single: convUpsertSingleMock })),
          })),
          update: vi.fn(() => ({
            eq: conversationUpdateEqMock,
          })),
        };
      }
      return {};
    },
  })),
}));

import { processTwilioInboundSms } from "@/lib/inbox/sms-inbox-service";

describe("Twilio signature URL derivation", () => {
  let nodeEnvSnapshot: string | undefined;

  beforeEach(() => {
    nodeEnvSnapshot = process.env.NODE_ENV;
  });

  afterEach(() => {
    if (nodeEnvSnapshot === undefined) {
      Reflect.deleteProperty(process.env, "NODE_ENV");
    } else {
      Reflect.set(process.env, "NODE_ENV", nodeEnvSnapshot);
    }
    Reflect.deleteProperty(process.env, "TWILIO_WEBHOOK_BASE_URL");
  });

  it("prefers TWILIO_WEBHOOK_BASE_URL when configured", () => {
    process.env.TWILIO_WEBHOOK_BASE_URL = "https://public.example.com";
    const req = new Request("http://internal.local/api/webhooks/twilio/sms?foo=1", {
      headers: { host: "internal.local" },
    });
    expect(resolveTwilioSmsSignatureUrlForRequest(req)).toBe(
      "https://public.example.com/api/webhooks/twilio/sms?foo=1",
    );
  });

  it("falls back to request.url origin before Host header", () => {
    Reflect.deleteProperty(process.env, "TWILIO_WEBHOOK_BASE_URL");
    const req = new Request("https://edge.example.com/api/webhooks/twilio/sms", {
      headers: {
        host: "host-header.example.com",
        "x-forwarded-host": "spoofed.example.com",
        "x-forwarded-proto": "http",
      },
    });
    expect(inferTwilioWebhookPublicOriginFromRequest(req)).toBe("https://edge.example.com");
  });

  it("uses Host fallback (without trusting x-forwarded headers)", () => {
    Reflect.deleteProperty(process.env, "TWILIO_WEBHOOK_BASE_URL");
    Reflect.set(process.env, "NODE_ENV", "production");
    const req = new Request("ftp://untrusted.example.com/path", {
      headers: { host: "host-only.example.com", "x-forwarded-host": "spoofed.example.com" },
    });
    expect(inferTwilioWebhookPublicOriginFromRequest(req)).toBe("https://host-only.example.com");
  });
});

describe("processTwilioInboundSms routing outcomes", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    messageMaybeSingleMock.mockReset();
    routeEqMock.mockReset();
    contactMaybeSingleMock.mockReset();
    convUpsertSingleMock.mockReset();
    messageInsertMock.mockReset();
    conversationUpdateEqMock.mockReset();
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  function assertNoSecretInLogs(): void {
    assertLogsExcludeSecretBody([warnSpy, errorSpy], TWILIO_INBOUND_TEST_SECRET_BODY);
  }

  function allLogPayloads(): { event?: string; [k: string]: unknown }[] {
    return [
      ...parseConsoleJsonPayloads(warnSpy),
      ...parseConsoleJsonPayloads(errorSpy),
    ];
  }
  it("returns 503 + EMPTY_SMS_TWIML for ambiguous To routing", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({
      data: [
        { id: "spn-1", organizationId: "org-1" },
        { id: "spn-2", organizationId: "org-2" },
      ],
      error: null,
    });
    const result = await processTwilioInboundSms({
      MessageSid: "SM-1",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });
    expect(result).toEqual({ status: 503, twiml: EMPTY_SMS_TWIML });
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.ROUTE_AMBIGUOUS);
    assertNoSecretInLogs();
  });

  it("returns 200 + EMPTY_SMS_TWIML when no SendingPhoneNumber matches To (missing org receiver config)", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({ data: [], error: null });
    const result = await processTwilioInboundSms({
      MessageSid: "SM-2",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });
    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.RECEIVER_ROUTE_MISSING);
    assertNoSecretInLogs();
  });

  it("returns 400 when MessageSid is missing", async () => {
    const result = await processTwilioInboundSms({
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });
    expect(result).toEqual({ status: 400, twiml: EMPTY_SMS_TWIML });
    expect(messageMaybeSingleMock).not.toHaveBeenCalled();
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.MESSAGE_SID_MISSING);
    assertNoSecretInLogs();
  });

  it("returns 200 without persisting duplicate Twilio deliveries (same MessageSid)", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({
      data: { id: "msg-existing" },
      error: null,
    });

    const result = await processTwilioInboundSms({
      MessageSid: "SM-DUP",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });

    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
    expect(routeEqMock).not.toHaveBeenCalled();
    expect(messageInsertMock).not.toHaveBeenCalled();
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.DUPLICATE_MESSAGE_SID);
    assertNoSecretInLogs();
  });

  it("returns 200 when From or To cannot be normalized (drops silently)", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });

    const result = await processTwilioInboundSms({
      MessageSid: "SM-BAD-E164",
      From: "not-a-valid-number",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });

    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
    expect(routeEqMock).not.toHaveBeenCalled();
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.PHONE_NORMALIZATION_FAILED);
    assertNoSecretInLogs();
  });

  it("returns 200 on unique-violation race when inserting inbound row (Postgres 23505)", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({
      data: [{ id: "spn-1", organizationId: "org-1" }],
      error: null,
    });
    contactMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    convUpsertSingleMock.mockResolvedValueOnce({ data: { id: "conv-1" }, error: null });
    const dupErr = new Error("duplicate key");
    Object.assign(dupErr, { code: "23505" });
    messageInsertMock.mockRejectedValueOnce(dupErr);

    const result = await processTwilioInboundSms({
      MessageSid: "SM-RACE",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });

    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.UNIQUE_CONSTRAINT_IDEMPOTENT);
    assertNoSecretInLogs();
  });

  it("returns 500 when persist fails for non-idempotency errors", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({
      data: [{ id: "spn-1", organizationId: "org-1" }],
      error: null,
    });
    contactMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    convUpsertSingleMock.mockResolvedValueOnce({ data: { id: "conv-1" }, error: null });
    messageInsertMock.mockRejectedValueOnce(new Error("database unavailable"));

    const result = await processTwilioInboundSms({
      MessageSid: "SM-FAIL",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });

    expect(result).toEqual({ status: 500, twiml: EMPTY_SMS_TWIML });
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.PERSIST_FAILED);
    const failLog = allLogPayloads().find(
      (p) => p.event === TwilioInboundLogEvents.PERSIST_FAILED,
    );
    expect(String(failLog?.error)).toContain("database");
    assertNoSecretInLogs();
  });

  it("processes normally for a unique route", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({
      data: [{ id: "spn-1", organizationId: "org-1" }],
      error: null,
    });
    contactMaybeSingleMock.mockResolvedValueOnce({ data: { id: "contact-1" }, error: null });
    convUpsertSingleMock.mockResolvedValueOnce({ data: { id: "conv-1" }, error: null });
    messageInsertMock.mockResolvedValueOnce({ error: null });
    conversationUpdateEqMock.mockResolvedValueOnce({ error: null });

    const result = await processTwilioInboundSms({
      MessageSid: "SM-3",
      From: "+15551231234",
      To: "+15550001111",
      Body: TWILIO_INBOUND_TEST_SECRET_BODY,
    });
    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
    expectEventPresent(allLogPayloads(), TwilioInboundLogEvents.PERSIST_OK);
    const okLog = allLogPayloads().find(
      (p) => p.event === TwilioInboundLogEvents.PERSIST_OK,
    );
    expect(okLog?.conversationId).toBe("conv-1");
    expect(okLog?.organizationId).toBe("org-1");
    assertNoSecretInLogs();
  });
});
