import { CampaignsListClient } from "./campaigns-list-client";
import { fetchOrgCampaignsPage } from "./load-campaign-data";

export default async function OrganizationCampaignsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const result = await fetchOrgCampaignsPage(organizationId, {});

  const initial = result.ok
    ? {
        ok: true as const,
        campaigns: result.data.campaigns,
        nextCursor: result.data.nextCursor,
      }
    : {
        ok: false as const,
        error: result.error,
      };

  return (
    <CampaignsListClient organizationId={organizationId} initial={initial} />
  );
}
