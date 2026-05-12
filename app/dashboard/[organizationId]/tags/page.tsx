import { fetchOrgTagsIndex } from "./load-tags";
import { TagsIndexClient } from "./tags-index-client";

export default async function OrganizationTagsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const result = await fetchOrgTagsIndex(organizationId);

  const initial = result.ok
    ? { ok: true as const, tags: result.tags }
    : {
        ok: false as const,
        error: `${result.error.code}: ${result.error.message}`,
      };

  return (
    <TagsIndexClient organizationId={organizationId} initial={initial} />
  );
}
