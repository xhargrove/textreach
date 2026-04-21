import { ContactsListClient } from "./contacts-list-client";
import { fetchOrgContactsPage } from "./load-contacts";
export default async function OrganizationContactsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const result = await fetchOrgContactsPage(organizationId, {
    includeArchived: false,
  });

  const initial = result.ok
    ? {
        ok: true as const,
        contacts: result.data.contacts,
        nextCursor: result.data.nextCursor,
      }
    : {
        ok: false as const,
        error: `${result.error.code}: ${result.error.message}`,
      };

  return (
    <ContactsListClient organizationId={organizationId} initial={initial} />
  );
}
