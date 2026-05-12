import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { resolveDashboardOrgShellAccess } from "@/lib/auth/dashboard-org-shell";
import { fetchOrganizationDisplayName } from "@/lib/auth/fetch-organization-display";
import { verifyOrgMembership } from "@/lib/auth/org-membership";
import { getServerSessionUserId } from "@/lib/auth/session";

export default async function DashboardOrganizationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const userId = await getServerSessionUserId();
  const isMember = userId
    ? await verifyOrgMembership(userId, organizationId)
    : false;
  const access = resolveDashboardOrgShellAccess({
    organizationId,
    userId,
    isMember,
  });
  if (access.kind === "redirect_sign_in") {
    redirect(access.href);
  }
  if (access.kind === "redirect_not_member") {
    redirect(access.href);
  }

  const organizationDisplayName =
    userId && isMember
      ? await fetchOrganizationDisplayName(organizationId)
      : null;

  const base = `/dashboard/${organizationId}`;

  return (
    <div className="min-h-full bg-zinc-50 font-sans dark:bg-black">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              TextReach
            </p>
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              {organizationDisplayName ?? "Organization"}
            </p>
            <p className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
              <span className="select-all">{organizationId}</span>
            </p>
          </div>
          <nav className="flex flex-wrap gap-3 text-sm font-medium">
            <Link
              href={`${base}/contacts`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Contacts
            </Link>
            <Link
              href={`${base}/lists`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Lists
            </Link>
            <Link
              href={`${base}/tags`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Tags
            </Link>
            <Link
              href={`${base}/campaigns`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Campaigns
            </Link>
            <Link
              href={`${base}/inbox`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Inbox
            </Link>
            <Link
              href={`${base}/settings/messaging`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              SMS settings
            </Link>
            <Link
              href="/"
              className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              Home
            </Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
    </div>
  );
}
