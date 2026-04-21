import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { orgApiJson } from "@/lib/api/org-client";
import { runApi } from "@/lib/api/route-handler";

describe("orgApiJson fail-closed behavior", () => {
  it("rejects invalid success envelope without data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ nope: true }),
      }),
    );

    const result = await orgApiJson("/api/test", z.object({ value: z.string() }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_RESPONSE_ENVELOPE");
    }
  });

  it("rejects schema mismatch in data payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ data: { value: 123 } }),
      }),
    );

    const result = await orgApiJson("/api/test", z.object({ value: z.string() }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_RESPONSE_ENVELOPE");
    }
  });
});

describe("runApi error responses", () => {
  it("returns requestRef for unhandled errors", async () => {
    const res = await runApi(async () => {
      throw new Error("boom");
    });

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.details.requestRef).toEqual(expect.any(String));
  });

  it("returns zod issues details for validation failures", async () => {
    const res = await runApi(async () => {
      z.object({ name: z.string() }).parse({ name: 42 });
      return new Response("ok");
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(body.error.details.issues)).toBe(true);
    expect(body.error.details.issues[0]).toMatchObject({
      path: ["name"],
      code: expect.any(String),
      message: expect.any(String),
    });
  });
});
