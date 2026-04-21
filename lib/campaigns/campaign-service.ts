import { CampaignStatus } from "@/lib/enums/canonical";
import { ApiError } from "@/lib/api/errors";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { evaluateMessagingReadiness } from "@/lib/messaging/messaging-readiness";
import { getCampaignSendJobById } from "@/lib/campaigns/campaign-send-job-service";
import {
  claimCampaignLaunchAndCreateOutboundRecords,
  reconcileStuckCampaignLaunch,
} from "./campaign-launch-execution";
import {
  CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE,
  hasAudienceSelection,
} from "./campaign-audience";
import {
  resolveCampaignRecipientContactIds,
  type CampaignTargetSnapshot,
} from "./resolve-recipients";

export function campaignMaxRecipientsPerLaunch(): number {
  const raw = process.env.CAMPAIGN_MAX_RECIPIENTS_PER_LAUNCH;
  const n = raw ? Number(raw) : 500;
  if (!Number.isFinite(n) || n < 1) return 500;
  return Math.min(Math.floor(n), 50_000);
}

async function validateSendingPhone(
  organizationId: string,
  sendingPhoneNumberId: string | null | undefined,
) {
  const id = sendingPhoneNumberId?.trim();
  if (!id) return;
  const supabase = getSupabaseAdminClient();
  const { data } = await supabase
    .from("SendingPhoneNumber")
    .select("id")
    .eq("id", id)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!data) {
    throw ApiError.badRequest("Unknown sending phone number for this organization.");
  }
}

async function validateCampaignTargets(
  organizationId: string,
  targets: CampaignTargetSnapshot,
) {
  const supabase = getSupabaseAdminClient();
  for (const listId of targets.targetListIds) {
    const { data } = await supabase
      .from("List")
      .select("id")
      .eq("id", listId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!data) throw ApiError.badRequest(`Unknown list for this organization: ${listId}`);
  }
  for (const tagId of targets.targetTagIds) {
    const { data } = await supabase
      .from("Tag")
      .select("id")
      .eq("id", tagId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!data) throw ApiError.badRequest(`Unknown tag for this organization: ${tagId}`);
  }
  const segId = targets.targetSegmentId?.trim() ?? "";
  if (segId) {
    const { data } = await supabase
      .from("Segment")
      .select("id")
      .eq("id", segId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!data) throw ApiError.badRequest("Unknown segment for this organization.");
  }
}

type CampaignStatusTransitionRow =
  Database["public"]["Tables"]["CampaignStatusTransition"]["Row"];

function transitionToDto(
  t: Pick<
    CampaignStatusTransitionRow,
    "id" | "fromStatus" | "toStatus" | "reason" | "createdAt"
  >,
) {
  return {
    id: t.id,
    fromStatus: t.fromStatus,
    toStatus: t.toStatus,
    reason: t.reason,
    createdAt: new Date(t.createdAt).toISOString(),
  };
}

type CampaignRow = Database["public"]["Tables"]["Campaign"]["Row"];

type CampaignSummaryInput = CampaignRow & {
  _count?: { messages?: number };
};

export function campaignSummaryToDto(c: CampaignSummaryInput) {
  return {
    id: c.id,
    organizationId: c.organizationId,
    name: c.name,
    body: c.body,
    status: c.status,
    sendingPhoneNumberId: c.sendingPhoneNumberId,
    targetListIds: c.targetListIds,
    targetTagIds: c.targetTagIds,
    targetSegmentId: c.targetSegmentId,
    lastError: c.lastError,
    launchedAt: c.launchedAt ? new Date(c.launchedAt).toISOString() : null,
    completedAt: c.completedAt ? new Date(c.completedAt).toISOString() : null,
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
    messageCount: c._count?.messages ?? undefined,
  };
}

export function campaignDetailToDto(
  c: CampaignSummaryInput & {
    statusTransitions?: Pick<
      CampaignStatusTransitionRow,
      "id" | "fromStatus" | "toStatus" | "reason" | "createdAt"
    >[];
  },
) {
  return {
    ...campaignSummaryToDto(c),
    statusTransitions: (c.statusTransitions ?? []).map(transitionToDto),
    messageCount: c._count?.messages,
  };
}

async function countCampaignMessages(campaignId: string): Promise<number> {
  const supabase = getSupabaseAdminClient();
  const { count } = await supabase
    .from("CampaignMessage")
    .select("id", { count: "exact", head: true })
    .eq("campaignId", campaignId);
  return count ?? 0;
}

export async function createCampaign(
  organizationId: string,
  input: {
    name?: string | null;
    body: string;
    sendingPhoneNumberId?: string | null;
    targetListIds: string[];
    targetTagIds: string[];
    targetSegmentId?: string | null;
  },
) {
  await validateSendingPhone(organizationId, input.sendingPhoneNumberId);
  await validateCampaignTargets(organizationId, {
    targetListIds: input.targetListIds,
    targetTagIds: input.targetTagIds,
    targetSegmentId: input.targetSegmentId ?? null,
  });

  const supabase = getSupabaseAdminClient();
  const { data: c, error } = await supabase
    .from("Campaign")
    .insert({
      organizationId,
      name: input.name?.trim() || null,
      body: input.body,
      status: CampaignStatus.DRAFT,
      sendingPhoneNumberId: input.sendingPhoneNumberId?.trim() || null,
      targetListIds: [...input.targetListIds],
      targetTagIds: [...input.targetTagIds],
      targetSegmentId: input.targetSegmentId?.trim() || null,
    })
    .select("*")
    .single();
  if (error || !c) throw new Error(`Failed to create campaign: ${error?.message ?? "unknown"}`);

  await supabase.from("CampaignStatusTransition").insert({
    campaignId: c.id,
    toStatus: CampaignStatus.DRAFT,
    reason: "created",
  });

  return campaignSummaryToDto({ ...c, _count: { messages: await countCampaignMessages(c.id) } });
}

export async function updateCampaign(
  organizationId: string,
  campaignId: string,
  input: {
    name?: string | null;
    body?: string;
    sendingPhoneNumberId?: string | null;
    targetListIds?: string[];
    targetTagIds?: string[];
    targetSegmentId?: string | null;
  },
) {
  const supabase = getSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("Campaign")
    .select("*")
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!existing) throw ApiError.notFound("Campaign not found");
  if (existing.status !== CampaignStatus.DRAFT) {
    throw ApiError.conflict("Only draft campaigns can be edited.");
  }

  const data = {
    ...(input.name !== undefined ? { name: input.name?.trim() || null } : {}),
    ...(input.body !== undefined ? { body: input.body } : {}),
    ...(input.sendingPhoneNumberId !== undefined
      ? { sendingPhoneNumberId: input.sendingPhoneNumberId?.trim() || null }
      : {}),
    ...(input.targetListIds !== undefined ? { targetListIds: [...input.targetListIds] } : {}),
    ...(input.targetTagIds !== undefined ? { targetTagIds: [...input.targetTagIds] } : {}),
    ...(input.targetSegmentId !== undefined
      ? { targetSegmentId: input.targetSegmentId?.trim() || null }
      : {}),
  };
  if (Object.keys(data).length === 0) {
    return campaignSummaryToDto({
      ...existing,
      _count: { messages: await countCampaignMessages(existing.id) },
    });
  }

  const nextLists = input.targetListIds ?? existing.targetListIds;
  const nextTags = input.targetTagIds ?? existing.targetTagIds;
  const nextSeg =
    input.targetSegmentId !== undefined
      ? input.targetSegmentId?.trim() || null
      : existing.targetSegmentId;

  await validateSendingPhone(
    organizationId,
    input.sendingPhoneNumberId !== undefined
      ? input.sendingPhoneNumberId
      : existing.sendingPhoneNumberId,
  );
  await validateCampaignTargets(organizationId, {
    targetListIds: nextLists,
    targetTagIds: nextTags,
    targetSegmentId: nextSeg,
  });

  const { data: updated, error } = await supabase
    .from("Campaign")
    .update(data)
    .eq("id", campaignId)
    .select("*")
    .single();
  if (error || !updated) throw new Error(`Failed to update campaign: ${error?.message ?? "unknown"}`);
  return campaignSummaryToDto({
    ...updated,
    _count: { messages: await countCampaignMessages(campaignId) },
  });
}

export async function getCampaign(
  organizationId: string,
  campaignId: string,
  opts?: { detail?: boolean },
) {
  const supabase = getSupabaseAdminClient();
  const { data: row } = await supabase
    .from("Campaign")
    .select("*")
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!row) return null;
  const messageCount = await countCampaignMessages(campaignId);
  if (opts?.detail) {
    const { data: transitionsRaw } = await supabase
      .from("CampaignStatusTransition")
      .select("*")
      .eq("campaignId", campaignId)
      .order("createdAt", { ascending: true });
    const statusTransitions = transitionsRaw ?? [];
    return campaignDetailToDto({ ...row, statusTransitions, _count: { messages: messageCount } });
  }
  return campaignSummaryToDto({ ...row, _count: { messages: messageCount } });
}

export async function listCampaigns(
  organizationId: string,
  opts: { take: number; cursor?: string },
) {
  const take = opts.take;
  const supabase = getSupabaseAdminClient();
  let query = supabase
    .from("Campaign")
    .select("*")
    .eq("organizationId", organizationId)
    .order("createdAt", { ascending: false })
    .limit(take + 1);
  if (opts.cursor) {
    const { data: cursorRow } = await supabase
      .from("Campaign")
      .select("createdAt")
      .eq("id", opts.cursor)
      .maybeSingle();
    if (cursorRow?.createdAt) query = query.lt("createdAt", cursorRow.createdAt);
  }
  const { data } = await query;
  const rows = data ?? [];

  let nextCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    items = rows.slice(0, take);
  }
  const withCounts = await Promise.all(
    items.map(async (c) => ({ ...c, _count: { messages: await countCampaignMessages(c.id) } })),
  );
  return {
    campaigns: withCounts.map(campaignSummaryToDto),
    nextCursor,
  };
}

async function failDraftCampaign(campaignId: string, reason: string, lastError: string) {
  const supabase = getSupabaseAdminClient();
  const now = new Date().toISOString();
  const { data: updated } = await supabase
    .from("Campaign")
    .update({
      status: CampaignStatus.FAILED,
      lastError,
      launchedAt: now,
      completedAt: now,
    })
    .eq("id", campaignId)
    .eq("status", CampaignStatus.DRAFT)
    .select("id");
  if (!updated || updated.length === 0) return;
  await supabase.from("CampaignStatusTransition").insert({
    campaignId,
    fromStatus: CampaignStatus.DRAFT,
    toStatus: CampaignStatus.FAILED,
    reason,
  });
}

async function launchResult(
  organizationId: string,
  campaignId: string,
  idempotentReplay: boolean,
  opts?: { sendJobId?: string },
) {
  const campaign = await getCampaign(organizationId, campaignId, { detail: true });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  const sendJob = opts?.sendJobId ? await getCampaignSendJobById(opts.sendJobId) : undefined;
  return { campaign, idempotentReplay, ...(sendJob ? { sendJob } : {}) };
}

export async function launchCampaign(organizationId: string, campaignId: string) {
  const supabase = getSupabaseAdminClient();
  const { data: campaign } = await supabase
    .from("Campaign")
    .select("*")
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!campaign) throw ApiError.notFound("Campaign not found");

  if (campaign.status === CampaignStatus.SENT || campaign.status === CampaignStatus.FAILED) {
    return launchResult(organizationId, campaignId, true);
  }
  if (campaign.status === CampaignStatus.SENDING) {
    throw ApiError.conflict("This campaign is already sending. Wait for it to finish before launching again.");
  }
  if (campaign.status !== CampaignStatus.DRAFT) {
    throw ApiError.conflict("Only draft campaigns can be launched.");
  }

  if (
    !hasAudienceSelection({
      targetListIds: campaign.targetListIds,
      targetTagIds: campaign.targetTagIds,
      targetSegmentId: campaign.targetSegmentId,
    })
  ) {
    throw ApiError.badRequest(CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE);
  }

  await validateCampaignTargets(organizationId, {
    targetListIds: campaign.targetListIds,
    targetTagIds: campaign.targetTagIds,
    targetSegmentId: campaign.targetSegmentId,
  });

  const contactIds = await resolveCampaignRecipientContactIds(organizationId, {
    targetListIds: campaign.targetListIds,
    targetTagIds: campaign.targetTagIds,
    targetSegmentId: campaign.targetSegmentId,
  });
  if (contactIds.length === 0) {
    await failDraftCampaign(campaignId, "zero_recipients", "No eligible recipients (active, not archived).");
    return launchResult(organizationId, campaignId, false);
  }

  const max = campaignMaxRecipientsPerLaunch();
  if (contactIds.length > max) {
    throw ApiError.badRequest(
      `Recipient count ${contactIds.length} exceeds limit ${max} (set CAMPAIGN_MAX_RECIPIENTS_PER_LAUNCH).`,
    );
  }

  const readiness = await evaluateMessagingReadiness(organizationId, {
    sendingPhoneNumberId: campaign.sendingPhoneNumberId,
  });
  if (!readiness.ready) {
    await failDraftCampaign(campaignId, "messaging_not_ready", readiness.reasons.join(" "));
    return launchResult(organizationId, campaignId, false);
  }

  const claim = await claimCampaignLaunchAndCreateOutboundRecords({
    organizationId,
    campaignId,
    contactIds,
    launchedAt: new Date(),
  });
  if (!claim.ok) {
    if (claim.terminal === "ALREADY_SENT" || claim.terminal === "ALREADY_FAILED") {
      return launchResult(organizationId, campaignId, true);
    }
    throw ApiError.conflict("Another launch is in progress for this campaign. Retry when it completes.");
  }
  return launchResult(organizationId, campaignId, false, { sendJobId: claim.sendJobId });
}

export async function reconcileCampaignLaunch(organizationId: string, campaignId: string) {
  const result = await reconcileStuckCampaignLaunch(organizationId, campaignId);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") throw ApiError.notFound(result.message);
    throw ApiError.conflict(result.message);
  }
  const campaign = await getCampaign(organizationId, campaignId, { detail: true });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  return { campaign, reconcile: { finalized: result.finalized, reason: result.reason } };
}

export async function listCampaignMessages(
  organizationId: string,
  campaignId: string,
  opts: { take: number; cursor?: string },
) {
  const supabase = getSupabaseAdminClient();
  const { data: campaign } = await supabase
    .from("Campaign")
    .select("id")
    .eq("id", campaignId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!campaign) throw ApiError.notFound("Campaign not found");

  const take = opts.take;
  let query = supabase
    .from("CampaignMessage")
    .select("id,contactId,status,twilioMessageSid,error,createdAt,updatedAt")
    .eq("campaignId", campaignId)
    .order("createdAt", { ascending: true })
    .limit(take + 1);
  if (opts.cursor) {
    const { data: cursorRow } = await supabase
      .from("CampaignMessage")
      .select("createdAt")
      .eq("id", opts.cursor)
      .maybeSingle();
    if (cursorRow?.createdAt) query = query.gt("createdAt", cursorRow.createdAt);
  }
  const { data } = await query;
  const rows = data ?? [];

  let nextCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    items = rows.slice(0, take);
  }
  return {
    messages: items.map((m) => ({
      id: m.id,
      contactId: m.contactId,
      status: m.status,
      twilioMessageSid: m.twilioMessageSid,
      error: m.error,
      createdAt: new Date(m.createdAt).toISOString(),
      updatedAt: new Date(m.updatedAt).toISOString(),
    })),
    nextCursor,
  };
}

export async function previewCampaignRecipientCount(
  organizationId: string,
  targets: CampaignTargetSnapshot,
): Promise<{ count: number }> {
  if (!hasAudienceSelection(targets)) {
    throw ApiError.badRequest(CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE);
  }
  const ids = await resolveCampaignRecipientContactIds(organizationId, targets);
  return { count: ids.length };
}
