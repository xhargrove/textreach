import { InboxListClient } from "./inbox-list-client";
import { fetchOrgConversationsPage } from "./load-inbox-data";

export default async function OrganizationInboxPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const result = await fetchOrgConversationsPage(organizationId, {});

  const initial = result.ok
    ? {
        ok: true as const,
        conversations: result.data.conversations,
        nextCursor: result.data.nextCursor,
      }
    : {
        ok: false as const,
        error: result.error,
      };

  return (
    <InboxListClient organizationId={organizationId} initial={initial} />
  );
}
