import { NextResponse } from "next/server";
import { errorBody } from "@/lib/api/errors";

/**
 * Registration rate limiting (abuse resistance).
 *
 * **Production:** Prefer edge/WAF rules (Cloudflare Rate Limiting, Vercel Firewall, AWS WAF)
 * in front of `POST /api/auth/register` for consistent enforcement across instances.
 * This module provides an in-app fallback and composable limits you can mirror at the edge.
 *
 * Configure via env:
 * - `REGISTER_RATE_LIMIT_MAX` — max successful checks per IP per window (default 10)
 * - `REGISTER_RATE_LIMIT_WINDOW_SEC` — window length in seconds (default 3600)
 * - `REGISTER_RATE_LIMIT_DISABLED=1` — skip limits (e.g. local dev / tests)
 *
 * Response hints for proxies and clients:
 * - `Retry-After` — seconds until the current window resets
 * - `X-RateLimit-Limit` / `X-RateLimit-Remaining` — align with common edge patterns
 *
 * For multi-instance deployments, mirror these limits on your edge/WAF (same approximate max/window).
 */

type Bucket = { count: number; resetAt: number };

const globalBuckets = new Map<string, Bucket>();

let testBuckets: Map<string, Bucket> | null = null;

/** Vitest: isolate bucket state between tests. */
export function resetRegisterRateLimitBucketsForTests() {
  testBuckets = new Map();
}

export function clearRegisterRateLimitTestMode() {
  testBuckets = null;
}

function buckets(): Map<string, Bucket> {
  return testBuckets ?? globalBuckets;
}

export function getRegisterRateLimitConfigFromEnv(): {
  max: number;
  windowMs: number;
  disabled: boolean;
} {
  const disabled = process.env.REGISTER_RATE_LIMIT_DISABLED === "1";
  const max = Number(process.env.REGISTER_RATE_LIMIT_MAX ?? 10);
  const windowSec = Number(process.env.REGISTER_RATE_LIMIT_WINDOW_SEC ?? 3600);
  const safeMax = Number.isFinite(max) && max >= 1 ? Math.min(Math.floor(max), 10_000) : 10;
  const safeWindowSec =
    Number.isFinite(windowSec) && windowSec >= 1
      ? Math.min(Math.floor(windowSec), 86_400)
      : 3600;
  return { max: safeMax, windowMs: safeWindowSec * 1000, disabled };
}

/** Best-effort client IP for HTTP servers behind proxies. */
export function getRegisterClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  return "unknown";
}

export type RegisterRateConsumeResult =
  | { allowed: true; remaining: number; limit: number; resetAt: number }
  | { allowed: false; retryAfterSec: number; limit: number; resetAt: number };

/**
 * Fixed-window counter per IP. Exported for unit tests (deterministic `nowMs`).
 */
export function consumeRegisterRateSlot(
  ip: string,
  max: number,
  windowMs: number,
  nowMs: number,
  store: Map<string, Bucket>,
): RegisterRateConsumeResult {
  let b = store.get(ip);
  if (!b || nowMs >= b.resetAt) {
    b = { count: 0, resetAt: nowMs + windowMs };
    store.set(ip, b);
  }

  if (b.count >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((b.resetAt - nowMs) / 1000));
    return { allowed: false, retryAfterSec, limit: max, resetAt: b.resetAt };
  }

  b.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, max - b.count),
    limit: max,
    resetAt: b.resetAt,
  };
}

export function checkRegisterRateLimit(
  request: Request,
  nowMs: number = Date.now(),
): NextResponse | null {
  const cfg = getRegisterRateLimitConfigFromEnv();
  if (cfg.disabled) return null;

  const ip = getRegisterClientIp(request);
  const result = consumeRegisterRateSlot(ip, cfg.max, cfg.windowMs, nowMs, buckets());

  if (result.allowed) {
    return null;
  }

  return NextResponse.json(errorBody("RATE_LIMITED", "Too many registration attempts. Try again later."), {
    status: 429,
    headers: {
      "Retry-After": String(result.retryAfterSec),
      "X-RateLimit-Limit": String(result.limit),
      "X-RateLimit-Remaining": "0",
      "X-TextReach-RateLimit-Scope": "register",
    },
  });
}
