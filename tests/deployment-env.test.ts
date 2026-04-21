import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
});
