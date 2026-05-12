import { tryTwilioEnv } from "@/lib/messaging/twilio-env";

declare global {
  var __TEXTREACH_ENV_ASSERTED: boolean | undefined;
  var __TEXTREACH_TWILIO_WARNED: boolean | undefined;
  var __TEXTREACH_TWILIO_WEBHOOK_URL_WARNED: boolean | undefined;
  var __TEXTREACH_WORKER_SECRET_WARNED: boolean | undefined;
}

/**
 * Production runtime environment checks invoked from `proxy.ts` on each matched request
 * (until the singleton succeeds once).
 *
 * | Severity | Variables |
 * |----------|-----------|
 * | **Fatal** (throws, first prod request) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
 * | **Warn once** | Twilio `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` missing; `TWILIO_WEBHOOK_BASE_URL` missing (inbound signature reliability); neither `CAMPAIGN_SEND_WORKER_SECRET` nor `CRON_SECRET` (campaign queue drain beyond launch `after()`) |
 *
 * **Client exposure**: only `NEXT_PUBLIC_*` may appear in the browser bundle; service role, Twilio,
 * and worker secrets are server-only (`lib/supabase/config.ts` vs `lib/supabase/env-public.ts`).
 *
 * **Vercel Cron** (`vercel.json`): set `CRON_SECRET` in the project env; optional `CAMPAIGN_SEND_WORKER_SECRET` for manual POST.
 */

function missingKeys(): string[] {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  const hasPublishable =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!hasPublishable) {
    missing.push(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    missing.push("SUPABASE_SERVICE_ROLE_KEY");
  }
  return missing;
}

function workerSecretsPresent(): boolean {
  return Boolean(
    process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim() ||
      process.env.CRON_SECRET?.trim(),
  );
}

/**
 * Validates required Supabase env once per Node/serverless instance in production.
 * Call from `proxy.ts` so misconfigured production deploys fail on first request with a clear error.
 *
 * Twilio / webhook base URL / worker secrets: warned once when missing (SMS or cron may be degraded).
 */
export function assertProductionRuntimeEnvOnce(): void {
  if (process.env.NODE_ENV !== "production") {
    return;
  }
  // Avoid failing during Next compile phases if this hook is ever evaluated there.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  if (globalThis.__TEXTREACH_ENV_ASSERTED) {
    return;
  }

  const missing = missingKeys();
  if (missing.length > 0) {
    const msg = `TextReach production misconfiguration: missing ${missing.join(", ")}`;
    console.error(JSON.stringify({ event: "textreach_env_fatal", missing }));
    throw new Error(msg);
  }

  globalThis.__TEXTREACH_ENV_ASSERTED = true;

  if (!globalThis.__TEXTREACH_TWILIO_WARNED && tryTwilioEnv() === null) {
    globalThis.__TEXTREACH_TWILIO_WARNED = true;
    console.warn(
      JSON.stringify({
        event: "textreach_production_twilio_missing",
        message:
          "TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not set — outbound/inbound SMS will not work until configured.",
      }),
    );
  }

  if (
    !globalThis.__TEXTREACH_TWILIO_WEBHOOK_URL_WARNED &&
    !process.env.TWILIO_WEBHOOK_BASE_URL?.trim()
  ) {
    globalThis.__TEXTREACH_TWILIO_WEBHOOK_URL_WARNED = true;
    console.warn(
      JSON.stringify({
        event: "textreach_production_twilio_webhook_base_missing",
        message:
          "TWILIO_WEBHOOK_BASE_URL is not set — inbound SMS signature validation uses request URL / Host; set explicit origin in production for stable Twilio validation.",
      }),
    );
  }

  if (!globalThis.__TEXTREACH_WORKER_SECRET_WARNED && !workerSecretsPresent()) {
    globalThis.__TEXTREACH_WORKER_SECRET_WARNED = true;
    console.warn(
      JSON.stringify({
        event: "textreach_production_worker_secrets_missing",
        message:
          "Neither CAMPAIGN_SEND_WORKER_SECRET nor CRON_SECRET is set — campaign send jobs may rely only on launch-time after(); configure worker + Vercel Cron for reliable queue drain.",
      }),
    );
  }
}

/** Test-only: reset singleton gates. */
export function __resetProductionEnvGateForTests(): void {
  globalThis.__TEXTREACH_ENV_ASSERTED = false;
  globalThis.__TEXTREACH_TWILIO_WARNED = false;
  globalThis.__TEXTREACH_TWILIO_WEBHOOK_URL_WARNED = false;
  globalThis.__TEXTREACH_WORKER_SECRET_WARNED = false;
}
