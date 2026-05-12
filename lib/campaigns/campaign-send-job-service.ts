import {
  CampaignSendJobStatus,
  CampaignStatus,
} from "@/lib/enums/canonical";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  abortCampaignLaunchAsFailed,
  executeCampaignTwilioSendPhase,
  finalizeCampaignLaunchSuccess,
} from "@/lib/campaigns/campaign-launch-execution";
import { formatOutboundSendFailure } from "@/lib/campaigns/campaign-errors";
import type { Database } from "@/lib/supabase/database.types";
import {
  ProductionLogEvents,
  logProductionAlert,
  logProductionWarn,
} from "@/lib/observability/production-log";

export type CampaignSendJobSummaryDto = {
  id: string;
  organizationId: string;
  campaignId: string;
  status: CampaignSendJobStatus;
  attemptCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
};

/** PostgREST row for worker claim / execute paths (typed via `Database`). */
export type CampaignSendJobRow =
  Database["public"]["Tables"]["CampaignSendJob"]["Row"];

type CampaignMessageLite = Pick<
  Database["public"]["Tables"]["CampaignMessage"]["Row"],
  "id" | "contactId" | "status" | "createdAt"
>;

function toDto(row: CampaignSendJobRow): CampaignSendJobSummaryDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    campaignId: row.campaignId,
    status: row.status as CampaignSendJobStatus,
    attemptCount: row.attemptCount ?? 0,
    startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : null,
    finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : null,
    lastError: row.lastError,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function getCampaignSendJobById(
  jobId: string,
): Promise<CampaignSendJobSummaryDto | null> {
  const supabase = getSupabaseAdminClient();
  const { data: row } = await supabase
    .from("CampaignSendJob")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  return row ? toDto(row) : null;
}

export async function getLatestCampaignSendJobForCampaign(
  organizationId: string,
  campaignId: string,
): Promise<CampaignSendJobSummaryDto | null> {
  const supabase = getSupabaseAdminClient();
  const { data: row } = await supabase
    .from("CampaignSendJob")
    .select("*")
    .eq("organizationId", organizationId)
    .eq("campaignId", campaignId)
    .order("createdAt", { ascending: false })
    .limit(1)
    .maybeSingle();
  return row ? toDto(row) : null;
}

function staleRunningCutoff(): Date {
  const raw = process.env.CAMPAIGN_SEND_JOB_STALE_MS;
  const ms = raw ? Number(raw) : 86_400_000;
  const n = Number.isFinite(ms) && ms >= 300_000 ? ms : 86_400_000;
  return new Date(Date.now() - n);
}

/**
 * Requeues RUNNING jobs older than `CAMPAIGN_SEND_JOB_STALE_MS` (default 24h) so a crashed
 * worker can be retried. **Off by default** — set `CAMPAIGN_SEND_JOB_RECOVER_STALE=true` on
 * the worker process to enable before each batch. Long in-flight sends need a stale window
 * larger than worst-case send duration to avoid double-claim races.
 *
 * Per-recipient sends remain idempotent via `sendCampaignRecipientOutboundIfPending`.
 */
export async function recoverStaleRunningCampaignSendJobs(): Promise<number> {
  if (process.env.CAMPAIGN_SEND_JOB_RECOVER_STALE !== "true") {
    return 0;
  }
  const cutoff = staleRunningCutoff();
  const supabase = getSupabaseAdminClient();
  const { data: staleRaw } = await supabase
    .from("CampaignSendJob")
    .select("id")
    .eq("status", CampaignSendJobStatus.RUNNING)
    .or(`startedAt.lt.${cutoff.toISOString()},startedAt.is.null`);
  const stale = staleRaw ?? [];

  let recovered = 0;
  for (const row of stale) {
    const { data: updated } = await supabase
      .from("CampaignSendJob")
      .update({
        status: CampaignSendJobStatus.PENDING,
        lastError: "recovered_stale_running",
      })
      .eq("id", row.id)
      .eq("status", CampaignSendJobStatus.RUNNING)
      .select("id");
    if (updated && updated.length > 0) recovered += 1;
  }
  if (recovered > 0) {
    logProductionWarn({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_STALE_RECOVERED,
      count: recovered,
      cutoffIso: cutoff.toISOString(),
    });
  }
  return recovered;
}

/**
 * Atomically claims one PENDING job (PENDING → RUNNING). Safe under concurrent workers.
 */
export async function claimNextPendingCampaignSendJob(): Promise<CampaignSendJobRow | null> {
  const supabase = getSupabaseAdminClient();
  const { data: next } = await supabase
    .from("CampaignSendJob")
    .select("*")
    .eq("status", CampaignSendJobStatus.PENDING)
    .order("createdAt", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!next) return null;

  const { data: updated } = await supabase
    .from("CampaignSendJob")
    .update({
      status: CampaignSendJobStatus.RUNNING,
      attemptCount: (next.attemptCount ?? 0) + 1,
      startedAt: next.startedAt ?? new Date().toISOString(),
      lastError: null,
    })
    .eq("id", next.id)
    .eq("status", CampaignSendJobStatus.PENDING)
    .select("*");
  return updated && updated.length > 0 ? updated[0] : null;
}

async function markJobFailed(jobId: string, lastError: string): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase
    .from("CampaignSendJob")
    .update({
      status: CampaignSendJobStatus.FAILED,
      finishedAt: new Date().toISOString(),
      lastError,
    })
    .eq("id", jobId);
  if (error) {
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_MARK_FAILED_UPDATE_ERROR,
      jobId,
      message: error.message,
    });
  }
}

/**
 * Executes Twilio send + campaign finalize for a claimed job. Does not claim — caller must pass a RUNNING job row.
 */
export async function executeCampaignSendJobWork(
  job: CampaignSendJobRow,
): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const { data: campaign } = await supabase
    .from("Campaign")
    .select("*")
    .eq("id", job.campaignId)
    .eq("organizationId", job.organizationId)
    .maybeSingle();

  if (!campaign) {
    await markJobFailed(job.id, "campaign_missing_for_job");
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_CAMPAIGN_MISSING,
      jobId: job.id,
      organizationId: job.organizationId,
      campaignId: job.campaignId,
    });
    return;
  }

  const c = campaign;
  if (c.status !== CampaignStatus.SENDING) {
    await markJobFailed(
      job.id,
      `campaign_not_sending:${c.status}`,
    );
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_INVALID_CAMPAIGN_STATUS,
      jobId: job.id,
      organizationId: job.organizationId,
      campaignId: job.campaignId,
      status: c.status,
    });
    return;
  }

  const { data: messagesRaw } = await supabase
    .from("CampaignMessage")
    .select("id,contactId,status,createdAt")
    .eq("campaignId", job.campaignId)
    .order("createdAt", { ascending: true });

  const messages: CampaignMessageLite[] = messagesRaw ?? [];

  if (messages.length === 0) {
    await markJobFailed(job.id, "no_campaign_messages");
    await abortCampaignLaunchAsFailed(
      job.campaignId,
      "Send job had zero recipient rows.",
      "send_job_empty_messages",
    );
    return;
  }

  const contactIds = [...new Set(messages.map((m) => m.contactId))];
  const { data: contactsRaw } = await supabase
    .from("Contact")
    .select("id,phoneE164")
    .in("id", contactIds)
    .eq("organizationId", job.organizationId);
  const contacts: Pick<
    Database["public"]["Tables"]["Contact"]["Row"],
    "id" | "phoneE164"
  >[] = contactsRaw ?? [];
  const phoneById = new Map<string, string>(
    contacts.map((row) => [row.id, row.phoneE164]),
  );

  await executeCampaignTwilioSendPhase({
    organizationId: job.organizationId,
    body: c.body,
    sendingPhoneNumberId: c.sendingPhoneNumberId,
    messageRows: messages,
    phoneByContactId: phoneById,
  });

  const { finalized } = await finalizeCampaignLaunchSuccess({
    campaignId: job.campaignId,
    completedAt: new Date(),
  });

  if (!finalized) {
    logProductionWarn({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_FINALIZE_SKIPPED,
      jobId: job.id,
      organizationId: job.organizationId,
      campaignId: job.campaignId,
    });
    await markJobFailed(
      job.id,
      "finalize_did_not_apply_campaign_not_sending_or_race",
    );
    return;
  }

  const { error: completeError } = await supabase
    .from("CampaignSendJob")
    .update({
      status: CampaignSendJobStatus.COMPLETED,
      finishedAt: new Date().toISOString(),
      lastError: null,
    })
    .eq("id", job.id);
  if (completeError) {
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_COMPLETE_UPDATE_ERROR,
      jobId: job.id,
      organizationId: job.organizationId,
      campaignId: job.campaignId,
      message: completeError.message,
    });
  }
}

/**
 * One worker iteration: recover stale runners, claim one job, run it. Returns whether work ran.
 */
export async function processNextCampaignSendJob(): Promise<{
  ran: boolean;
  jobId?: string;
}> {
  await recoverStaleRunningCampaignSendJobs();

  const job = await claimNextPendingCampaignSendJob();
  if (!job) {
    return { ran: false };
  }

  try {
    await executeCampaignSendJobWork(job);
  } catch (e) {
    const msg = formatOutboundSendFailure(e);
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_SEND_JOB_EXECUTION_ERROR,
      jobId: job.id,
      organizationId: job.organizationId,
      campaignId: job.campaignId,
      error: msg,
    });
    await markJobFailed(job.id, msg);
    await abortCampaignLaunchAsFailed(
      job.campaignId,
      msg,
      "campaign_send_job_execution_error",
    );
  }

  return { ran: true, jobId: job.id };
}

/** Clamp batch size for worker iterations (route POST body + internal callers). */
export function clampWorkerBatchMaxJobs(maxJobs: number): number {
  if (!Number.isFinite(maxJobs)) {
    return 1;
  }
  const floored = Math.floor(maxJobs);
  return Math.min(Math.max(floored, 1), 100);
}

/**
 * Drain up to `maxJobs` pending jobs in-process (cron / manual trigger).
 */
export async function runCampaignSendJobWorkerBatch(
  maxJobs: number,
): Promise<{ processed: number; lastJobId?: string }> {
  const cap = clampWorkerBatchMaxJobs(maxJobs);
  let processed = 0;
  let lastJobId: string | undefined;
  for (let i = 0; i < cap; i += 1) {
    const { ran, jobId } = await processNextCampaignSendJob();
    if (!ran) {
      break;
    }
    processed += 1;
    lastJobId = jobId;
  }
  return { processed, lastJobId };
}
