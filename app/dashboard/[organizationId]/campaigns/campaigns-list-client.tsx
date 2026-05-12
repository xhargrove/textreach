"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { zPaginatedCampaigns } from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
import type { CampaignSummaryDto } from "@/lib/campaigns/types";
import {
  alertErrorClass,
  btnPrimaryClass,
  btnSecondaryClass,
  emptyStateClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";

export type CampaignsListInitial =
  | {
      ok: true;
      campaigns: CampaignSummaryDto[];
      nextCursor?: string;
    }
  | { ok: false; error: string };

type Props = {
  organizationId: string;
  initial: CampaignsListInitial;
};

function statusBadge(status: CampaignSummaryDto["status"]) {
  const base =
    "inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset";
  switch (status) {
    case "DRAFT":
      return `${base} bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-200`;
    case "SENDING":
      return `${base} bg-amber-50 text-amber-900 ring-amber-600/20 dark:bg-amber-950/50 dark:text-amber-200`;
    case "SENT":
      return `${base} bg-emerald-50 text-emerald-900 ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-200`;
    case "FAILED":
      return `${base} bg-red-50 text-red-800 ring-red-600/20 dark:bg-red-950/40 dark:text-red-200`;
    default:
      return base;
  }
}

export function CampaignsListClient({ organizationId, initial }: Props) {
  const [campaigns, setCampaigns] = useState<CampaignSummaryDto[]>(
    initial.ok ? initial.campaigns : [],
  );
  const [nextCursor, setNextCursor] = useState<string | undefined>(
    initial.ok ? initial.nextCursor : undefined,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );

  const basePath = `/api/organizations/${organizationId}/campaigns`;

  const load = useCallback(
    async (opts: { cursor?: string; replace: boolean }) => {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      qs.set("limit", "50");
      if (opts.cursor) qs.set("cursor", opts.cursor);
      const res = await orgApiJson(`${basePath}?${qs}`, zPaginatedCampaigns);
      setLoading(false);
      if (!res.ok) {
        setError(formatOrgApiUserMessage(res.error));
        return;
      }
      if (opts.replace) {
        setCampaigns(res.data.campaigns);
      } else {
        setCampaigns((prev) => [...prev, ...res.data.campaigns]);
      }
      setNextCursor(res.data.nextCursor);
    },
    [basePath],
  );

  const dashBase = `/dashboard/${organizationId}/campaigns`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Campaigns
        </h1>
        <div className="flex flex-wrap gap-3">
          <Link href={`${dashBase}/new`} className={btnPrimaryClass}>
            New campaign
          </Link>
          <Link
            href={`/dashboard/${organizationId}/contacts`}
            className={btnSecondaryClass}
          >
            Contacts
          </Link>
        </div>
      </div>

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}

      <div className={panelClass}>
        {campaigns.length === 0 ? (
          <div className={emptyStateClass}>
            <p className="font-medium text-zinc-800 dark:text-zinc-200">
              No campaigns yet
            </p>
            <p className="mt-2">
              Draft a message, pick lists or tags as your audience, then send when you’re ready.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href={`${dashBase}/new`} className={btnPrimaryClass}>
                New campaign
              </Link>
              <Link
                href={`/dashboard/${organizationId}/settings/messaging`}
                className={btnSecondaryClass}
              >
                SMS settings
              </Link>
            </div>
          </div>
        ) : (
          <div className={`relative ${tableWrapClass}`} aria-busy={loading}>
            {loading ? (
              <div
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70 dark:bg-zinc-950/70"
                role="status"
              >
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  Loading…
                </span>
              </div>
            ) : null}
            <table className="min-w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>Name</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Updated</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td className={tdClass}>
                      <Link
                        href={`${dashBase}/${c.id}`}
                        className="font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                      >
                        {c.name?.trim() || "Untitled campaign"}
                      </Link>
                    </td>
                    <td className={tdClass}>
                      <span className={statusBadge(c.status)}>{c.status}</span>
                    </td>
                    <td className={`${tdClass} font-mono text-xs`}>
                      {new Date(c.updatedAt).toLocaleString()}
                    </td>
                    <td className={tdClass}>
                      <Link
                        href={`${dashBase}/${c.id}`}
                        className="text-sm text-zinc-600 underline dark:text-zinc-400"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {nextCursor ? (
          <div className="mt-4">
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={loading}
              onClick={() => void load({ cursor: nextCursor, replace: false })}
            >
              {loading ? "Loading…" : "Load more"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
