import twilio from "twilio";
import { tryTwilioEnv } from "./twilio-env";

export function getTwilioRestClient(): ReturnType<typeof twilio> {
  const env = tryTwilioEnv();
  if (!env) {
    throw new Error("Twilio credentials are not configured");
  }
  return twilio(env.accountSid, env.authToken);
}
