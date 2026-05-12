import { fetchOrgListsIndex } from "./load-lists";
import { ListsIndexClient } from "./lists-index-client";

export default async function OrganizationListsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const result = await fetchOrgListsIndex(organizationId);

  const initial = result.ok
    ? { ok: true as const, lists: result.lists }
    : {
        ok: false as const,
        error: `${result.error.code}: ${result.error.message}`,
      };

  return (
    <ListsIndexClient organizationId={organizationId} initial={initial} />
  );
}
