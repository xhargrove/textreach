import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runBatchMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/campaigns/campaign-send-job-service", () => ({
  runCampaignSendJobWorkerBatch: (...args: unknown[]) => runBatchMock(...args),
}));

import { GET, POST } from "@/app/api/worker/campaign-send-jobs/route";

describe("campaign send worker route", () => {
  let snapshot: Record<string, string | undefined>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    snapshot = {
      CAMPAIGN_SEND_WORKER_SECRET: process.env.CAMPAIGN_SEND_WORKER_SECRET,
      CRON_SECRET: process.env.CRON_SECRET,
    };
    runBatchMock.mockReset();
    runBatchMock.mockResolvedValue({ processed: 0 });
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    for (const k of ["CAMPAIGN_SEND_WORKER_SECRET", "CRON_SECRET"] as const) {
      const v = snapshot[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("returns 503 and logs when no worker secrets are configured", async () => {
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CRON_SECRET;

    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs"),
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(errorSpy).toHaveBeenCalled();
    const logged = errorSpy.mock.calls.map((call: readonly unknown[]) =>
      String(call[0]),
    );
    expect(
      logged.some((line: string) => line.includes("campaign_send_worker_secret_missing")),
    ).toBe(true);
    expect(runBatchMock).not.toHaveBeenCalled();
  });

  it("GET uses CRON_SECRET when both secrets are set", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "worker-x";
    process.env.CRON_SECRET = "cron-x";

    const ok = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer cron-x" },
      }),
    );
    expect(ok.status).toBe(200);
    expect(runBatchMock).toHaveBeenCalledWith(5);

    const bad = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer worker-x" },
      }),
    );
    expect(bad.status).toBe(401);
    expect(warnSpy).toHaveBeenCalled();
    const warns = warnSpy.mock.calls.map((call: readonly unknown[]) =>
      String(call[0]),
    );
    expect(
      warns.some((line: string) => line.includes("campaign_send_worker_unauthorized")),
    ).toBe(true);
  });

  it("POST uses CAMPAIGN_SEND_WORKER_SECRET when both secrets are set", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "worker-x";
    process.env.CRON_SECRET = "cron-x";

    const ok = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer worker-x",
          "content-type": "application/json",
        },
        body: JSON.stringify({ maxJobs: 12 }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(runBatchMock).toHaveBeenCalledWith(12);

    const bad = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer cron-x",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(bad.status).toBe(401);
  });

  it("POST forwards maxJobs JSON value to batch runner (clamping is internal to the service)", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "w";
    delete process.env.CRON_SECRET;

    await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer w",
          "content-type": "application/json",
        },
        body: JSON.stringify({ maxJobs: 900 }),
      }),
    );
    expect(runBatchMock).toHaveBeenCalledWith(900);
  });

  it("POST ignores invalid maxJobs shape and defaults to 5", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "w";

    await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer w",
          "content-type": "application/json",
        },
        body: JSON.stringify({ maxJobs: "not-a-number" }),
      }),
    );
    expect(runBatchMock).toHaveBeenCalledWith(5);

    await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer w",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(runBatchMock).toHaveBeenLastCalledWith(5);
  });

  it("POST tolerates empty or invalid JSON body", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "w";

    const res = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
        headers: {
          authorization: "Bearer w",
          "content-type": "application/json",
        },
        body: "{",
      }),
    );
    expect(res.status).toBe(200);
    expect(runBatchMock).toHaveBeenCalledWith(5);
  });

  it("GET accepts worker secret when CRON_SECRET is unset", async () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "solo-worker";
    delete process.env.CRON_SECRET;

    const res = await GET(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        headers: { authorization: "Bearer solo-worker" },
      }),
    );
    expect(res.status).toBe(200);
    expect(runBatchMock).toHaveBeenCalledWith(5);
  });
});
