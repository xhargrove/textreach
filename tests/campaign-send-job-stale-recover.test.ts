import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selectOrMock = vi.hoisted(() => vi.fn());
const updateStaleMock = vi.hoisted(() => vi.fn());
const updatePayloads = vi.hoisted(() => [] as unknown[]);

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table !== "CampaignSendJob") return {};
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: selectOrMock,
          })),
        })),
        update: vi.fn((payload: unknown) => {
          updatePayloads.push(payload);
          return {
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: updateStaleMock,
              })),
            })),
          };
        }),
      };
    },
  })),
}));

import { recoverStaleRunningCampaignSendJobs } from "@/lib/campaigns/campaign-send-job-service";
import { CampaignSendJobStatus } from "@/lib/enums/canonical";

describe("recoverStaleRunningCampaignSendJobs", () => {
  let snapshotRecover: string | undefined;
  let snapshotStaleMs: string | undefined;

  beforeEach(() => {
    snapshotRecover = process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE;
    snapshotStaleMs = process.env.CAMPAIGN_SEND_JOB_STALE_MS;
    delete process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE;
    delete process.env.CAMPAIGN_SEND_JOB_STALE_MS;
    selectOrMock.mockReset();
    updateStaleMock.mockReset();
    updatePayloads.length = 0;
  });

  afterEach(() => {
    if (snapshotRecover === undefined) delete process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE;
    else process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE = snapshotRecover;
    if (snapshotStaleMs === undefined) delete process.env.CAMPAIGN_SEND_JOB_STALE_MS;
    else process.env.CAMPAIGN_SEND_JOB_STALE_MS = snapshotStaleMs;
  });

  it("returns 0 when recovery env flag is not true", async () => {
    process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE = "false";
    expect(await recoverStaleRunningCampaignSendJobs()).toBe(0);
    expect(selectOrMock).not.toHaveBeenCalled();
  });

  it("requeues stale RUNNING jobs and logs when enabled", async () => {
    process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE = "true";
    process.env.CAMPAIGN_SEND_JOB_STALE_MS = "300000";

    selectOrMock.mockResolvedValueOnce({
      data: [{ id: "stale-job" }],
      error: null,
    });
    updateStaleMock.mockResolvedValueOnce({
      data: [{ id: "stale-job" }],
      error: null,
    });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const n = await recoverStaleRunningCampaignSendJobs();
    expect(n).toBe(1);
    expect(updateStaleMock).toHaveBeenCalled();
    expect(updatePayloads[0]).toMatchObject({
      status: CampaignSendJobStatus.PENDING,
      lastError: "recovered_stale_running",
    });
    expect(
      warnSpy.mock.calls.some((c) =>
        String(c[0]).includes("campaign_send_job_stale_recovered"),
      ),
    ).toBe(true);

    warnSpy.mockRestore();
  });
});
