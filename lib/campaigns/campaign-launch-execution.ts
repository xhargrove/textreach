/**
 * Canonical campaign outbound execution (single HTTP request, no job queue).
 *
 * Repo inspection: no Bull/queue workers, no shared idempotency middleware, no separate
 * event bus. Audit trail = CampaignStatusTransition + CampaignMessage rows only.
 * Twilio entrypoint = sendOrgOutboundSms (lib/messaging/messaging-service).
 */

import type { CampaignMessage } from "@/app/generated/prisma/client";
import {
  CampaignMessageStatus,
  CampaignStatus,
} from "@/app/generated/prisma/enums";
import { ApiError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";
import { sendOrgOutboundSms } from "@/lib/messaging/messaging-service";

export type LaunchClaimTerminal =
  | "ALREADY_SENT"
  | "ALREADY_FAILED"
  | "IN_PROGRESS";

export type LaunchClaimResult =
  | { ok: true; messageRows: CampaignMessage[]; launchedAt: Date }
  | { ok: false; terminal: LaunchClaimTerminal };

/**
 * Human- and log-friendly error string for a failed per-recipient send.
 */
export function formatOutboundSendFailure(e: unknown): string {
  if (e instanceof ApiError) {
    return `[${e.code}] ${e.message}`;
  }
  if (typeof e === "object" && e !== null && "status" in e) {
    const st = e as {
      status?: number;
      code?: number | string;
      message?: string;
    };
    const code =
      st.code != null
        ? String(st.code)
        : st.status != null
          ? `HTTP_${st.status}`
          : "UNKNOWN";
    const msg =
      typeof st.message === "string" && st.message.length > 0
        ? st.message
        : "Twilio request failed";
    return `[TWILIO_${code}] ${msg}`;
  }
  if (e instanceof Error) {
    return `[ERROR] ${e.message}`;
  }
  return "[ERROR] Send failed";
}

/**
 * Moves SENDING → FAILED when the send phase aborts unexpectedly (DB/Twilio outage mid-loop).
 * No-op if the campaign is no longer SENDING (e.g. already finalized).
 */
export async function abortCampaignLaunchAsFailed(
  campaignId: string,
  lastError: string,
  transitionReason: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.campaign.updateMany({
      where: {
        id: campaignId,
        status: CampaignStatus.SENDING,
      },
      data: {
        status: CampaignStatus.FAILED,
        lastError,
        completedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      return;
    }
    await tx.campaignStatusTransition.create({
      data: {
        campaignId,
        fromStatus: CampaignStatus.SENDING,
        toStatus: CampaignStatus.FAILED,
        reason: transitionReason,
      },
    });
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

  return prisma.$transaction(async (tx) => {
    const swap = await tx.campaign.updateMany({
      where: {
        id: campaignId,
        organizationId,
        status: CampaignStatus.DRAFT,
      },
      data: {
        status: CampaignStatus.SENDING,
        launchedAt,
        lastError: null,
      },
    });

    if (swap.count === 0) {
      const cur = await tx.campaign.findFirst({
        where: { id: campaignId, organizationId },
        select: { status: true },
      });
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
          throw ApiError.conflict(
            `Campaign cannot be launched in status ${cur.status}.`,
          );
      }
    }

    await tx.campaignStatusTransition.create({
      data: {
        campaignId,
        fromStatus: CampaignStatus.DRAFT,
        toStatus: CampaignStatus.SENDING,
        reason: "launch_started",
      },
    });

    const messageRows: CampaignMessage[] = [];
    for (const contactId of contactIds) {
      messageRows.push(
        await tx.campaignMessage.create({
          data: {
            campaignId,
            contactId,
            status: CampaignMessageStatus.PENDING,
          },
        }),
      );
    }

    return { ok: true, messageRows, launchedAt };
  });
}

/**
 * Per-recipient Twilio sends + row updates. Uses only sendOrgOutboundSms (canonical path).
 */
export async function executeCampaignTwilioSendPhase(input: {
  organizationId: string;
  body: string;
  sendingPhoneNumberId: string | null;
  messageRows: Pick<CampaignMessage, "id" | "contactId">[];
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
    if (!phone) {
      failedCount += 1;
      await prisma.campaignMessage.update({
        where: { id: row.id },
        data: {
          status: CampaignMessageStatus.FAILED,
          error:
            "[CONTACT_MISSING] Contact not found for organization or ineligible at send time.",
        },
      });
      continue;
    }

    try {
      const { messageSid } = await sendOrgOutboundSms(organizationId, {
        toE164: phone,
        body,
        sendingPhoneNumberId,
      });
      await prisma.campaignMessage.update({
        where: { id: row.id },
        data: {
          status: CampaignMessageStatus.SENT,
          twilioMessageSid: messageSid,
        },
      });
    } catch (e) {
      failedCount += 1;
      await prisma.campaignMessage.update({
        where: { id: row.id },
        data: {
          status: CampaignMessageStatus.FAILED,
          error: formatOutboundSendFailure(e),
        },
      });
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

  return prisma.$transaction(async (tx) => {
    const failedCount = await tx.campaignMessage.count({
      where: {
        campaignId,
        status: CampaignMessageStatus.FAILED,
      },
    });

    const updated = await tx.campaign.updateMany({
      where: {
        id: campaignId,
        status: CampaignStatus.SENDING,
      },
      data: {
        status: CampaignStatus.SENT,
        completedAt,
        lastError:
          failedCount > 0
            ? `${failedCount} message(s) failed; see per-recipient errors.`
            : null,
      },
    });

    if (updated.count === 0) {
      return { finalized: false };
    }

    await tx.campaignStatusTransition.create({
      data: {
        campaignId,
        fromStatus: CampaignStatus.SENDING,
        toStatus: CampaignStatus.SENT,
        reason:
          failedCount > 0
            ? `completed_with_failures:${failedCount}`
            : "completed",
      },
    });

    return { finalized: true };
  });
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
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, organizationId },
    select: { status: true },
  });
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

  const pending = await prisma.campaignMessage.count({
    where: { campaignId, status: CampaignMessageStatus.PENDING },
  });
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
