import { NewContactForm } from "./new-contact-form";

export default async function NewContactPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  return <NewContactForm organizationId={organizationId} />;
}
