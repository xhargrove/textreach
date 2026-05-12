import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({ from: vi.fn(), auth: {} })),
}));

vi.mock("@/lib/auth/register-account", () => ({
  registerOrganizationOwner: vi.fn(() =>
    Promise.resolve({ userId: "user-1", organizationId: "org-1" }),
  ),
}));

import { registerOrganizationOwner } from "@/lib/auth/register-account";
import { POST } from "@/app/api/auth/register/route";

describe("POST /api/auth/register", () => {
  beforeEach(() => {
    process.env.REGISTER_RATE_LIMIT_DISABLED = "1";
    vi.mocked(registerOrganizationOwner).mockClear();
  });

  afterEach(() => {
    delete process.env.REGISTER_RATE_LIMIT_DISABLED;
  });

  it("returns 400 for invalid JSON", async () => {
    const res = await POST(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-json",
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(registerOrganizationOwner).not.toHaveBeenCalled();
  });

  it("returns 400 for validation errors", async () => {
    const res = await POST(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "",
          email: "not-an-email",
          password: "short",
          organizationName: "OK",
        }),
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(registerOrganizationOwner).not.toHaveBeenCalled();
  });

  it("returns 201 when registration succeeds", async () => {
    const res = await POST(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Ada",
          email: "ada@example.com",
          password: "password99",
          organizationName: "Example Org",
        }),
      }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.data).toEqual({ userId: "user-1", organizationId: "org-1" });
    expect(registerOrganizationOwner).toHaveBeenCalledOnce();
  });
});
