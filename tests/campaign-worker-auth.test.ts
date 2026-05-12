import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isCampaignWorkerAuthorized,
  isCampaignWorkerConfigured,
} from "@/lib/worker/campaign-worker-auth";

function req(authHeader: string) {
  return new Request("http://localhost", {
    headers: { authorization: authHeader },
  });
}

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

  it("isCampaignWorkerConfigured is false when whitespace-only secrets", () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "   ";
    process.env.CRON_SECRET = "\t";
    expect(isCampaignWorkerConfigured()).toBe(false);
  });

  describe("single secret (backward compatible on both verbs)", () => {
    it("accepts worker secret on cron and manual modes", () => {
      process.env.CAMPAIGN_SEND_WORKER_SECRET = "only-worker";
      expect(
        isCampaignWorkerAuthorized(req("Bearer only-worker"), "cron"),
      ).toBe(true);
      expect(
        isCampaignWorkerAuthorized(req("Bearer only-worker"), "manual"),
      ).toBe(true);
    });

    it("accepts cron secret on cron and manual modes", () => {
      process.env.CRON_SECRET = "only-cron";
      expect(
        isCampaignWorkerAuthorized(req("Bearer only-cron"), "cron"),
      ).toBe(true);
      expect(
        isCampaignWorkerAuthorized(req("Bearer only-cron"), "manual"),
      ).toBe(true);
    });
  });

  describe("both secrets set (GET=cron, POST=manual separation)", () => {
    beforeEach(() => {
      process.env.CAMPAIGN_SEND_WORKER_SECRET = "worker-key";
      process.env.CRON_SECRET = "cron-key";
    });

    it("cron mode accepts only CRON_SECRET", () => {
      expect(
        isCampaignWorkerAuthorized(req("Bearer cron-key"), "cron"),
      ).toBe(true);
      expect(
        isCampaignWorkerAuthorized(req("Bearer worker-key"), "cron"),
      ).toBe(false);
    });

    it("manual mode accepts only CAMPAIGN_SEND_WORKER_SECRET", () => {
      expect(
        isCampaignWorkerAuthorized(req("Bearer worker-key"), "manual"),
      ).toBe(true);
      expect(
        isCampaignWorkerAuthorized(req("Bearer cron-key"), "manual"),
      ).toBe(false);
    });
  });

  it("rejects missing or non-Bearer authorization", () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "w";
    expect(
      isCampaignWorkerAuthorized(new Request("http://localhost"), "manual"),
    ).toBe(false);
    expect(
      isCampaignWorkerAuthorized(
        new Request("http://localhost", {
          headers: { authorization: "Basic dGVzdA==" },
        }),
        "manual",
      ),
    ).toBe(false);
    expect(
      isCampaignWorkerAuthorized(
        new Request("http://localhost", {
          headers: { authorization: "Bearer wrong" },
        }),
        "manual",
      ),
    ).toBe(false);
  });

  it("Bearer comparison is case-insensitive on prefix only", () => {
    process.env.CAMPAIGN_SEND_WORKER_SECRET = "tok";
    expect(
      isCampaignWorkerAuthorized(req("bearer tok"), "manual"),
    ).toBe(true);
  });
});
