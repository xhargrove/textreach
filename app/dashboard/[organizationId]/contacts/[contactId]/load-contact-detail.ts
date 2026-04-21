import "server-only";
import { headers } from "next/headers";
import type { ContactDto, ListSummary, TagSummary } from "@/lib/contacts/types";

async function originAndCookie() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return {
    origin: `${proto}://${host}`,
    cookie: h.get("cookie") ?? "",
  };
}

export async function fetchContactDetailBundle(
  organizationId: string,
  contactId: string,
) {
  const { origin, cookie } = await originAndCookie();
  const hdrs = { cookie };

  const [cRes, lRes, tRes] = await Promise.all([
    fetch(
      `${origin}/api/organizations/${organizationId}/contacts/${contactId}?includeArchived=true`,
      { headers: hdrs, cache: "no-store" },
    ),
    fetch(`${origin}/api/organizations/${organizationId}/lists`, {
      headers: hdrs,
      cache: "no-store",
    }),
    fetch(`${origin}/api/organizations/${organizationId}/tags`, {
      headers: hdrs,
      cache: "no-store",
    }),
  ]);

  const cBody: unknown = await cRes.json().catch(() => ({}));
  if (!cRes.ok) {
    const err = cBody as { error?: { code: string; message: string } };
    return {
      ok: false as const,
      status: cRes.status,
      error:
        err.error ??
        ({ code: "HTTP_ERROR", message: cRes.statusText } as const),
    };
  }

  const lBody = (await lRes.json().catch(() => ({}))) as {
    data?: { lists: ListSummary[] };
  };
  const tBody = (await tRes.json().catch(() => ({}))) as {
    data?: { tags: TagSummary[] };
  };

  if (!lRes.ok) {
    return {
      ok: false as const,
      status: lRes.status,
      error: {
        code: "LISTS_FAILED",
        message: "Could not load lists for assignment.",
      },
    };
  }
  if (!tRes.ok) {
    return {
      ok: false as const,
      status: tRes.status,
      error: {
        code: "TAGS_FAILED",
        message: "Could not load tags for assignment.",
      },
    };
  }

  const contact = (cBody as { data: { contact: ContactDto } }).data.contact;
  return {
    ok: true as const,
    contact,
    lists: lBody.data?.lists ?? [],
    tags: tBody.data?.tags ?? [],
  };
}
