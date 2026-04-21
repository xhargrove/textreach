import { notFound } from "next/navigation";
import { alertErrorClass } from "@/app/dashboard/ui";
import { CampaignComposerClient } from "../campaign-composer-client";
import { CampaignFinishedClient } from "../campaign-finished-client";
import {
  fetchCampaignComposerOptions,
  fetchOrgCampaignDetail,
} from "../load-campaign-data";

export default async function CampaignDetailPage({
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
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Campaign
        </h1>
        <div className={alertErrorClass} role="alert">
          {detail.error}
        </div>
      </div>
    );
  }

  const { campaign } = detail.data;

  if (campaign.status !== "DRAFT") {
    return (
      <CampaignFinishedClient
        organizationId={organizationId}
        campaign={campaign}
      />
    );
  }

  const optionsResult = await fetchCampaignComposerOptions(organizationId);
  if (!optionsResult.ok) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Edit campaign
        </h1>
        <div className={alertErrorClass} role="alert">
          Could not load audience data: {optionsResult.error}
        </div>
      </div>
    );
  }

  return (
    <CampaignComposerClient
      key={`${campaign.id}-${campaign.updatedAt}`}
      organizationId={organizationId}
      initialCampaign={campaign}
      audienceOptions={optionsResult.options}
    />
  );
}
