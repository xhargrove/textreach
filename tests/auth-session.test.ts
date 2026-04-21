import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getUserMock,
  getSessionMock,
  maybeSingleMock,
  eqMock,
  selectMock,
  fromMock,
  adminMaybeSingleMock,
  adminFromMock,
} = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  getSessionMock: vi.fn(),
  maybeSingleMock: vi.fn(),
  eqMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  adminMaybeSingleMock: vi.fn(),
  adminFromMock: vi.fn(),
}));

eqMock.mockImplementation(() => ({ eq: eqMock, maybeSingle: maybeSingleMock }));
selectMock.mockImplementation(() => ({ eq: eqMock }));
fromMock.mockImplementation(() => ({ select: selectMock }));

adminFromMock.mockImplementation(() => ({
  select: () => ({
    eq: () => ({
      maybeSingle: adminMaybeSingleMock,
    }),
  }),
  insert: () => ({
    select: () => ({
      maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    }),
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: getUserMock,
      getSession: getSessionMock,
    },
    from: fromMock,
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: adminFromMock,
  })),
}));

import { getSessionUserId } from "@/lib/auth/session";

describe("getSessionUserId precedence", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    getSessionMock.mockReset();
    maybeSingleMock.mockReset();
    adminMaybeSingleMock.mockReset();
    adminFromMock.mockClear();
    getSessionMock.mockResolvedValue({ data: { session: null } });
  });

  it("returns real session user id before dev impersonation", async () => {
    Object.assign(process.env, { NODE_ENV: "development" });
    process.env.DEV_IMPERSONATE_USER_ID = "dev-user";
    getUserMock.mockResolvedValue({
      data: { user: { id: "auth-user-1", email: "x@y.com" } },
    });
    adminMaybeSingleMock.mockResolvedValueOnce({ data: { id: "real-user" } });

    const userId = await getSessionUserId(new Request("http://localhost"));
    expect(userId).toBe("real-user");
  });

  it("uses DEV_IMPERSONATE_USER_ID only in local development when no session", async () => {
    Object.assign(process.env, { NODE_ENV: "development" });
    delete process.env.VERCEL_ENV;
    delete process.env.NEXT_PHASE;
    process.env.DEV_IMPERSONATE_USER_ID = "dev-user";
    getUserMock.mockResolvedValue({ data: { user: null } });
    getSessionMock.mockResolvedValue({ data: { session: null } });

    const userId = await getSessionUserId(new Request("http://localhost"));
    expect(userId).toBe("dev-user");
    expect(adminFromMock).not.toHaveBeenCalled();
  });

  it("blocks impersonation in production", async () => {
    Object.assign(process.env, { NODE_ENV: "production" });
    process.env.DEV_IMPERSONATE_USER_ID = "dev-user";
    getUserMock.mockResolvedValue({ data: { user: null } });
    getSessionMock.mockResolvedValue({ data: { session: null } });

    const userId = await getSessionUserId(new Request("http://localhost"));
    expect(userId).toBeNull();
  });

  it("blocks impersonation in preview/build paths", async () => {
    Object.assign(process.env, { NODE_ENV: "development" });
    process.env.VERCEL_ENV = "preview";
    process.env.NEXT_PHASE = "phase-production-build";
    process.env.DEV_IMPERSONATE_USER_ID = "dev-user";
    getUserMock.mockResolvedValue({ data: { user: null } });
    getSessionMock.mockResolvedValue({ data: { session: null } });

    const userId = await getSessionUserId(new Request("http://localhost"));
    expect(userId).toBeNull();
  });
});
