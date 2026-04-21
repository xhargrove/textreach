import { notFound } from "next/navigation";
import { alertErrorClass } from "@/app/dashboard/ui";
import { CampaignMessagesClient } from "../../campaign-messages-client";
import {
  fetchOrgCampaignDetail,
  fetchOrgCampaignMessagesPage,
} from "../../load-campaign-data";

export default async function CampaignMessagesPage({
  params,
}: {
  params: Promise<{ organizationId: string; campaignId: string }>;
}) {
  const { organizationId, campaignId } = await params;

  const detail = await fetchOrgCampaignDetail(organizationId, campaignId);
  if (!detail.ok) {
    if (detail.status === 404) {
      notFound();
    }
    return (
      <div className={alertErrorClass} role="alert">
        {detail.error}
      </div>
    );
  }

  const label =
    detail.data.campaign.name?.trim() || `Campaign ${campaignId.slice(0, 8)}…`;

  const msgs = await fetchOrgCampaignMessagesPage(organizationId, campaignId, {});
  const initial = msgs.ok
    ? {
        ok: true as const,
        messages: msgs.data.messages,
        nextCursor: msgs.data.nextCursor,
      }
    : { ok: false as const, error: msgs.error };

  return (
    <CampaignMessagesClient
      organizationId={organizationId}
      campaignId={campaignId}
      campaignLabel={label}
      initial={initial}
    />
  );
}
