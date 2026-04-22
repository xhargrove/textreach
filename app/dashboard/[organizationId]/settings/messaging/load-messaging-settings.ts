import "server-only";
import { headers } from "next/headers";

async function orgGet<T>(path: string): Promise<
  | { ok: true; data: T }
  | { ok: false; error: string; status: number }
> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  const origin = `${proto}://${host}`;
  const url = `${origin}${path}`;
  const res = await fetch(url, {
    headers: { cookie: h.get("cookie") ?? "" },
    cache: "no-store",
  });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = body as { error?: { code: string; message: string } };
    return {
      ok: false,
      status: res.status,
      error: `${err.error?.code ?? "HTTP_ERROR"}: ${err.error?.message ?? res.statusText}`,
    };
  }
  const wrapped = body as { data: T };
  return { ok: true, data: wrapped.data };
}

export async function fetchMessagingSettingsPageData(organizationId: string): Promise<
  | {
      ok: true;
      profile: { messagingServiceSid: string | null };
      phoneNumbers: {
        id: string;
        e164: string;
        label: string | null;
        twilioSid: string | null;
        isDefault: boolean;
      }[];
    }
  | { ok: false; error: string }
> {
  const base = `/api/organizations/${organizationId}`;
  const [profileRes, phonesRes] = await Promise.all([
    orgGet<{ profile: { messagingServiceSid: string | null } }>(
      `${base}/messaging/profile`,
    ),
    orgGet<{
      phoneNumbers: {
        id: string;
        e164: string;
        label: string | null;
        twilioSid: string | null;
        isDefault: boolean;
      }[];
    }>(`${base}/messaging/phone-numbers`),
  ]);

  if (!profileRes.ok) {
    return { ok: false, error: profileRes.error };
  }
  if (!phonesRes.ok) {
    return { ok: false, error: phonesRes.error };
  }

  return {
    ok: true,
    profile: profileRes.data.profile,
    phoneNumbers: phonesRes.data.phoneNumbers,
  };
}
