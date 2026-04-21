import { beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignMessageStatus } from "@/app/generated/prisma/enums";

const {
  findPendingMaybeSingleMock,
  updateSelectMock,
  sendOrgOutboundSmsMock,
} = vi.hoisted(() => ({
  findPendingMaybeSingleMock: vi.fn(),
  updateSelectMock: vi.fn(),
  sendOrgOutboundSmsMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table !== "CampaignMessage") return {};
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({ maybeSingle: findPendingMaybeSingleMock })),
            })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ select: updateSelectMock })),
          })),
        })),
      };
    },
  })),
}));

vi.mock("@/lib/messaging/messaging-service", () => ({
  sendOrgOutboundSms: sendOrgOutboundSmsMock,
}));

import { sendCampaignRecipientOutboundIfPending } from "@/lib/campaigns/campaign-recipient-send";

describe("sendCampaignRecipientOutboundIfPending", () => {
  beforeEach(() => {
    findPendingMaybeSingleMock.mockReset();
    updateSelectMock.mockReset();
    sendOrgOutboundSmsMock.mockReset();
  });

  it("sends only when row status is PENDING", async () => {
    findPendingMaybeSingleMock.mockResolvedValueOnce({ data: { id: "m-1" }, error: null });
    sendOrgOutboundSmsMock.mockResolvedValueOnce({ messageSid: "SM123" });
    updateSelectMock.mockResolvedValueOnce({ data: [{ id: "m-1" }], error: null });

    const outcome = await sendCampaignRecipientOutboundIfPending({
      organizationId: "org-1",
      campaignMessageRow: { id: "m-1", contactId: "c-1", status: CampaignMessageStatus.PENDING },
      phoneE164: "+15551231234",
      body: "hello",
      sendingPhoneNumberId: null,
    });

    expect(outcome).toBe("sent");
    expect(sendOrgOutboundSmsMock).toHaveBeenCalledTimes(1);
  });

  it("skips safely for SENT rows", async () => {
    const outcome = await sendCampaignRecipientOutboundIfPending({
      organizationId: "org-1",
      campaignMessageRow: { id: "m-1", contactId: "c-1", status: CampaignMessageStatus.SENT },
      phoneE164: "+15551231234",
      body: "hello",
      sendingPhoneNumberId: null,
    });
    expect(outcome).toBe("skipped");
  });

  it("does not double-send on replay when pending row was already consumed", async () => {
    findPendingMaybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    const outcome = await sendCampaignRecipientOutboundIfPending({
      organizationId: "org-1",
      campaignMessageRow: { id: "m-1", contactId: "c-1", status: CampaignMessageStatus.PENDING },
      phoneE164: "+15551231234",
      body: "hello",
      sendingPhoneNumberId: null,
    });
    expect(outcome).toBe("skipped");
    expect(sendOrgOutboundSmsMock).not.toHaveBeenCalled();
  });
});
