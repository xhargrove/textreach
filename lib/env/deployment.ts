import { tryTwilioEnv } from "@/lib/messaging/twilio-env";

declare global {
  var __TEXTREACH_ENV_ASSERTED: boolean | undefined;
  var __TEXTREACH_TWILIO_WARNED: boolean | undefined;
}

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

/**
 * Validates required Supabase env once per Node/serverless instance in production.
 * Call from `proxy.ts` so misconfigured production deploys fail on first request with a clear error.
 *
 * Twilio is warned once if missing (contacts/campaigns UI can work without SMS).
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
}

/** Test-only: reset singleton gates. */
export function __resetProductionEnvGateForTests(): void {
  globalThis.__TEXTREACH_ENV_ASSERTED = false;
  globalThis.__TEXTREACH_TWILIO_WARNED = false;
}
