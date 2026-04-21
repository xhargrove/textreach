import "server-only";
import { headers } from "next/headers";
import type {
  SmsConversationDetailDto,
  SmsConversationMessageDto,
  SmsConversationSummaryDto,
} from "@/lib/inbox/types";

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

export async function fetchOrgConversationsPage(
  organizationId: string,
  opts: { cursor?: string },
) {
  const qs = new URLSearchParams();
  qs.set("limit", "50");
  if (opts.cursor) qs.set("cursor", opts.cursor);
  return orgGet<{
    conversations: SmsConversationSummaryDto[];
    nextCursor?: string;
  }>(`/api/organizations/${organizationId}/conversations?${qs}`);
}

export async function fetchOrgConversationThread(
  organizationId: string,
  conversationId: string,
  opts: { beforeCreatedAt?: string },
) {
  const qs = new URLSearchParams();
  qs.set("limit", "50");
  if (opts.beforeCreatedAt) {
    qs.set("beforeCreatedAt", opts.beforeCreatedAt);
  }
  return orgGet<{
    conversation: SmsConversationDetailDto;
    messages: SmsConversationMessageDto[];
    nextOlderCursor?: string;
  }>(
    `/api/organizations/${organizationId}/conversations/${conversationId}?${qs}`,
  );
}

export async function fetchOrgReplyPhoneChoices(organizationId: string) {
  return orgGet<{
    phoneNumbers: {
      id: string;
      e164: string;
      label: string | null;
      isDefault: boolean;
    }[];
  }>(`/api/organizations/${organizationId}/messaging/phone-numbers`);
}
