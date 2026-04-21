import { beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignStatus } from "@/app/generated/prisma/enums";

const {
  campaignUpdateSelectMock,
  campaignSelectMaybeSingleMock,
  transitionInsertMock,
  messageInsertSingleMock,
  jobInsertSingleMock,
} = vi.hoisted(() => ({
  campaignUpdateSelectMock: vi.fn(),
  campaignSelectMaybeSingleMock: vi.fn(),
  transitionInsertMock: vi.fn(),
  messageInsertSingleMock: vi.fn(),
  jobInsertSingleMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === "Campaign") {
        return {
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  select: campaignUpdateSelectMock,
                })),
              })),
            })),
          })),
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: campaignSelectMaybeSingleMock,
              })),
            })),
          })),
        };
      }
      if (table === "CampaignStatusTransition") {
        return { insert: transitionInsertMock };
      }
      if (table === "CampaignMessage") {
        return {
          insert: vi.fn(() => ({
            select: vi.fn(() => ({ single: messageInsertSingleMock })),
          })),
        };
      }
      if (table === "CampaignSendJob") {
        return {
          insert: vi.fn(() => ({
            select: vi.fn(() => ({ single: jobInsertSingleMock })),
          })),
        };
      }
      return {};
    },
  })),
}));

vi.mock("@/lib/campaigns/campaign-recipient-send", () => ({
  sendCampaignRecipientOutboundIfPending: vi.fn(),
}));

import { claimCampaignLaunchAndCreateOutboundRecords } from "@/lib/campaigns/campaign-launch-execution";

describe("claimCampaignLaunchAndCreateOutboundRecords", () => {
  beforeEach(() => {
    campaignUpdateSelectMock.mockReset();
    campaignSelectMaybeSingleMock.mockReset();
    transitionInsertMock.mockReset();
    messageInsertSingleMock.mockReset();
    jobInsertSingleMock.mockReset();
  });

  it("creates pending recipient rows and a pending CampaignSendJob", async () => {
    campaignUpdateSelectMock.mockResolvedValueOnce({ data: [{ id: "camp-1" }], error: null });
    messageInsertSingleMock
      .mockResolvedValueOnce({ data: { id: "m-1", contactId: "c-1", status: "PENDING" }, error: null })
      .mockResolvedValueOnce({ data: { id: "m-2", contactId: "c-2", status: "PENDING" }, error: null });
    jobInsertSingleMock.mockResolvedValueOnce({ data: { id: "job-1" }, error: null });

    const result = await claimCampaignLaunchAndCreateOutboundRecords({
      organizationId: "org-1",
      campaignId: "camp-1",
      contactIds: ["c-1", "c-2"],
      launchedAt: new Date(),
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sendJobId).toBe("job-1");
      expect(result.messageRows).toHaveLength(2);
    }
  });

  it("returns in-progress terminal when DRAFT claim fails and status is SENDING", async () => {
    campaignUpdateSelectMock.mockResolvedValueOnce({ data: [], error: null });
    campaignSelectMaybeSingleMock.mockResolvedValueOnce({
      data: { status: CampaignStatus.SENDING },
      error: null,
    });

    const result = await claimCampaignLaunchAndCreateOutboundRecords({
      organizationId: "org-1",
      campaignId: "camp-1",
      contactIds: ["c-1"],
      launchedAt: new Date(),
    });

    expect(result).toEqual({ ok: false, terminal: "IN_PROGRESS" });
  });
});
