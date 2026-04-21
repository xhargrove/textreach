"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { zReconcileCampaignResponse } from "@/lib/api/org-api-schemas";
import { orgApiJson } from "@/lib/api/org-client";
import type { CampaignDetailDto } from "@/lib/campaigns/types";
import {
  alertErrorClass,
  alertSuccessClass,
  btnSecondaryClass,
  panelClass,
} from "@/app/dashboard/ui";

type Props = {
  organizationId: string;
  campaign: CampaignDetailDto;
};

export function CampaignFinishedClient({ organizationId, campaign }: Props) {
  const router = useRouter();
  const dashBase = `/dashboard/${organizationId}/campaigns`;
  const [reconcileErr, setReconcileErr] = useState<string | null>(null);
  const [reconcileOk, setReconcileOk] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);

  async function tryReconcile() {
    setReconcileErr(null);
    setReconcileOk(null);
    setReconciling(true);
    const r = await orgApiJson(
      `/api/organizations/${organizationId}/campaigns/${campaign.id}/reconcile`,
      zReconcileCampaignResponse,
      { method: "POST" },
    );
    setReconciling(false);
    if (!r.ok) {
      setReconcileErr(`${r.error.code}: ${r.error.message}`);
      return;
    }
    setReconcileOk(
      r.data.reconcile.finalized
        ? "Campaign marked completed."
        : `No change (${r.data.reconcile.reason}).`,
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          {campaign.name?.trim() || "Campaign"}
        </h1>
        <Link href={dashBase} className={btnSecondaryClass}>
          All campaigns
        </Link>
      </div>

      <div className={panelClass}>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">
              Status
            </dt>
            <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
              {campaign.status}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-zinc-500 dark:text-zinc-400">
              Messages
            </dt>
            <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
              {campaign.messageCount ?? "—"}
            </dd>
          </div>
          {campaign.launchedAt ? (
            <div>
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">
                Launched
              </dt>
              <dd className="mt-1 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {new Date(campaign.launchedAt).toLocaleString()}
              </dd>
            </div>
          ) : null}
          {campaign.completedAt ? (
            <div>
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">
                Completed
              </dt>
              <dd className="mt-1 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {new Date(campaign.completedAt).toLocaleString()}
              </dd>
            </div>
          ) : null}
        </dl>

        {campaign.lastError ? (
          <div
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            role="status"
          >
            {campaign.lastError}
          </div>
        ) : null}

        {campaign.status === "SENDING" ? (
          <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            <p className="mb-2">
              If this stays on <strong>SENDING</strong> but the delivery log shows
              every row as sent or failed, you can finalize without sending again.
            </p>
            <button
              type="button"
              disabled={reconciling}
              className={btnSecondaryClass}
              onClick={() => void tryReconcile()}
            >
              {reconciling ? "Working…" : "Finalize stuck send"}
            </button>
            {reconcileErr ? (
              <div className={`${alertErrorClass} mt-3`} role="alert">
                {reconcileErr}
              </div>
            ) : null}
            {reconcileOk ? (
              <div className={`${alertSuccessClass} mt-3`} role="status">
                {reconcileOk}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Message sent
          </p>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
            {campaign.body}
          </pre>
        </div>

        <div className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
          <p>
            Lists: {campaign.targetListIds.length} · Tags:{" "}
            {campaign.targetTagIds.length}
            {campaign.targetSegmentId ? " · Segment: yes" : " · Segment: no"}
          </p>
        </div>

        <div className="mt-6">
          <Link
            href={`${dashBase}/${campaign.id}/messages`}
            className="text-sm font-medium text-zinc-900 underline dark:text-zinc-100"
          >
            View delivery log
          </Link>
        </div>
      </div>

      {campaign.statusTransitions.length > 0 ? (
        <div className={panelClass}>
          <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
            Status history
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {campaign.statusTransitions.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap gap-2 border-b border-zinc-100 pb-2 last:border-0 dark:border-zinc-800"
              >
                <span className="font-mono text-xs text-zinc-500">
                  {new Date(t.createdAt).toLocaleString()}
                </span>
                <span>
                  {t.fromStatus ?? "—"} → {t.toStatus}
                </span>
                {t.reason ? (
                  <span className="text-zinc-500">({t.reason})</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
