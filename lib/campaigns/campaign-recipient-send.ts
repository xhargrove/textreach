/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Single-recipient campaign outbound unit (Twilio + CampaignMessage row update).
 *
 * Idempotency: if the row is not PENDING (already sent/failed or replay), skips Twilio — avoids
 * duplicate sends when this function is retried for the same row id in one launch flow.
 *
 * The campaign send job worker invokes this once per `CampaignMessage` (via
 * `executeCampaignTwilioSendPhase`). Retries skip non-PENDING rows — no duplicate Twilio sends.
 */

import { CampaignMessageStatus } from "@/app/generated/prisma/enums";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendOrgOutboundSms } from "@/lib/messaging/messaging-service";
import { formatOutboundSendFailure } from "@/lib/campaigns/campaign-errors";

export type CampaignRecipientSendOutcome = "sent" | "failed" | "skipped";

export async function sendCampaignRecipientOutboundIfPending(input: {
  organizationId: string;
  campaignMessageRow: { id: string; contactId: string; status: string };
  phoneE164: string | undefined;
  body: string;
  sendingPhoneNumberId: string | null;
}): Promise<CampaignRecipientSendOutcome> {
  const { organizationId, campaignMessageRow, body, sendingPhoneNumberId } = input;

  if (campaignMessageRow.status !== CampaignMessageStatus.PENDING) {
    return "skipped";
  }

  const supabase = getSupabaseAdminClient() as any;
  const { data: fresh, error: freshError } = await supabase
    .from("CampaignMessage")
    .select("id,campaign:Campaign!inner(organizationId)")
    .eq("id", campaignMessageRow.id)
    .eq("status", CampaignMessageStatus.PENDING)
    .eq("campaign.organizationId", organizationId)
    .maybeSingle();
  if (freshError) {
    throw new Error(`Failed to load campaign message: ${freshError.message}`);
  }
  if (!fresh) {
    return "skipped";
  }

  if (!input.phoneE164) {
    await supabase
      .from("CampaignMessage")
      .update({
        status: CampaignMessageStatus.FAILED,
        error:
          "[CONTACT_MISSING] Contact not found for organization or ineligible at send time.",
      })
      .eq("id", campaignMessageRow.id);
    return "failed";
  }

  try {
    const { messageSid } = await sendOrgOutboundSms(organizationId, {
      toE164: input.phoneE164,
      body,
      sendingPhoneNumberId,
    });

    const { data: updatedRows, error: updateError } = await supabase
      .from("CampaignMessage")
      .update({
        status: CampaignMessageStatus.SENT,
        twilioMessageSid: messageSid,
      })
      .eq("id", campaignMessageRow.id)
      .eq("status", CampaignMessageStatus.PENDING)
      .select("id");
    if (updateError) {
      throw new Error(`Failed updating campaign message SENT: ${updateError.message}`);
    }

    if (!updatedRows || updatedRows.length === 0) {
      console.error(
        JSON.stringify({
          event: "campaign_send_twilio_without_pending_row",
          campaignMessageId: campaignMessageRow.id,
          twilioMessageSid: messageSid,
        }),
      );
      return "skipped";
    }
    return "sent";
  } catch (e) {
    await supabase
      .from("CampaignMessage")
      .update({
        status: CampaignMessageStatus.FAILED,
        error: formatOutboundSendFailure(e),
      })
      .eq("id", campaignMessageRow.id)
      .eq("status", CampaignMessageStatus.PENDING);
    return "failed";
  }
}
