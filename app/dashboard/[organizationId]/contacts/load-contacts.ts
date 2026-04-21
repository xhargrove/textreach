import "server-only";
import { headers } from "next/headers";
import type { ContactDto } from "@/lib/contacts/types";

export async function fetchOrgContactsPage(organizationId: string, opts: {
  includeArchived: boolean;
  cursor?: string;
}) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  const origin = `${proto}://${host}`;
  const qs = new URLSearchParams();
  qs.set("limit", "50");
  if (opts.includeArchived) qs.set("includeArchived", "true");
  if (opts.cursor) qs.set("cursor", opts.cursor);

  const url = `${origin}/api/organizations/${organizationId}/contacts?${qs}`;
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
  const data = body as {
    data: { contacts: ContactDto[]; nextCursor: string | null };
  };
  return { ok: true as const, data: data.data };
}
