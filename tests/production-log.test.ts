import { describe, expect, it, vi } from "vitest";
import {
  shortIdForLog,
  truncateForLog,
  logProductionAlert,
} from "@/lib/observability/production-log";

describe("production-log helpers", () => {
  it("truncateForLog caps length", () => {
    const long = "x".repeat(500);
    expect(truncateForLog(long, 100).length).toBeLessThanOrEqual(101);
    expect(truncateForLog("short")).toBe("short");
  });

  it("shortIdForLog returns suffix without exposing full id", () => {
    expect(shortIdForLog("clxxxxxxxxxxxxxxxxxxxxxxxx", 4)).toBe("xxxx");
    expect(shortIdForLog("ab")).toBe("ab");
    expect(shortIdForLog(null)).toBeUndefined();
  });

  it("logProductionAlert emits JSON with severity alert", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logProductionAlert({
      event: "test_alert",
      organizationId: "org-1",
    });
    expect(spy).toHaveBeenCalledOnce();
    const line = String(spy.mock.calls[0]?.[0]);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed.severity).toBe("alert");
    expect(parsed.event).toBe("test_alert");
    expect(parsed.service).toBe("textreach");
    spy.mockRestore();
  });
});
