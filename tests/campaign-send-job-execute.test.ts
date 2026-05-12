import { beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignSendJobStatus, CampaignStatus } from "@/lib/enums/canonical";
import type { CampaignSendJobRow } from "@/lib/campaigns/campaign-send-job-service";

const cfg = vi.hoisted(() => ({
  campaignRow: null as Record<string, unknown> | null,
  messages: [] as Record<string, unknown>[],
  contacts: [] as Record<string, unknown>[],
  finalizeResult: { finalized: true as boolean },
  campaignSendJobUpdates: [] as unknown[],
}));

const abortMock = vi.hoisted(() => vi.fn());
const executeTwilioPhaseMock = vi.hoisted(() => vi.fn());
const finalizeMock = vi.hoisted(() =>
  vi.fn(async () => cfg.finalizeResult),
);

vi.mock("@/lib/campaigns/campaign-launch-execution", () => ({
  abortCampaignLaunchAsFailed: abortMock,
  executeCampaignTwilioSendPhase: executeTwilioPhaseMock,
  finalizeCampaignLaunchSuccess: finalizeMock,
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === "Campaign") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => ({
                  data: cfg.campaignRow,
                  error: null,
                })),
              })),
            })),
          })),
        };
      }
      if (table === "CampaignMessage") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn(async () => ({
                data: cfg.messages,
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === "Contact") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn(async () => ({
                data: cfg.contacts,
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === "CampaignSendJob") {
        return {
          update: vi.fn((payload: unknown) => {
            cfg.campaignSendJobUpdates.push(payload);
            return {
              eq: vi.fn(async () => ({ error: null })),
            };
          }),
        };
      }
      return {};
    },
  })),
}));

import { executeCampaignSendJobWork } from "@/lib/campaigns/campaign-send-job-service";

function baseJob(): CampaignSendJobRow {
  return {
    id: "job-1",
    organizationId: "org-1",
    campaignId: "camp-1",
    status: CampaignSendJobStatus.RUNNING,
    attemptCount: 1,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    lastError: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe("executeCampaignSendJobWork failure modes", () => {
  beforeEach(() => {
    cfg.campaignRow = null;
    cfg.messages = [];
    cfg.contacts = [];
    cfg.finalizeResult = { finalized: true };
    cfg.campaignSendJobUpdates = [];
    abortMock.mockReset();
    executeTwilioPhaseMock.mockReset();
    finalizeMock.mockReset();
    finalizeMock.mockImplementation(async () => cfg.finalizeResult);
  });

  it("marks job failed when campaign row is missing", async () => {
    cfg.campaignRow = null;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await executeCampaignSendJobWork(baseJob());

    expect(abortMock).not.toHaveBeenCalled();
    expect(executeTwilioPhaseMock).not.toHaveBeenCalled();
    expect(cfg.campaignSendJobUpdates.some((u) => (u as { status?: string }).status === "FAILED")).toBe(
      true,
    );
    expect(
      errSpy.mock.calls.some((c) =>
        String(c[0]).includes("campaign_send_job_campaign_missing"),
      ),
    ).toBe(true);
    errSpy.mockRestore();
  });

  it("marks job failed when campaign is not SENDING", async () => {
    cfg.campaignRow = {
      id: "camp-1",
      organizationId: "org-1",
      status: CampaignStatus.DRAFT,
      body: "hi",
      sendingPhoneNumberId: null,
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await executeCampaignSendJobWork(baseJob());

    expect(abortMock).not.toHaveBeenCalled();
    expect(executeTwilioPhaseMock).not.toHaveBeenCalled();
    expect(
      cfg.campaignSendJobUpdates.some((u) =>
        String((u as { lastError?: string }).lastError).includes(
          "campaign_not_sending",
        ),
      ),
    ).toBe(true);
    expect(
      errSpy.mock.calls.some((c) =>
        String(c[0]).includes("campaign_send_job_invalid_campaign_status"),
      ),
    ).toBe(true);
    errSpy.mockRestore();
  });

  it("marks job failed and aborts launch when there are zero campaign messages", async () => {
    cfg.campaignRow = {
      id: "camp-1",
      organizationId: "org-1",
      status: CampaignStatus.SENDING,
      body: "hi",
      sendingPhoneNumberId: null,
    };
    cfg.messages = [];

    await executeCampaignSendJobWork(baseJob());

    expect(abortMock).toHaveBeenCalledWith(
      "camp-1",
      "Send job had zero recipient rows.",
      "send_job_empty_messages",
    );
    expect(executeTwilioPhaseMock).not.toHaveBeenCalled();
    expect(
      cfg.campaignSendJobUpdates.some((u) =>
        String((u as { lastError?: string }).lastError).includes(
          "no_campaign_messages",
        ),
      ),
    ).toBe(true);
  });

  it("marks job failed when finalize does not apply (race or status drift)", async () => {
    cfg.campaignRow = {
      id: "camp-1",
      organizationId: "org-1",
      status: CampaignStatus.SENDING,
      body: "hi",
      sendingPhoneNumberId: null,
    };
    cfg.messages = [
      {
        id: "m1",
        contactId: "ct1",
        status: "PENDING",
        createdAt: new Date().toISOString(),
      },
    ];
    cfg.contacts = [{ id: "ct1", phoneE164: "+15551234567" }];
    cfg.finalizeResult = { finalized: false };

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await executeCampaignSendJobWork(baseJob());

    expect(executeTwilioPhaseMock).toHaveBeenCalled();
    expect(finalizeMock).toHaveBeenCalled();
    expect(
      cfg.campaignSendJobUpdates.some((u) =>
        String((u as { lastError?: string }).lastError).includes(
          "finalize_did_not_apply",
        ),
      ),
    ).toBe(true);
    expect(
      warnSpy.mock.calls.some((c) =>
        String(c[0]).includes("campaign_send_job_finalize_skipped"),
      ),
    ).toBe(true);
    warnSpy.mockRestore();
  });

  it("completes job when send + finalize succeed", async () => {
    cfg.campaignRow = {
      id: "camp-1",
      organizationId: "org-1",
      status: CampaignStatus.SENDING,
      body: "hi",
      sendingPhoneNumberId: "pn1",
    };
    cfg.messages = [
      {
        id: "m1",
        contactId: "ct1",
        status: "PENDING",
        createdAt: new Date().toISOString(),
      },
    ];
    cfg.contacts = [{ id: "ct1", phoneE164: "+15551234567" }];

    await executeCampaignSendJobWork(baseJob());

    expect(executeTwilioPhaseMock).toHaveBeenCalled();
    expect(finalizeMock).toHaveBeenCalled();
    expect(
      cfg.campaignSendJobUpdates.some(
        (u) => (u as { status?: string }).status === "COMPLETED",
      ),
    ).toBe(true);
  });
});
