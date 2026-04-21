/* eslint-disable @typescript-eslint/no-explicit-any */
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { tryTwilioEnv, twilioEnvIssues } from "./twilio-env";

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
  const supabase = getSupabaseAdminClient() as any;

  if (opts?.sendingPhoneNumberId?.trim()) {
    const { data: explicit, error } = await supabase
      .from("SendingPhoneNumber")
      .select("e164")
      .eq("id", opts.sendingPhoneNumberId.trim())
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (error) {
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
