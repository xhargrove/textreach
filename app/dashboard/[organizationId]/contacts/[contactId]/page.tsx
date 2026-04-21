import { ContactDetailClient } from "./contact-detail-client";
import { fetchContactDetailBundle } from "./load-contact-detail";

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; contactId: string }>;
}) {
  const { organizationId, contactId } = await params;
  const bundle = await fetchContactDetailBundle(organizationId, contactId);

  const initial = bundle.ok
    ? {
        ok: true as const,
        contact: bundle.contact,
        lists: bundle.lists,
        tags: bundle.tags,
      }
    : {
        ok: false as const,
        error: `${bundle.error.code}: ${bundle.error.message}`,
      };

  return (
    <ContactDetailClient
      organizationId={organizationId}
      contactId={contactId}
      initial={initial}
    />
  );
}
