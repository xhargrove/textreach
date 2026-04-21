import "server-only";
import { headers } from "next/headers";
import type {
  CampaignDetailDto,
  CampaignMessageRowDto,
  CampaignSummaryDto,
} from "@/lib/campaigns/types";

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

export async function fetchOrgCampaignsPage(
  organizationId: string,
  opts: { cursor?: string },
) {
  const qs = new URLSearchParams();
  qs.set("limit", "50");
  if (opts.cursor) qs.set("cursor", opts.cursor);
  return orgGet<{ campaigns: CampaignSummaryDto[]; nextCursor?: string }>(
    `/api/organizations/${organizationId}/campaigns?${qs}`,
  );
}

export async function fetchOrgCampaignDetail(
  organizationId: string,
  campaignId: string,
) {
  return orgGet<{ campaign: CampaignDetailDto }>(
    `/api/organizations/${organizationId}/campaigns/${campaignId}`,
  );
}

export async function fetchOrgCampaignMessagesPage(
  organizationId: string,
  campaignId: string,
  opts: { cursor?: string },
) {
  const qs = new URLSearchParams();
  qs.set("limit", "50");
  if (opts.cursor) qs.set("cursor", opts.cursor);
  return orgGet<{
    messages: CampaignMessageRowDto[];
    nextCursor?: string;
  }>(
    `/api/organizations/${organizationId}/campaigns/${campaignId}/messages?${qs}`,
  );
}

export type ComposerAudienceOptions = {
  lists: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  segments: { id: string; name: string }[];
  phoneNumbers: {
    id: string;
    e164: string;
    label: string | null;
    isDefault: boolean;
  }[];
};

export async function fetchCampaignComposerOptions(
  organizationId: string,
): Promise<
  | { ok: true; options: ComposerAudienceOptions }
  | { ok: false; error: string }
> {
  const base = `/api/organizations/${organizationId}`;
  const [lists, tags, segments, phones] = await Promise.all([
    orgGet<{ lists: ComposerAudienceOptions["lists"] }>(`${base}/lists`),
    orgGet<{ tags: ComposerAudienceOptions["tags"] }>(`${base}/tags`),
    orgGet<{ segments: ComposerAudienceOptions["segments"] }>(
      `${base}/segments`,
    ),
    orgGet<{ phoneNumbers: ComposerAudienceOptions["phoneNumbers"] }>(
      `${base}/messaging/phone-numbers`,
    ),
  ]);

  if (!lists.ok) {
    return { ok: false, error: lists.error };
  }
  if (!tags.ok) {
    return { ok: false, error: tags.error };
  }
  if (!segments.ok) {
    return { ok: false, error: segments.error };
  }
  if (!phones.ok) {
    return { ok: false, error: phones.error };
  }

  return {
    ok: true,
    options: {
      lists: lists.data.lists,
      tags: tags.data.tags,
      segments: segments.data.segments.map((s) => ({
        id: s.id,
        name: s.name,
      })),
      phoneNumbers: phones.data.phoneNumbers,
    },
  };
}
