import "server-only";
import { headers } from "next/headers";
import type { ListRow } from "./types";

export async function fetchOrgListsIndex(organizationId: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  const origin = `${proto}://${host}`;

  const url = `${origin}/api/organizations/${organizationId}/lists`;
  const res = await fetch(url, {
    headers: { cookie: h.get("cookie") ?? "" },
    cache: "no-store",
  });

  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = body as { error?: { code: string; message: string } };
    return {
      ok: false as const,
      status: res.status,
      error:
        err.error ?? ({ code: "HTTP_ERROR", message: res.statusText } as const),
    };
  }
  const data = body as { data: { lists: ListRow[] } };
  return { ok: true as const, lists: data.data.lists };
}
