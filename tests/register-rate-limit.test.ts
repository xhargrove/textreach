import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { NextResponse } from "next/server";
import {
  clearRegisterRateLimitTestMode,
  consumeRegisterRateSlot,
  checkRegisterRateLimit,
  resetRegisterRateLimitBucketsForTests,
} from "@/lib/auth/register-rate-limit";

describe("consumeRegisterRateSlot", () => {
  it("allows exactly max requests per IP then blocks until window resets", () => {
    const store = new Map();
    const ip = "203.0.113.10";
    const max = 3;
    const windowMs = 60_000;
    const t0 = 1_000_000;

    expect(consumeRegisterRateSlot(ip, max, windowMs, t0, store).allowed).toBe(true);
    expect(consumeRegisterRateSlot(ip, max, windowMs, t0 + 10, store).allowed).toBe(true);
    expect(consumeRegisterRateSlot(ip, max, windowMs, t0 + 20, store).allowed).toBe(true);

    const blocked = consumeRegisterRateSlot(ip, max, windowMs, t0 + 30, store);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    }

    const tAfter = t0 + windowMs + 1;
    expect(consumeRegisterRateSlot(ip, max, windowMs, tAfter, store).allowed).toBe(true);
  });

  it("tracks different IPs independently", () => {
    const store = new Map();
    const max = 1;
    const windowMs = 120_000;
    const t = 5_000_000;
    expect(consumeRegisterRateSlot("10.0.0.1", max, windowMs, t, store).allowed).toBe(true);
    expect(consumeRegisterRateSlot("10.0.0.1", max, windowMs, t + 1, store).allowed).toBe(false);
    expect(consumeRegisterRateSlot("10.0.0.2", max, windowMs, t + 1, store).allowed).toBe(true);
  });
});

describe("checkRegisterRateLimit", () => {
  const prev = {
    max: process.env.REGISTER_RATE_LIMIT_MAX,
    window: process.env.REGISTER_RATE_LIMIT_WINDOW_SEC,
    disabled: process.env.REGISTER_RATE_LIMIT_DISABLED,
  };

  beforeEach(() => {
    resetRegisterRateLimitBucketsForTests();
    process.env.REGISTER_RATE_LIMIT_DISABLED = "0";
    process.env.REGISTER_RATE_LIMIT_MAX = "2";
    process.env.REGISTER_RATE_LIMIT_WINDOW_SEC = "3600";
  });

  afterEach(() => {
    clearRegisterRateLimitTestMode();
    if (prev.max === undefined) delete process.env.REGISTER_RATE_LIMIT_MAX;
    else process.env.REGISTER_RATE_LIMIT_MAX = prev.max;
    if (prev.window === undefined) delete process.env.REGISTER_RATE_LIMIT_WINDOW_SEC;
    else process.env.REGISTER_RATE_LIMIT_WINDOW_SEC = prev.window;
    if (prev.disabled === undefined) delete process.env.REGISTER_RATE_LIMIT_DISABLED;
    else process.env.REGISTER_RATE_LIMIT_DISABLED = prev.disabled;
  });

  it("returns null until limit exceeded then 429 with Retry-After", async () => {
    const req = new Request("https://example.com/api/auth/register", {
      headers: { "x-forwarded-for": "198.51.100.7" },
    });
    const fixedNow = 10_000_000;

    expect(checkRegisterRateLimit(req, fixedNow)).toBeNull();
    expect(checkRegisterRateLimit(req, fixedNow + 1)).toBeNull();

    const blocked = checkRegisterRateLimit(req, fixedNow + 2);
    expect(blocked).toBeInstanceOf(NextResponse);
    if (blocked instanceof NextResponse) {
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get("Retry-After")).toBeTruthy();
      expect(blocked.headers.get("X-RateLimit-Limit")).toBe("2");
      expect(blocked.headers.get("X-TextReach-RateLimit-Scope")).toBe("register");
      const body = await blocked.json();
      expect(body.error.code).toBe("RATE_LIMITED");
    }
  });
});
