import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetProductionEnvGateForTests,
  assertProductionRuntimeEnvOnce,
} from "@/lib/env/deployment";

/** TS marks `process.env.NODE_ENV` read-only; tests need to flip it. */
function setNodeEnvForTest(value: string | undefined) {
  const env = process.env as Record<string, string | undefined>;
  if (value === undefined) {
    Reflect.deleteProperty(env, "NODE_ENV");
  } else {
    env.NODE_ENV = value;
  }
}

describe("assertProductionRuntimeEnvOnce", () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    __resetProductionEnvGateForTests();
    saved.NODE_ENV = process.env.NODE_ENV;
    saved.NEXT_PHASE = process.env.NEXT_PHASE;
    saved.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
    saved.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    saved.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
    saved.TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
    saved.TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
    saved.TWILIO_WEBHOOK_BASE_URL = process.env.TWILIO_WEBHOOK_BASE_URL;
    saved.CAMPAIGN_SEND_WORKER_SECRET = process.env.CAMPAIGN_SEND_WORKER_SECRET;
    saved.CRON_SECRET = process.env.CRON_SECRET;
  });

  afterEach(() => {
    __resetProductionEnvGateForTests();
    setNodeEnvForTest(saved.NODE_ENV);
    if (saved.NEXT_PHASE === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = saved.NEXT_PHASE;
    if (saved.NEXT_PUBLIC_SUPABASE_URL === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = saved.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (saved.NEXT_PUBLIC_SUPABASE_ANON_KEY === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
    if (saved.SUPABASE_SERVICE_ROLE_KEY === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = saved.SUPABASE_SERVICE_ROLE_KEY;
    }
    const restore = (key: keyof typeof saved) => {
      const v = saved[key];
      if (v === undefined) delete process.env[key];
      else process.env[key] = v;
    };
    restore("TWILIO_ACCOUNT_SID");
    restore("TWILIO_AUTH_TOKEN");
    restore("TWILIO_WEBHOOK_BASE_URL");
    restore("CAMPAIGN_SEND_WORKER_SECRET");
    restore("CRON_SECRET");
  });

  it("does not throw outside production", () => {
    setNodeEnvForTest("development");
    expect(() => assertProductionRuntimeEnvOnce()).not.toThrow();
  });

  it("throws in production when service role key is missing", () => {
    setNodeEnvForTest("production");
    delete process.env.NEXT_PHASE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    expect(() => assertProductionRuntimeEnvOnce()).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  it("warns once when Twilio creds are missing in production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setNodeEnvForTest("production");
    delete process.env.NEXT_PHASE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CRON_SECRET;

    assertProductionRuntimeEnvOnce();
    const payloads = warn.mock.calls.map((c) => JSON.parse(c[0] as string));
    expect(
      payloads.some((p) => p.event === "textreach_production_twilio_missing"),
    ).toBe(true);
    expect(
      payloads.some(
        (p) => p.event === "textreach_production_twilio_webhook_base_missing",
      ),
    ).toBe(true);
    expect(
      payloads.some(
        (p) => p.event === "textreach_production_worker_secrets_missing",
      ),
    ).toBe(true);
    warn.mockRestore();
  });

  it("warns about webhook base and worker secrets but not Twilio when Twilio is set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setNodeEnvForTest("production");
    delete process.env.NEXT_PHASE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    delete process.env.TWILIO_WEBHOOK_BASE_URL;
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    delete process.env.CRON_SECRET;

    assertProductionRuntimeEnvOnce();
    const payloads = warn.mock.calls.map((c) => JSON.parse(c[0] as string));
    expect(
      payloads.some((p) => p.event === "textreach_production_twilio_missing"),
    ).toBe(false);
    expect(
      payloads.some(
        (p) => p.event === "textreach_production_twilio_webhook_base_missing",
      ),
    ).toBe(true);
    expect(
      payloads.some(
        (p) => p.event === "textreach_production_worker_secrets_missing",
      ),
    ).toBe(true);
    warn.mockRestore();
  });

  it("does not warn about worker secrets when CRON_SECRET is set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setNodeEnvForTest("production");
    delete process.env.NEXT_PHASE;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WEBHOOK_BASE_URL = "https://example.com";
    delete process.env.CAMPAIGN_SEND_WORKER_SECRET;
    process.env.CRON_SECRET = "cron-secret";

    assertProductionRuntimeEnvOnce();
    const payloads = warn.mock.calls.map((c) => JSON.parse(c[0] as string));
    expect(
      payloads.some(
        (p) => p.event === "textreach_production_worker_secrets_missing",
      ),
    ).toBe(false);
    warn.mockRestore();
  });
});
