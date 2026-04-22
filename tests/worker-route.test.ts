import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const batchMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ processed: number; lastJobId?: string }> => ({
    processed: 0,
  })),
);

vi.mock("@/lib/campaigns/campaign-send-job-service", () => ({
  runCampaignSendJobWorkerBatch: batchMock,
}));

describe("campaign send worker route", () => {
  let envSnapshot: Record<string, string | undefined>;

  beforeEach(() => {
    batchMock.mockClear();
    envSnapshot = {
      CAMPAIGN_SEND_WORKER_SECRET: process.env.CAMPAIGN_SEND_WORKER_SECRET,
      CRON_SECRET: process.env.CRON_SECRET,
    };
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    for (const k of ["CAMPAIGN_SEND_WORKER_SECRET", "CRON_SECRET"] as const) {
      const v = envSnapshot[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("GET returns 503 when neither worker nor cron secret is set", async () => {
    const { GET } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs"),
    );
    expect(res.status).toBe(503);
  });

  it("GET returns 401 when bearer does not match", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "correct-secret";
    const { GET } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer wrong" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("GET runs batch when bearer matches CAMPAIGN_SEND_WORKER_SECRET", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "correct-secret";
    const { GET } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer correct-secret" },
      }),
    );
    expect(res.status).toBe(200);
    expect(batchMock).toHaveBeenCalledTimes(1);
  });

  it("GET runs batch when bearer matches CRON_SECRET (Vercel Cron)", async () => {
    process.env.CRON_SECRET = "vercel-cron";
    const { GET } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer vercel-cron" },
      }),
    );
    expect(res.status).toBe(200);
    expect(batchMock).toHaveBeenCalledTimes(1);
  });

  it("POST returns 503 when neither secret is set", async () => {
    const { POST } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
      }),
    );
    expect(res.status).toBe(503);
  });

  it("POST returns 401 when bearer token does not match secret", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "correct-secret";
    const { POST } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: { authorization: "Bearer wrong" },
      }),
    );
    expect(res.status).toBe(401);
  });
});
