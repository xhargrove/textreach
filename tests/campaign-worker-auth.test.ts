import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isCampaignWorkerAuthorized,
  isCampaignWorkerConfigured,
} from "@/lib/worker/campaign-worker-auth";

describe("campaign worker auth helpers", () => {
  let snapshot: Record<string, string | undefined>;

  beforeEach(() => {
    snapshot = {
      CAMPAIGN_SEND_WORKER_SECRET: process.env.CAMPAIGN_SEND_WORKER_SECRET,
      CRON_SECRET: process.env.CRON_SECRET,
    };
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    for (const k of ["CAMPAIGN_SEND_WORKER_SECRET", "CRON_SECRET"] as const) {
      const v = snapshot[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("isCampaignWorkerConfigured is true when CAMPAIGN_SEND_WORKER_SECRET is set", () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "w";
    expect(isCampaignWorkerConfigured()).toBe(true);
  });

  it("isCampaignWorkerConfigured is true when only CRON_SECRET is set", () => {
    process.env.CRON_SECRET = "c";
    expect(isCampaignWorkerConfigured()).toBe(true);
  });

  it("isCampaignWorkerAuthorized accepts worker secret", () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "secret-a";
    const req = new Request("http://localhost", {
      headers: { authorization: "Bearer secret-a" },
    });
    expect(isCampaignWorkerAuthorized(req)).toBe(true);
  });

  it("isCampaignWorkerAuthorized accepts cron secret when set", () => {
    process.env.CRON_SECRET = "cron-only";
    const req = new Request("http://localhost", {
      headers: { authorization: "Bearer cron-only" },
    });
    expect(isCampaignWorkerAuthorized(req)).toBe(true);
  });
});
