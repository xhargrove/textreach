/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Campaign launch: atomic DRAFT→SENDING claim, PENDING CampaignMessage rows, and a
 * PENDING CampaignSendJob. Actual Twilio sends run in the worker (`campaign-send-job-service`)
 * which calls `executeCampaignTwilioSendPhase` → `sendCampaignRecipientOutboundIfPending`.
 */

import {
  CampaignMessageStatus,
  CampaignSendJobStatus,
  CampaignStatus,
} from "@/app/generated/prisma/enums";
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendCampaignRecipientOutboundIfPending } from "@/lib/campaigns/campaign-recipient-send";

export type LaunchClaimTerminal =
  | "ALREADY_SENT"
  | "ALREADY_FAILED"
  | "IN_PROGRESS";

export type LaunchClaimResult =
  | {
      ok: true;
      messageRows: { id: string; contactId: string; status: string }[];
      launchedAt: Date;
      sendJobId: string;
    }
  | { ok: false; terminal: LaunchClaimTerminal };

/**
 * Moves SENDING → FAILED when the send phase aborts unexpectedly (DB/Twilio outage mid-loop).
 * No-op if the campaign is no longer SENDING (e.g. already finalized).
 */
export async function abortCampaignLaunchAsFailed(
  campaignId: string,
  lastError: string,
  transitionReason: string,
): Promise<void> {
  const supabase = getSupabaseAdminClient() as any;
  const now = new Date().toISOString();
  const { data: updatedRows } = await supabase
    .from("Campaign")
    .update({
      status: CampaignStatus.FAILED,
      lastError,
      completedAt: now,
    })
    .eq("id", campaignId)
    .eq("status", CampaignStatus.SENDING)
    .select("id");
  if (!updatedRows || updatedRows.length === 0) {
    return;
  }
  await supabase.from("CampaignStatusTransition").insert({
    campaignId,
    fromStatus: CampaignStatus.SENDING,
    toStatus: CampaignStatus.FAILED,
    reason: transitionReason,
  });
}

/**
 * Atomic compare-and-swap: only one caller transitions DRAFT → SENDING and creates
 * outbound CampaignMessage rows. Prevents duplicate Twilio sends from concurrent launches.
 */
export async function claimCampaignLaunchAndCreateOutboundRecords(input: {
  organizationId: string;
  campaignId: string;
  contactIds: string[];
  launchedAt: Date;
}): Promise<LaunchClaimResult> {
  const { organizationId, campaignId, contactIds, launchedAt } = input;

  const supabase = getSupabaseAdminClient() as any;
  const { data: swapped, error: swapError } = await supabase
    .from("Campaign")
    .update({
      status: CampaignStatus.SENDING,
      launchedAt: launchedAt.toISOString(),
      lastError: null,
    })
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .eq("status", CampaignStatus.DRAFT)
    .select("id");
  if (swapError) {
    throw new Error(`Failed to claim campaign launch: ${swapError.message}`);
  }

  if (!swapped || swapped.length === 0) {
    const { data: cur } = await supabase
      .from("Campaign")
      .select("status")
      .eq("id", campaignId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!cur) {
      throw ApiError.notFound("Campaign not found");
    }
    switch (cur.status) {
      case CampaignStatus.SENT:
        return { ok: false, terminal: "ALREADY_SENT" };
      case CampaignStatus.FAILED:
        return { ok: false, terminal: "ALREADY_FAILED" };
      case CampaignStatus.SENDING:
        return { ok: false, terminal: "IN_PROGRESS" };
      default:
        throw ApiError.conflict(`Campaign cannot be launched in status ${cur.status}.`);
    }
  }

  await supabase.from("CampaignStatusTransition").insert({
    campaignId,
    fromStatus: CampaignStatus.DRAFT,
    toStatus: CampaignStatus.SENDING,
    reason: "launch_started",
  });

  const messageRows: { id: string; contactId: string; status: string }[] = [];
  for (const contactId of contactIds) {
    const { data: msg, error } = await supabase
      .from("CampaignMessage")
      .insert({
        campaignId,
        contactId,
        status: CampaignMessageStatus.PENDING,
      })
      .select("id,contactId,status")
      .single();
    if (error || !msg) {
      throw new Error(`Failed creating campaign message: ${error?.message ?? "unknown"}`);
    }
    messageRows.push(msg);
  }

  const { data: job, error: jobError } = await supabase
    .from("CampaignSendJob")
    .insert({
      organizationId,
      campaignId,
      status: CampaignSendJobStatus.PENDING,
    })
    .select("id")
    .single();
  if (jobError || !job) {
    throw new Error(`Failed creating campaign send job: ${jobError?.message ?? "unknown"}`);
  }

  return { ok: true, messageRows, launchedAt, sendJobId: job.id };
}

/**
 * Per-recipient Twilio sends via {@link sendCampaignRecipientOutboundIfPending} (canonical,
 * idempotent per row). Invoked from the campaign send job worker only — not from the launch HTTP handler.
 */
export async function executeCampaignTwilioSendPhase(input: {
  organizationId: string;
  body: string;
  sendingPhoneNumberId: string | null;
  messageRows: { id: string; contactId: string; status: string }[];
  phoneByContactId: Map<string, string>;
}): Promise<{ failedCount: number }> {
  const {
    organizationId,
    body,
    sendingPhoneNumberId,
    messageRows,
    phoneByContactId,
  } = input;

  let failedCount = 0;

  for (const row of messageRows) {
    const phone = phoneByContactId.get(row.contactId);
    const outcome = await sendCampaignRecipientOutboundIfPending({
      organizationId,
      campaignMessageRow: row,
      phoneE164: phone,
      body,
      sendingPhoneNumberId,
    });
    if (outcome === "failed") {
      failedCount += 1;
    }
  }

  return { failedCount };
}

/**
 * Marks SENDING → SENT when still SENDING. Failed count is read from DB (FAILED rows)
 * so finalize matches reality even if the caller miscounted.
 * Uses updateMany(…, status: SENDING) so a concurrent abort/finalize leaves state consistent.
 */
export async function finalizeCampaignLaunchSuccess(input: {
  campaignId: string;
  completedAt: Date;
}): Promise<{ finalized: boolean }> {
  const { campaignId, completedAt } = input;

  const supabase = getSupabaseAdminClient() as any;
  const { count: failedCount = 0 } = await supabase
    .from("CampaignMessage")
    .select("id", { count: "exact", head: true })
    .eq("campaignId", campaignId)
    .eq("status", CampaignMessageStatus.FAILED);

  const { data: updated } = await supabase
    .from("Campaign")
    .update({
      status: CampaignStatus.SENT,
      completedAt: completedAt.toISOString(),
      lastError:
        failedCount > 0
          ? `${failedCount} message(s) failed; see per-recipient errors.`
          : null,
    })
    .eq("id", campaignId)
    .eq("status", CampaignStatus.SENDING)
    .select("id");
  if (!updated || updated.length === 0) {
    return { finalized: false };
  }
  await supabase.from("CampaignStatusTransition").insert({
    campaignId,
    fromStatus: CampaignStatus.SENDING,
    toStatus: CampaignStatus.SENT,
    reason: failedCount > 0 ? `completed_with_failures:${failedCount}` : "completed",
  });
  return { finalized: true };
}

/**
 * If the process died after all per-recipient rows left PENDING but Twilio phase finished,
 * the campaign can remain SENDING. This applies finalize only when there are zero PENDING rows.
 * Does not send SMS — use only after outbound rows are terminal (SENT/FAILED).
 */
export async function reconcileStuckCampaignLaunch(
  organizationId: string,
  campaignId: string,
): Promise<
  | {
      ok: true;
      finalized: boolean;
      reason: "finalized" | "not_sending" | "noop_already_finalized";
    }
  | { ok: false; code: "NOT_FOUND" | "PENDING_REMAIN"; message: string }
> {
  const supabase = getSupabaseAdminClient() as any;
  const { data: campaign } = await supabase
    .from("Campaign")
    .select("status")
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!campaign) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Campaign not found",
    };
  }
  if (campaign.status !== CampaignStatus.SENDING) {
    return {
      ok: true,
      finalized: false,
      reason: "not_sending",
    };
  }

  const { count: pending = 0 } = await supabase
    .from("CampaignMessage")
    .select("id", { count: "exact", head: true })
    .eq("campaignId", campaignId)
    .eq("status", CampaignMessageStatus.PENDING);
  if (pending > 0) {
    return {
      ok: false,
      code: "PENDING_REMAIN",
      message: `${pending} recipient row(s) still PENDING; finish the send loop or investigate before reconciling.`,
    };
  }

  const { finalized } = await finalizeCampaignLaunchSuccess({
    campaignId,
    completedAt: new Date(),
  });

  return {
    ok: true,
    finalized,
    reason: finalized ? "finalized" : "noop_already_finalized",
  };
}
