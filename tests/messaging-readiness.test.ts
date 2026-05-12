import { describe, expect, it, vi, beforeEach } from "vitest";

const {
  twilioEnvIssuesMock,
  tryTwilioEnvMock,
  supabaseFromMock,
} = vi.hoisted(() => ({
  twilioEnvIssuesMock: vi.fn(() => [] as string[]),
  tryTwilioEnvMock: vi.fn((): { accountSid: string; authToken: string } | null => ({
    accountSid: "ACxxxxxxxx",
    authToken: "token",
  })),
  supabaseFromMock: vi.fn(),
}));

vi.mock("@/lib/messaging/twilio-env", () => ({
  twilioEnvIssues: () => twilioEnvIssuesMock(),
  tryTwilioEnv: () => tryTwilioEnvMock(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: supabaseFromMock,
  }),
}));

import { evaluateMessagingReadiness } from "@/lib/messaging/messaging-readiness";

describe("evaluateMessagingReadiness", () => {
  beforeEach(() => {
    twilioEnvIssuesMock.mockReturnValue([]);
    tryTwilioEnvMock.mockReturnValue({ accountSid: "ACx", authToken: "t" });
    supabaseFromMock.mockReset();
  });

  it("is ready when explicit sending phone exists for org", async () => {
    supabaseFromMock.mockImplementation((table: string) => {
      if (table === "SendingPhoneNumber") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { e164: "+15551112222" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const r = await evaluateMessagingReadiness("org-1", {
      sendingPhoneNumberId: "pn-row-1",
    });
    expect(r.ready).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it("is not ready when explicit phone id is missing", async () => {
    supabaseFromMock.mockImplementation((table: string) => {
      if (table === "SendingPhoneNumber") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const r = await evaluateMessagingReadiness("org-1", {
      sendingPhoneNumberId: "missing",
    });
    expect(r.ready).toBe(false);
    expect(r.reasons.some((x) => x.includes("not found"))).toBe(true);
  });

  it("is ready with MG profile when no explicit sender id", async () => {
    supabaseFromMock.mockImplementation((table: string) => {
      if (table === "OrganizationMessagingProfile") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { messagingServiceSid: "MGaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "SendingPhoneNumber") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const r = await evaluateMessagingReadiness("org-1", {});
    expect(r.ready).toBe(true);
  });

  it("is ready with default phone only", async () => {
    supabaseFromMock.mockImplementation((table: string) => {
      if (table === "OrganizationMessagingProfile") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { messagingServiceSid: null }, error: null }),
            }),
          }),
        };
      }
      if (table === "SendingPhoneNumber") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { e164: "+15559876543" },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const r = await evaluateMessagingReadiness("org-1", {});
    expect(r.ready).toBe(true);
  });

  it("includes Twilio env issues and sender hint when nothing configured", async () => {
    twilioEnvIssuesMock.mockReturnValue(["TWILIO_ACCOUNT_SID is not set"]);
    tryTwilioEnvMock.mockReturnValue(null);

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === "OrganizationMessagingProfile") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { messagingServiceSid: null }, error: null }),
            }),
          }),
        };
      }
      if (table === "SendingPhoneNumber") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const r = await evaluateMessagingReadiness("org-1", {});
    expect(r.ready).toBe(false);
    expect(r.reasons.join(" ")).toContain("TWILIO_ACCOUNT_SID");
    expect(r.reasons.join(" ")).toContain("Messaging Service SID");
  });
});
