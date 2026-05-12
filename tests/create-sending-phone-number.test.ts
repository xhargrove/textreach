import { describe, expect, it, vi } from "vitest";

const insertMock = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn((_cols, opts?: { count?: string; head?: boolean }) => {
        if (opts?.count === "exact" && opts?.head) {
          return {
            eq: vi.fn(async () => ({ count: 0, error: null })),
          };
        }
        throw new Error("unexpected select");
      }),
      update: vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      })),
      insert: insertMock.mockImplementation((payload: Record<string, unknown>) => ({
        select: vi.fn(() => ({
          single: async () => ({
            data: {
              id: payload.id,
              organizationId: payload.organizationId,
              e164: payload.e164,
              label: payload.label,
              twilioSid: payload.twilioSid,
              isDefault: payload.isDefault,
              createdAt: payload.createdAt,
              updatedAt: payload.updatedAt,
            },
            error: null,
          }),
        })),
      })),
    })),
  })),
}));

import { createSendingPhoneNumber } from "@/lib/messaging/messaging-service";

describe("createSendingPhoneNumber", () => {
  it("passes a generated id and timestamps into insert (Postgres has no default on id)", async () => {
    const dto = await createSendingPhoneNumber("org-1", { e164Raw: "+15551234567" });
    expect(insertMock).toHaveBeenCalledTimes(1);
    const row = insertMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(row).toBeDefined();
    expect(typeof row.id).toBe("string");
    expect(row.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(row.organizationId).toBe("org-1");
    expect(row.e164).toBe("+15551234567");
    expect(row.isDefault).toBe(true);
    expect(row.createdAt).toBe(row.updatedAt);
    expect(dto.id).toBe(row.id);
    expect(dto.e164).toBe("+15551234567");
  });
});
