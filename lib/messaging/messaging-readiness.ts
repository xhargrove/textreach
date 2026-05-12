import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { tryTwilioEnv, twilioEnvIssues } from "./twilio-env";
import {
  ProductionLogEvents,
  logProductionAlert,
  truncateForLog,
} from "@/lib/observability/production-log";

export type MessagingReadiness = {
  ready: boolean;
  reasons: string[];
};

export type MessagingReadinessOptions = {
  /** When set, Twilio can send using this org-owned number without default/MG. */
  sendingPhoneNumberId?: string | null;
};

/**
 * Deterministic checks for whether this organization can send SMS with the current env + DB config.
 */
export async function evaluateMessagingReadiness(
  organizationId: string,
  opts?: MessagingReadinessOptions,
): Promise<MessagingReadiness> {
  const reasons: string[] = [];
  reasons.push(...twilioEnvIssues());

  let hasSender = false;
  const supabase = getSupabaseAdminClient();

  if (opts?.sendingPhoneNumberId?.trim()) {
    const { data: explicit, error } = await supabase
      .from("SendingPhoneNumber")
      .select("e164")
      .eq("id", opts.sendingPhoneNumberId.trim())
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (error) {
      logProductionAlert({
        event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
        organizationId,
        operation: "readiness_explicit_sending_phone",
        message: truncateForLog(error.message),
      });
      throw new Error(`Failed to load sending phone number: ${error.message}`);
    }
    hasSender = Boolean(explicit?.e164?.trim());
    if (!hasSender) {
      reasons.push(
        "The selected sending phone number was not found for this organization.",
      );
    }
  } else {
    const { data: profile, error: profileError } = await supabase
      .from("OrganizationMessagingProfile")
      .select("messagingServiceSid")
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (profileError) {
      logProductionAlert({
        event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
        organizationId,
        operation: "readiness_messaging_profile",
        message: truncateForLog(profileError.message),
      });
      throw new Error(
        `Failed to load messaging profile: ${profileError.message}`,
      );
    }
    const messagingServiceSid = profile?.messagingServiceSid?.trim() ?? null;

    const { data: defaultPhone, error: phoneError } = await supabase
      .from("SendingPhoneNumber")
      .select("e164")
      .eq("organizationId", organizationId)
      .eq("isDefault", true)
      .maybeSingle();
    if (phoneError) {
      logProductionAlert({
        event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
        organizationId,
        operation: "readiness_default_sending_phone",
        message: truncateForLog(phoneError.message),
      });
      throw new Error(`Failed to load default phone number: ${phoneError.message}`);
    }

    hasSender =
      Boolean(messagingServiceSid) || Boolean(defaultPhone?.e164?.trim());

    if (!hasSender) {
      reasons.push(
        "Set a default sending phone number or an organization Messaging Service SID (MG…), or choose a sending phone for this send.",
      );
    }
  }

  const envOk = tryTwilioEnv() !== null;
  const ready = envOk && hasSender;

  return { ready, reasons };
}
