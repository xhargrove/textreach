import { describe, expect, it, vi, beforeEach } from "vitest";
import { CampaignStatus } from "@/lib/enums/canonical";
import { ApiError } from "@/lib/api/errors";

const { campaignMaybeSingleMock, getSupabaseAdminClientMock } = vi.hoisted(() => ({
  campaignMaybeSingleMock: vi.fn(),
  getSupabaseAdminClientMock: vi.fn(),
}));

function defaultSupabaseClient() {
  return {
    from: (table: string) => {
      if (table !== "Campaign") return {};
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle: campaignMaybeSingleMock })),
          })),
        })),
      };
    },
  };
}

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => getSupabaseAdminClientMock(),
}));

vi.mock("@/lib/messaging/messaging-readiness", () => ({
  evaluateMessagingReadiness: vi.fn(),
}));

vi.mock("@/lib/campaigns/campaign-launch-execution", () => ({
  claimCampaignLaunchAndCreateOutboundRecords: vi.fn(),
  reconcileStuckCampaignLaunch: vi.fn(),
}));

vi.mock("@/lib/campaigns/resolve-recipients", () => ({
  resolveCampaignRecipientContactIds: vi.fn(),
}));

vi.mock("@/lib/campaigns/campaign-send-job-service", () => ({
  getCampaignSendJobById: vi.fn(),
}));

import { claimCampaignLaunchAndCreateOutboundRecords } from "@/lib/campaigns/campaign-launch-execution";
import { evaluateMessagingReadiness } from "@/lib/messaging/messaging-readiness";
import { resolveCampaignRecipientContactIds } from "@/lib/campaigns/resolve-recipients";
import { launchCampaign } from "@/lib/campaigns/campaign-service";

describe("launchCampaign duplicate behavior", () => {
  beforeEach(() => {
    getSupabaseAdminClientMock.mockImplementation(defaultSupabaseClient);
  });

  it("blocks duplicate active launch when campaign is already SENDING", async () => {
    campaignMaybeSingleMock.mockResolvedValueOnce({
      data: {
        id: "camp-1",
        organizationId: "org-1",
        status: CampaignStatus.SENDING,
        targetListIds: [],
        targetTagIds: [],
        targetSegmentId: null,
      },
      error: null,
    });

    await expect(launchCampaign("org-1", "camp-1")).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
    } satisfies Partial<ApiError>);
  });
});

describe("launchCampaign messaging readiness", () => {
  beforeEach(() => {
    vi.mocked(evaluateMessagingReadiness).mockReset();
    vi.mocked(resolveCampaignRecipientContactIds).mockReset();
  });

  it("fails draft campaign when messaging is not ready", async () => {
    const baseRow = {
      id: "camp-1",
      organizationId: "org-1",
      status: CampaignStatus.DRAFT,
      body: "hi",
      name: null as string | null,
      targetListIds: ["list-1"],
      targetTagIds: [] as string[],
      targetSegmentId: null as string | null,
      sendingPhoneNumberId: null as string | null,
      lastError: null as string | null,
      launchedAt: null as string | null,
      completedAt: null as string | null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let campaignRow: typeof baseRow = { ...baseRow };

    vi.mocked(evaluateMessagingReadiness).mockResolvedValue({
      ready: false,
      reasons: ["TWILIO_ACCOUNT_SID is not set", "No default sender"],
    });
    vi.mocked(resolveCampaignRecipientContactIds).mockResolvedValue(["contact-1"]);

    getSupabaseAdminClientMock.mockImplementation(() => ({
      from: (table: string) => {
        if (table === "Campaign") {
          return {
            select: (cols: string, opts?: { count?: string; head?: boolean }) => {
              if (opts?.count === "exact" && opts?.head) {
                return {
                  eq: () => Promise.resolve({ count: 0, error: null }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: campaignRow, error: null }),
                  }),
                }),
              };
            },
            update: (payload: Record<string, unknown>) => ({
              eq: () => ({
                eq: () => ({
                  select: async () => {
                    campaignRow = { ...campaignRow, ...payload } as typeof campaignRow;
                    return { data: [{ id: campaignRow.id }], error: null };
                  },
                }),
              }),
            }),
          };
        }
        if (table === "List") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { id: "list-1" }, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "CampaignMessage") {
          return {
            select: () => ({
              eq: () => Promise.resolve({ count: 0, error: null }),
            }),
          };
        }
        if (table === "CampaignStatusTransition") {
          return {
            select: () => ({
              eq: () => ({
                order: async () => ({ data: [], error: null }),
              }),
            }),
            insert: async () => ({ error: null }),
          };
        }
        return {};
      },
    }));

    const result = await launchCampaign("org-1", "camp-1");

    expect(result.idempotentReplay).toBe(false);
    expect(result.campaign.status).toBe("FAILED");
    expect(result.campaign.lastError).toContain("TWILIO_ACCOUNT_SID");
    expect(vi.mocked(claimCampaignLaunchAndCreateOutboundRecords)).not.toHaveBeenCalled();
  });
});
