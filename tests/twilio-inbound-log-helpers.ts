import { expect } from "vitest";

/** Secret string placed in simulated SMS Body — must never appear in console output. */
export const TWILIO_INBOUND_TEST_SECRET_BODY =
  "SECRET_SMS_BODY_FOR_LOG_TEST_999";

/** Parse JSON lines emitted via `console.warn` / `console.error` spies. */
export function parseConsoleJsonPayloads(spy: {
  mock: { calls: unknown[][] };
}): { event?: string; [k: string]: unknown }[] {
  return spy.mock.calls.map((call) => {
    const raw = String(call[0]);
    try {
      return JSON.parse(raw) as { event?: string; [k: string]: unknown };
    } catch {
      return { _unparsed: raw };
    }
  });
}

export function assertLogsExcludeSecretBody(
  spies: { mock: { calls: unknown[][] } }[],
  secret: string,
): void {
  for (const spy of spies) {
    const joined = spy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(joined).not.toContain(secret);
  }
}

export function expectEventPresent(
  payloads: { event?: string }[],
  event: string,
): void {
  expect(payloads.some((p) => p.event === event)).toBe(true);
}
