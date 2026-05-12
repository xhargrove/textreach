import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { registerOrganizationOwner } from "@/lib/auth/register-account";

function adminMock(opts: {
  existingEmail?: boolean;
  authDuplicate?: boolean;
  userInsertError?: { code?: string; message?: string } | null;
  orgInsertError?: { code?: string; message?: string } | null;
  membershipInsertError?: { code?: string; message?: string } | null;
}) {
  const calls: string[] = [];
  const authUserId = "11111111-1111-1111-1111-111111111111";
  const deleteAuth = vi.fn(async () => {
    calls.push("auth_delete");
    return { data: {}, error: null };
  });

  const baseFrom = (table: string) => {
    if (table === "User") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: opts.existingEmail ? { id: "existing" } : null,
              error: null,
            }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => {
              calls.push("user_insert");
              if (opts.userInsertError) {
                return { data: null, error: opts.userInsertError };
              }
              return {
                data: { id: "22222222-2222-2222-2222-222222222222" },
                error: null,
              };
            },
          }),
        }),
        delete: () => ({
          eq: () => {
            calls.push("user_delete");
            return Promise.resolve({ error: null });
          },
        }),
      };
    }
    if (table === "Organization") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: async () => {
              calls.push("org_insert");
              if (opts.orgInsertError) {
                return { data: null, error: opts.orgInsertError };
              }
              return {
                data: { id: "33333333-3333-3333-3333-333333333333" },
                error: null,
              };
            },
          }),
        }),
        delete: () => ({
          eq: () => {
            calls.push("org_delete");
            return Promise.resolve({ error: null });
          },
        }),
      };
    }
    if (table === "Membership") {
      return {
        insert: vi.fn(async () => {
          calls.push("membership_insert");
          return { error: opts.membershipInsertError ?? null };
        }),
      };
    }
    return {};
  };

  const admin = {
    auth: {
      admin: {
        createUser: vi.fn(async () => {
          calls.push("auth_create");
          if (opts.authDuplicate) {
            return {
              data: { user: null },
              error: { message: "User already registered", status: 422 },
            };
          }
          return {
            data: { user: { id: authUserId } },
            error: null,
          };
        }),
        deleteUser: deleteAuth,
      },
    },
    from: vi.fn(baseFrom),
  };

  return {
    admin: admin as unknown as SupabaseClient<Database>,
    calls,
    deleteAuth,
  };
}

describe("registerOrganizationOwner", () => {
  it("throws CONFLICT when email exists in User table", async () => {
    const { admin, calls, deleteAuth } = adminMock({ existingEmail: true });
    await expect(
      registerOrganizationOwner(admin, {
        name: "A",
        email: "a@b.com",
        password: "password12",
        organizationName: "Org",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls).toEqual([]);
    expect(deleteAuth).not.toHaveBeenCalled();
  });

  it("throws CONFLICT when Supabase Auth reports duplicate user", async () => {
    const { admin, calls, deleteAuth } = adminMock({ authDuplicate: true });
    await expect(
      registerOrganizationOwner(admin, {
        name: "A",
        email: "new@b.com",
        password: "password12",
        organizationName: "Org",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls).toContain("auth_create");
    expect(deleteAuth).not.toHaveBeenCalled();
  });

  it("rolls back auth user when organization insert fails after user row", async () => {
    const { admin, calls, deleteAuth } = adminMock({
      orgInsertError: { message: "db exploded" },
    });
    await expect(
      registerOrganizationOwner(admin, {
        name: "A",
        email: "new@b.com",
        password: "password12",
        organizationName: "Org",
      }),
    ).rejects.toThrow();
    expect(calls).toContain("user_insert");
    expect(calls).toContain("org_insert");
    expect(calls).toContain("user_delete");
    expect(deleteAuth).toHaveBeenCalled();
  });

  it("rolls back org, user, and auth when membership insert fails", async () => {
    const { admin, calls, deleteAuth } = adminMock({
      membershipInsertError: { message: "constraint" },
    });
    await expect(
      registerOrganizationOwner(admin, {
        name: "A",
        email: "new@b.com",
        password: "password12",
        organizationName: "Org",
      }),
    ).rejects.toThrow();
    expect(calls).toContain("membership_insert");
    expect(calls).toContain("org_delete");
    expect(calls).toContain("user_delete");
    expect(deleteAuth).toHaveBeenCalled();
  });

  it("returns ids on success", async () => {
    const { admin } = adminMock({});
    const r = await registerOrganizationOwner(admin, {
      name: "A",
      email: "ok@b.com",
      password: "password12",
      organizationName: "Org",
    });
    expect(r.userId).toBe("22222222-2222-2222-2222-222222222222");
    expect(r.organizationId).toBe("33333333-3333-3333-3333-333333333333");
  });

  it("maps user unique violation to CONFLICT and rolls back auth", async () => {
    const { admin, deleteAuth } = adminMock({
      userInsertError: { code: "23505", message: "duplicate key" },
    });
    await expect(
      registerOrganizationOwner(admin, {
        name: "A",
        email: "race@b.com",
        password: "password12",
        organizationName: "Org",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(deleteAuth).toHaveBeenCalled();
  });
});
