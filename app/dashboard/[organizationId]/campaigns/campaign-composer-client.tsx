"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  zCampaignSummaryDto,
  zLaunchCampaignResponse,
  zMessagingReadinessDto,
  zPreviewRecipientCount,
} from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
import { z } from "zod";
import {
  CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE,
  hasAudienceSelection,
} from "@/lib/campaigns/campaign-audience";
import type { CampaignDetailDto } from "@/lib/campaigns/types";
import type { ComposerAudienceOptions } from "./load-campaign-data";
import {
  alertErrorClass,
  alertSuccessClass,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
  panelClass,
} from "@/app/dashboard/ui";

type Props = {
  organizationId: string;
  initialCampaign: CampaignDetailDto | null;
  audienceOptions: ComposerAudienceOptions;
};

export function CampaignComposerClient({
  organizationId,
  initialCampaign,
  audienceOptions,
}: Props) {
  const router = useRouter();
  const apiBase = `/api/organizations/${organizationId}/campaigns`;
  const dashBase = `/dashboard/${organizationId}/campaigns`;

  const [campaignId, setCampaignId] = useState<string | null>(
    initialCampaign?.id ?? null,
  );
  const [name, setName] = useState(initialCampaign?.name ?? "");
  const [body, setBody] = useState(initialCampaign?.body ?? "");
  const [sendingPhoneNumberId, setSendingPhoneNumberId] = useState(
    initialCampaign?.sendingPhoneNumberId ?? "",
  );
  const [selectedLists, setSelectedLists] = useState<Set<string>>(
    () => new Set(initialCampaign?.targetListIds ?? []),
  );
  const [selectedTags, setSelectedTags] = useState<Set<string>>(
    () => new Set(initialCampaign?.targetTagIds ?? []),
  );
  const [segmentId, setSegmentId] = useState(
    initialCampaign?.targetSegmentId ?? "",
  );

  const [saving, setSaving] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [readinessHint, setReadinessHint] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const params = new URLSearchParams();
      const phoneId = sendingPhoneNumberId.trim();
      if (phoneId) params.set("sendingPhoneNumberId", phoneId);
      const q = params.toString();
      const r = await orgApiJson(
        `/api/organizations/${organizationId}/messaging/readiness${q ? `?${q}` : ""}`,
        zMessagingReadinessDto,
      );
      if (cancelled) return;
      if (r.ok) {
        setReadinessHint(
          r.data.ready ? null : r.data.reasons.join(" "),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [organizationId, sendingPhoneNumberId]);

  const audiencePayload = useCallback(
    () => ({
      targetListIds: [...selectedLists],
      targetTagIds: [...selectedTags],
      targetSegmentId: segmentId.trim() || null,
    }),
    [selectedLists, selectedTags, segmentId],
  );

  const buildDraftPayload = useCallback(() => {
    return {
      name: name.trim() || null,
      body: body.trim(),
      sendingPhoneNumberId: sendingPhoneNumberId.trim() || null,
      ...audiencePayload(),
    };
  }, [name, body, sendingPhoneNumberId, audiencePayload]);

  const toggleList = (id: string) => {
    setSelectedLists((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setPreviewCount(null);
  };

  const toggleTag = (id: string) => {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setPreviewCount(null);
  };

  async function saveDraft() {
    setError(null);
    setSuccess(null);
    const payload = buildDraftPayload();
    if (!payload.body) {
      setError("Message body is required.");
      return;
    }
    setSaving(true);
    try {
      if (campaignId) {
        const res = await orgApiJson(
          `${apiBase}/${campaignId}`,
          z.object({ campaign: zCampaignSummaryDto }),
          { method: "PATCH", body: JSON.stringify(payload) },
        );
        setSaving(false);
        if (!res.ok) {
          setError(formatOrgApiUserMessage(res.error));
          return;
        }
        setSuccess("Draft saved.");
        router.refresh();
        return;
      }
      const res = await orgApiJson(
        apiBase,
        z.object({ campaign: zCampaignSummaryDto }),
        { method: "POST", body: JSON.stringify(payload) },
      );
      setSaving(false);
      if (!res.ok) {
        setError(formatOrgApiUserMessage(res.error));
        return;
      }
      setCampaignId(res.data.campaign.id);
      setSuccess("Draft saved.");
      router.replace(`${dashBase}/${res.data.campaign.id}`);
      router.refresh();
    } catch {
      setSaving(false);
      setError("Unexpected error while saving.");
    }
  }

  async function estimateRecipients() {
    setError(null);
    const audience = audiencePayload();
    if (!hasAudienceSelection(audience)) {
      setError(CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE);
      return;
    }
    setPreviewLoading(true);
    setPreviewCount(null);
    const res = await orgApiJson(
      `${apiBase}/preview-recipients`,
      zPreviewRecipientCount,
      { method: "POST", body: JSON.stringify(audiencePayload()) },
    );
    setPreviewLoading(false);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setPreviewCount(res.data.count);
  }

  async function sendCampaign() {
    setError(null);
    setSuccess(null);
    const payload = buildDraftPayload();
    if (!payload.body) {
      setError("Message body is required.");
      return;
    }
    if (!hasAudienceSelection(payload)) {
      setError(CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE);
      return;
    }
    if (
      !window.confirm(
        "Send this campaign now? Outbound messages are processed right after launch (background job).",
      )
    ) {
      return;
    }
    setLaunching(true);
    try {
      let id = campaignId;
      if (!id) {
        const cr = await orgApiJson(apiBase, z.object({ campaign: zCampaignSummaryDto }), {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (!cr.ok) {
          setLaunching(false);
          setError(formatOrgApiUserMessage(cr.error));
          return;
        }
        id = cr.data.campaign.id;
        setCampaignId(id);
      } else {
        const pr = await orgApiJson(
          `${apiBase}/${id}`,
          z.object({ campaign: zCampaignSummaryDto }),
          { method: "PATCH", body: JSON.stringify(payload) },
        );
        if (!pr.ok) {
          setLaunching(false);
          setError(formatOrgApiUserMessage(pr.error));
          return;
        }
      }

      const lr = await orgApiJson(
        `${apiBase}/${id}/launch`,
        zLaunchCampaignResponse,
        { method: "POST" },
      );
      setLaunching(false);
      if (!lr.ok) {
        setError(formatOrgApiUserMessage(lr.error));
        router.refresh();
        return;
      }
      const launched = lr.data.campaign;
      if (launched.status === "FAILED") {
        setError(
          launched.lastError?.trim() ||
            "This campaign could not be sent. Check messaging settings and audience, then try again.",
        );
        router.refresh();
        return;
      }
      if (lr.data.idempotentReplay) {
        setSuccess(
          "This campaign was already finished; showing the latest status.",
        );
      }
      router.push(`${dashBase}/${id}`);
      router.refresh();
    } catch {
      setLaunching(false);
      setError("Unexpected error while sending.");
    }
  }

  const busy = saving || launching;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          {campaignId ? "Edit campaign" : "New campaign"}
        </h1>
        <Link href={dashBase} className={btnSecondaryClass}>
          Back to campaigns
        </Link>
      </div>

      {readinessHint ? (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="status"
        >
          <p>
            <span className="font-semibold">Messaging isn’t ready yet.</span>{" "}
            {readinessHint}{" "}
            <Link
              href={`${dashBase}/settings/messaging`}
              className="font-medium underline underline-offset-2"
            >
              SMS sending settings
            </Link>
            {" · "}Or choose a sender under{" "}
            <span className="font-medium">Sender</span> below.
          </p>
        </div>
      ) : null}

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className={alertSuccessClass} role="status">
          {success}
        </div>
      ) : null}

      <div className={panelClass}>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Message
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Plain text SMS body (same limits as the API: 1–1600 characters).
        </p>
        <div className="mt-4">
          <label className={labelClass} htmlFor="campaign-name">
            Internal name (optional)
          </label>
          <input
            id="campaign-name"
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Spring promo"
          />
        </div>
        <div className="mt-4">
          <label className={labelClass} htmlFor="campaign-body">
            Message <span className="text-red-600">*</span>
          </label>
          <textarea
            id="campaign-body"
            required
            rows={6}
            maxLength={1600}
            className={inputClass}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <p className="mt-1 text-xs text-zinc-500">{body.length} / 1600</p>
        </div>
      </div>

      <div className={panelClass}>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Sender
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Uses your org messaging profile. Leave as default to use the messaging
          service or default From number; otherwise pick a configured sending
          number.
        </p>
        <div className="mt-4">
          <label className={labelClass} htmlFor="sender-phone">
            From number
          </label>
          <select
            id="sender-phone"
            className={inputClass}
            value={sendingPhoneNumberId}
            onChange={(e) => setSendingPhoneNumberId(e.target.value)}
          >
            <option value="">Default (profile / default number)</option>
            {audienceOptions.phoneNumbers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.e164}
                {p.label ? ` — ${p.label}` : ""}
                {p.isDefault ? " (default)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={panelClass}>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Audience
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Union of selected lists and tags, plus optional segment. Only active,
          non-archived contacts are counted and messaged.{" "}
          <span className="text-zinc-700 dark:text-zinc-300">
            {CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE}
          </span>
        </p>

        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div>
            <p className={labelClass}>Lists</p>
            <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
              {audienceOptions.lists.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  No lists yet. When lists exist in your org, assign them on each{" "}
                  <Link
                    href={`/dashboard/${organizationId}/contacts`}
                    className="font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300"
                  >
                    contact&apos;s page
                  </Link>{" "}
                  so they show up here for targeting.
                </p>
              ) : (
                audienceOptions.lists.map((l) => (
                  <label
                    key={l.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selectedLists.has(l.id)}
                      onChange={() => toggleList(l.id)}
                      className="rounded border-zinc-300"
                    />
                    {l.name}
                  </label>
                ))
              )}
            </div>
          </div>
          <div>
            <p className={labelClass}>Tags</p>
            <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
              {audienceOptions.tags.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  No tags yet. Tags are assigned per{" "}
                  <Link
                    href={`/dashboard/${organizationId}/contacts`}
                    className="font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300"
                  >
                    contact
                  </Link>
                  ; once they exist in your org they appear here.
                </p>
              ) : (
                audienceOptions.tags.map((t) => (
                  <label
                    key={t.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTags.has(t.id)}
                      onChange={() => toggleTag(t.id)}
                      className="rounded border-zinc-300"
                    />
                    {t.name}
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="segment">
            Saved segment (optional)
          </label>
          <select
            id="segment"
            className={inputClass}
            value={segmentId}
            onChange={(e) => {
              setSegmentId(e.target.value);
              setPreviewCount(null);
            }}
          >
            <option value="">None</option>
            {audienceOptions.segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {audienceOptions.segments.length === 0 ? (
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              No saved segments in this org yet. Segments are created via the API
              and then show up in this list.
            </p>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={btnSecondaryClass}
            disabled={previewLoading}
            onClick={() => void estimateRecipients()}
          >
            {previewLoading ? "Estimating…" : "Estimate recipients"}
          </button>
          {previewCount !== null ? (
            <span className="text-sm text-zinc-700 dark:text-zinc-300">
              ~{previewCount} active contact
              {previewCount === 1 ? "" : "s"} would receive this campaign.
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          className={btnSecondaryClass}
          onClick={() => void saveDraft()}
        >
          {saving ? "Saving…" : "Save draft"}
        </button>
        <button
          type="button"
          disabled={busy}
          className={btnPrimaryClass}
          onClick={() => void sendCampaign()}
        >
          {launching ? "Sending…" : "Send campaign"}
        </button>
      </div>
    </div>
  );
}
