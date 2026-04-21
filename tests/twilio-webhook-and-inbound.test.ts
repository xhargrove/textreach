import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_SMS_TWIML,
  inferTwilioWebhookPublicOriginFromRequest,
  resolveTwilioSmsSignatureUrlForRequest,
} from "@/lib/inbox/twilio-sms-webhook";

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
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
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
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    Object.assign(process.env, { NODE_ENV: "production" });
    const req = new Request("ftp://untrusted.example.com/path", {
      headers: { host: "host-only.example.com", "x-forwarded-host": "spoofed.example.com" },
    });
    expect(inferTwilioWebhookPublicOriginFromRequest(req)).toBe("https://host-only.example.com");
  });
});

describe("processTwilioInboundSms routing outcomes", () => {
  beforeEach(() => {
    messageMaybeSingleMock.mockReset();
    routeEqMock.mockReset();
    contactMaybeSingleMock.mockReset();
    convUpsertSingleMock.mockReset();
    messageInsertMock.mockReset();
    conversationUpdateEqMock.mockReset();
  });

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
      Body: "hello",
    });
    expect(result).toEqual({ status: 503, twiml: EMPTY_SMS_TWIML });
  });

  it("returns 200 + EMPTY_SMS_TWIML when no route matches To number", async () => {
    messageMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    routeEqMock.mockResolvedValueOnce({ data: [], error: null });
    const result = await processTwilioInboundSms({
      MessageSid: "SM-2",
      From: "+15551231234",
      To: "+15550001111",
      Body: "hello",
    });
    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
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
      Body: "hello",
    });
    expect(result).toEqual({ status: 200, twiml: EMPTY_SMS_TWIML });
  });
});
