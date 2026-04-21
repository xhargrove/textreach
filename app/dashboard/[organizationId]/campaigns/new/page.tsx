import { alertErrorClass } from "@/app/dashboard/ui";
import { CampaignComposerClient } from "../campaign-composer-client";
import { fetchCampaignComposerOptions } from "../load-campaign-data";

export default async function NewCampaignPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const optionsResult = await fetchCampaignComposerOptions(organizationId);

  if (!optionsResult.ok) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          New campaign
        </h1>
        <div className={alertErrorClass} role="alert">
          Could not load lists, tags, segments, or sending numbers:{" "}
          {optionsResult.error}
        </div>
      </div>
    );
  }

  return (
    <CampaignComposerClient
      key="new-campaign"
      organizationId={organizationId}
      initialCampaign={null}
      audienceOptions={optionsResult.options}
    />
  );
}
