import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { resolveDashboardOrgShellAccess } from "@/lib/auth/dashboard-org-shell";
import { verifyOrgMembership } from "@/lib/auth/org-membership";
import { getServerSessionUserId } from "@/lib/auth/session";
import { SignOutButton } from "@/app/dashboard/sign-out-button";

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
  const base = `/dashboard/${organizationId}`;

  return (
    <div className="min-h-full bg-zinc-50 font-sans dark:bg-black">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              TextReach
            </p>
            <p className="font-mono text-sm text-zinc-800 dark:text-zinc-200">
              Org <span className="select-all">{organizationId}</span>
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
              href={`${base}/contacts/import`}
              className="text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              CSV import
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
