import { describe, expect, it } from "vitest";

describe("campaign send worker route", () => {
  it("GET returns 405", async () => {
    const { GET } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = GET();
    expect(res.status).toBe(405);
  });

  it("POST returns 503 when CAMPAIGN_SEND_WORKER_SECRET is unset", async () => {
    const prev = process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    const { POST } = await import("@/app/api/worker/campaign-send-jobs/route");
    const res = await POST(
      new Request("http://localhost/api/worker/campaign-send-jobs", {
        method: "POST",
      }),
    );
    expect(res.status).toBe(503);
    if (prev !== undefined) process.env.CAMPAIGN_SEND_WORKER_SECRET = prev;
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
