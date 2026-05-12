"use client";

import Link from "next/link";
import {
  DashboardEmptyState,
  DashboardErrorBanner,
  DashboardPageHeader,
} from "@/app/dashboard/dashboard-primitives";
import {
  btnSecondaryClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";
import type { ListRow } from "./types";

export type ListsIndexInitial =
  | { ok: true; lists: ListRow[] }
  | { ok: false; error: string };

export function ListsIndexClient({
  organizationId,
  initial,
}: {
  organizationId: string;
  initial: ListsIndexInitial;
}) {
  const base = `/dashboard/${organizationId}`;
  const lists = initial.ok ? initial.lists : [];
  const error = initial.ok ? null : initial.error;

  return (
    <div className="space-y-6">
      <DashboardPageHeader
        title="Lists"
        actions={
          <>
            <Link href={`${base}/contacts`} className={btnSecondaryClass}>
              Contacts
            </Link>
            <Link href={`${base}/campaigns/new`} className={btnSecondaryClass}>
              New campaign
            </Link>
          </>
        }
      />

      {error ? <DashboardErrorBanner message={error} /> : null}

      <div className={panelClass}>
        {lists.length === 0 ? (
          <DashboardEmptyState title="No lists yet">
            <p className="text-zinc-600 dark:text-zinc-400">
              Lists are created via your API or tooling, then appear here and in
              campaign audiences. Assign contacts to lists from each{" "}
              <Link
                href={`${base}/contacts`}
                className="font-medium text-zinc-800 underline underline-offset-2 dark:text-zinc-200"
              >
                contact&apos;s detail page
              </Link>
              .
            </p>
          </DashboardEmptyState>
        ) : (
          <div className={tableWrapClass}>
            <table className="min-w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>Name</th>
                  <th className={thClass}>Id</th>
                </tr>
              </thead>
              <tbody>
                {lists.map((row) => (
                  <tr key={row.id}>
                    <td className={tdClass}>{row.name}</td>
                    <td className={`${tdClass} font-mono text-xs`}>{row.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
