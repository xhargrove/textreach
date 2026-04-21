/**
 * Platform Twilio credentials from environment (dotenv loaded via prisma.config / Next).
 * Per-organization subaccount secrets are intentionally not in scope for this minimal integration.
 */

export type TwilioEnv = {
  accountSid: string;
  authToken: string;
};

export function tryTwilioEnv(): TwilioEnv | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!accountSid || !authToken) {
    return null;
  }
  return { accountSid, authToken };
}

export function twilioEnvIssues(): string[] {
  const issues: string[] = [];
  if (!process.env.TWILIO_ACCOUNT_SID?.trim()) {
    issues.push("TWILIO_ACCOUNT_SID is not set");
  }
  if (!process.env.TWILIO_AUTH_TOKEN?.trim()) {
    issues.push("TWILIO_AUTH_TOKEN is not set");
  }
  return issues;
}
