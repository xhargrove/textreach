import type {
  Campaign,
  CampaignStatusTransition,
} from "@/app/generated/prisma/client";
import { CampaignStatus } from "@/app/generated/prisma/enums";
import { ApiError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";
import { evaluateMessagingReadiness } from "@/lib/messaging/messaging-readiness";
import {
  abortCampaignLaunchAsFailed,
  claimCampaignLaunchAndCreateOutboundRecords,
  executeCampaignTwilioSendPhase,
  finalizeCampaignLaunchSuccess,
  formatOutboundSendFailure,
  reconcileStuckCampaignLaunch,
} from "./campaign-launch-execution";
import {
  resolveCampaignRecipientContactIds,
  type CampaignTargetSnapshot,
} from "./resolve-recipients";

export function campaignMaxRecipientsPerLaunch(): number {
  const raw = process.env.CAMPAIGN_MAX_RECIPIENTS_PER_LAUNCH;
  const n = raw ? Number(raw) : 500;
  if (!Number.isFinite(n) || n < 1) {
    return 500;
  }
  return Math.min(Math.floor(n), 50_000);
}

async function validateSendingPhone(
  organizationId: string,
  sendingPhoneNumberId: string | null | undefined,
) {
  const id = sendingPhoneNumberId?.trim();
  if (!id) {
    return;
  }
  const row = await prisma.sendingPhoneNumber.findFirst({
    where: { id, organizationId },
    select: { id: true },
  });
  if (!row) {
    throw ApiError.badRequest(
      "Unknown sending phone number for this organization.",
    );
  }
}

async function validateCampaignTargets(
  organizationId: string,
  targets: CampaignTargetSnapshot,
) {
  for (const listId of targets.targetListIds) {
    const row = await prisma.list.findFirst({
      where: { id: listId, organizationId },
      select: { id: true },
    });
    if (!row) {
      throw ApiError.badRequest(`Unknown list for this organization: ${listId}`);
    }
  }
  for (const tagId of targets.targetTagIds) {
    const row = await prisma.tag.findFirst({
      where: { id: tagId, organizationId },
      select: { id: true },
    });
    if (!row) {
      throw ApiError.badRequest(`Unknown tag for this organization: ${tagId}`);
    }
  }
  const segId = targets.targetSegmentId?.trim() ?? "";
  if (segId) {
    const row = await prisma.segment.findFirst({
      where: { id: segId, organizationId },
      select: { id: true },
    });
    if (!row) {
      throw ApiError.badRequest("Unknown segment for this organization.");
    }
  }
}

function transitionToDto(t: CampaignStatusTransition) {
  return {
    id: t.id,
    fromStatus: t.fromStatus,
    toStatus: t.toStatus,
    reason: t.reason,
    createdAt: t.createdAt.toISOString(),
  };
}

export function campaignSummaryToDto(
  c: Campaign & {
    _count?: { messages: number };
  },
) {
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
    launchedAt: c.launchedAt?.toISOString() ?? null,
    completedAt: c.completedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    messageCount: c._count?.messages ?? undefined,
  };
}

export function campaignDetailToDto(
  c: Campaign & {
    statusTransitions: CampaignStatusTransition[];
    _count?: { messages: number };
  },
) {
  return {
    ...campaignSummaryToDto(c),
    statusTransitions: c.statusTransitions.map(transitionToDto),
    messageCount: c._count?.messages,
  };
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

  return prisma.$transaction(async (tx) => {
    const c = await tx.campaign.create({
      data: {
        organizationId,
        name: input.name?.trim() || null,
        body: input.body,
        status: CampaignStatus.DRAFT,
        sendingPhoneNumberId: input.sendingPhoneNumberId?.trim() || null,
        targetListIds: [...input.targetListIds],
        targetTagIds: [...input.targetTagIds],
        targetSegmentId: input.targetSegmentId?.trim() || null,
      },
    });
    await tx.campaignStatusTransition.create({
      data: {
        campaignId: c.id,
        toStatus: CampaignStatus.DRAFT,
        reason: "created",
      },
    });
    return campaignSummaryToDto(
      await tx.campaign.findUniqueOrThrow({
        where: { id: c.id },
        include: { _count: { select: { messages: true } } },
      }),
    );
  });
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
  const existing = await prisma.campaign.findFirst({
    where: { id: campaignId, organizationId },
  });
  if (!existing) {
    throw ApiError.notFound("Campaign not found");
  }
  if (existing.status !== CampaignStatus.DRAFT) {
    throw ApiError.conflict("Only draft campaigns can be edited.");
  }

  const data = {
    ...(input.name !== undefined
      ? { name: input.name?.trim() || null }
      : {}),
    ...(input.body !== undefined ? { body: input.body } : {}),
    ...(input.sendingPhoneNumberId !== undefined
      ? { sendingPhoneNumberId: input.sendingPhoneNumberId?.trim() || null }
      : {}),
    ...(input.targetListIds !== undefined
      ? { targetListIds: [...input.targetListIds] }
      : {}),
    ...(input.targetTagIds !== undefined
      ? { targetTagIds: [...input.targetTagIds] }
      : {}),
    ...(input.targetSegmentId !== undefined
      ? { targetSegmentId: input.targetSegmentId?.trim() || null }
      : {}),
  };

  if (Object.keys(data).length === 0) {
    const row = await prisma.campaign.findFirst({
      where: { id: campaignId, organizationId },
      include: { _count: { select: { messages: true } } },
    });
    return campaignSummaryToDto(row!);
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

  const updated = await prisma.campaign.update({
    where: { id: campaignId },
    data,
    include: { _count: { select: { messages: true } } },
  });

  return campaignSummaryToDto(updated);
}

export async function getCampaign(
  organizationId: string,
  campaignId: string,
  opts?: { detail?: boolean },
) {
  const row = await prisma.campaign.findFirst({
    where: { id: campaignId, organizationId },
    include: {
      _count: { select: { messages: true } },
      ...(opts?.detail
        ? {
            statusTransitions: { orderBy: { createdAt: "asc" as const } },
          }
        : {}),
    },
  });
  if (!row) {
    return null;
  }
  if (opts?.detail && "statusTransitions" in row) {
    return campaignDetailToDto(
      row as Campaign & {
        statusTransitions: CampaignStatusTransition[];
        _count: { messages: number };
      },
    );
  }
  return campaignSummaryToDto(row);
}

export async function listCampaigns(
  organizationId: string,
  opts: { take: number; cursor?: string },
) {
  const take = opts.take;
  const rows = await prisma.campaign.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: take + 1,
    ...(opts.cursor
      ? {
          skip: 1,
          cursor: { id: opts.cursor },
        }
      : {}),
    include: { _count: { select: { messages: true } } },
  });

  let nextCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    items = rows.slice(0, take);
  }

  return {
    campaigns: items.map(campaignSummaryToDto),
    nextCursor,
  };
}

async function failDraftCampaign(
  campaignId: string,
  reason: string,
  lastError: string,
) {
  await prisma.$transaction(async (tx) => {
    const cur = await tx.campaign.findUnique({ where: { id: campaignId } });
    if (!cur || cur.status !== CampaignStatus.DRAFT) {
      return;
    }
    const now = new Date();
    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        status: CampaignStatus.FAILED,
        lastError,
        launchedAt: now,
        completedAt: now,
      },
    });
    await tx.campaignStatusTransition.create({
      data: {
        campaignId,
        fromStatus: CampaignStatus.DRAFT,
        toStatus: CampaignStatus.FAILED,
        reason,
      },
    });
  });
}

async function launchResult(
  organizationId: string,
  campaignId: string,
  idempotentReplay: boolean,
) {
  const campaign = await getCampaign(organizationId, campaignId, {
    detail: true,
  });
  if (!campaign) {
    throw ApiError.notFound("Campaign not found");
  }
  return { campaign, idempotentReplay };
}

/**
 * Immediate launch: validate → resolve → atomic DRAFT claim → outbound rows → Twilio (canonical send) → finalize.
 * No queue: one request owns the send loop. Duplicate concurrent launches are blocked by compare-and-swap on DRAFT.
 *
 * `idempotentReplay`: true when this POST did not start a new launch (already SENT/FAILED, or CAS lost to a finished state).
 */
export async function launchCampaign(organizationId: string, campaignId: string) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, organizationId },
  });
  if (!campaign) {
    throw ApiError.notFound("Campaign not found");
  }

  if (campaign.status === CampaignStatus.SENT) {
    return launchResult(organizationId, campaignId, true);
  }
  if (campaign.status === CampaignStatus.FAILED) {
    return launchResult(organizationId, campaignId, true);
  }
  if (campaign.status === CampaignStatus.SENDING) {
    throw ApiError.conflict(
      "This campaign is already sending. Wait for it to finish before launching again.",
    );
  }
  if (campaign.status !== CampaignStatus.DRAFT) {
    throw ApiError.conflict("Only draft campaigns can be launched.");
  }

  const hasTargets =
    campaign.targetListIds.length > 0 ||
    campaign.targetTagIds.length > 0 ||
    Boolean(campaign.targetSegmentId?.trim());

  if (!hasTargets) {
    throw ApiError.badRequest(
      "Add at least one list, tag, or segment before launch.",
    );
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
    await failDraftCampaign(
      campaignId,
      "zero_recipients",
      "No eligible recipients (active, not archived).",
    );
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
    await failDraftCampaign(
      campaignId,
      "messaging_not_ready",
      readiness.reasons.join(" "),
    );
    return launchResult(organizationId, campaignId, false);
  }

  const launchedAt = new Date();

  const claim = await claimCampaignLaunchAndCreateOutboundRecords({
    organizationId,
    campaignId,
    contactIds,
    launchedAt,
  });

  if (!claim.ok) {
    if (claim.terminal === "ALREADY_SENT" || claim.terminal === "ALREADY_FAILED") {
      return launchResult(organizationId, campaignId, true);
    }
    throw ApiError.conflict(
      "Another launch is in progress for this campaign. Retry when it completes.",
    );
  }

  try {
    const contacts = await prisma.contact.findMany({
      where: { id: { in: contactIds }, organizationId },
      select: { id: true, phoneE164: true },
    });
    const phoneById = new Map(contacts.map((c) => [c.id, c.phoneE164]));

    await executeCampaignTwilioSendPhase({
      organizationId,
      body: campaign.body,
      sendingPhoneNumberId: campaign.sendingPhoneNumberId,
      messageRows: claim.messageRows,
      phoneByContactId: phoneById,
    });

    const { finalized } = await finalizeCampaignLaunchSuccess({
      campaignId,
      completedAt: new Date(),
    });
    if (!finalized) {
      console.warn(
        "[campaign launch] finalize did not apply (campaign not SENDING or race)",
        { campaignId, organizationId },
      );
    }
  } catch (e) {
    await abortCampaignLaunchAsFailed(
      campaignId,
      formatOutboundSendFailure(e),
      "launch_execution_error",
    );
    throw e;
  }

  return launchResult(organizationId, campaignId, false);
}

/**
 * Best-effort fix when a campaign is stuck SENDING but every CampaignMessage is terminal.
 * Does not send SMS. Returns 409 if any row is still PENDING.
 */
export async function reconcileCampaignLaunch(
  organizationId: string,
  campaignId: string,
) {
  const result = await reconcileStuckCampaignLaunch(organizationId, campaignId);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") {
      throw ApiError.notFound(result.message);
    }
    throw ApiError.conflict(result.message);
  }
  const campaign = await getCampaign(organizationId, campaignId, {
    detail: true,
  });
  if (!campaign) {
    throw ApiError.notFound("Campaign not found");
  }
  return {
    campaign,
    reconcile: {
      finalized: result.finalized,
      reason: result.reason,
    },
  };
}

export async function listCampaignMessages(
  organizationId: string,
  campaignId: string,
  opts: { take: number; cursor?: string },
) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, organizationId },
    select: { id: true },
  });
  if (!campaign) {
    throw ApiError.notFound("Campaign not found");
  }

  const take = opts.take;
  const rows = await prisma.campaignMessage.findMany({
    where: { campaignId },
    orderBy: { createdAt: "asc" },
    take: take + 1,
    ...(opts.cursor
      ? {
          skip: 1,
          cursor: { id: opts.cursor },
        }
      : {}),
    select: {
      id: true,
      contactId: true,
      status: true,
      twilioMessageSid: true,
      error: true,
      createdAt: true,
      updatedAt: true,
    },
  });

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
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
    })),
    nextCursor,
  };
}

/**
 * Same recipient union + ACTIVE/non-archived filter as launch; for UI preview only.
 */
export async function previewCampaignRecipientCount(
  organizationId: string,
  targets: CampaignTargetSnapshot,
): Promise<{ count: number }> {
  const ids = await resolveCampaignRecipientContactIds(organizationId, targets);
  return { count: ids.length };
}
