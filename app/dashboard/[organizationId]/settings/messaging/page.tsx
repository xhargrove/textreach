import Link from "next/link";
import { btnSecondaryClass } from "@/app/dashboard/ui";
import { fetchMessagingSettingsPageData } from "./load-messaging-settings";
import { MessagingSettingsClient } from "./messaging-settings-client";

export default async function MessagingSettingsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const loaded = await fetchMessagingSettingsPageData(organizationId);

  if (!loaded.ok) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          SMS sending settings
        </h1>
        <p className="text-sm text-red-700 dark:text-red-300">{loaded.error}</p>
        <Link
          href={`/dashboard/${organizationId}/campaigns`}
          className={btnSecondaryClass}
        >
          Back to campaigns
        </Link>
      </div>
    );
  }

  return (
    <MessagingSettingsClient
      organizationId={organizationId}
      initialProfile={loaded.profile}
      initialPhones={loaded.phoneNumbers}
    />
  );
}
