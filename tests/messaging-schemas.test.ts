import { describe, expect, it } from "vitest";
import {
  createSendingPhoneBodySchema,
  updateMessagingProfileBodySchema,
} from "@/lib/messaging/messaging-schemas";

describe("messaging-schemas", () => {
  it("treats empty twilioSid string as omitted/null-compatible on create", () => {
    const parsed = createSendingPhoneBodySchema.parse({
      e164: "+15551234567",
      twilioSid: "",
      isDefault: false,
    });
    expect(parsed.twilioSid == null || parsed.twilioSid === undefined).toBe(true);
  });

  it("accepts valid MG messagingServiceSid on profile patch", () => {
    const sid = `MG${"a".repeat(32)}`;
    const parsed = updateMessagingProfileBodySchema.parse({
      messagingServiceSid: sid,
    });
    expect(parsed.messagingServiceSid).toBe(sid);
  });

  it("rejects malformed MG sid", () => {
    expect(() =>
      updateMessagingProfileBodySchema.parse({ messagingServiceSid: "MGshort" }),
    ).toThrow();
  });
});
