import { describe, expect, it } from "vitest";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";

describe("formatOrgApiUserMessage", () => {
  it("formats VALIDATION_ERROR issues without exposing raw codes", () => {
    const msg = formatOrgApiUserMessage({
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: {
        issues: [
          { path: ["messagingServiceSid"], message: "Must be MG…", code: "invalid_string" },
          { path: ["e164"], message: "Too short", code: "too_small" },
        ],
      },
    });
    expect(msg).toBe(
      "messagingServiceSid: Must be MG… e164: Too short",
    );
  });

  it("falls through to message when validation details are missing", () => {
    expect(
      formatOrgApiUserMessage({
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
      }),
    ).toBe("Request validation failed");
  });

  it("maps auth errors to friendly copy", () => {
    expect(
      formatOrgApiUserMessage({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      }),
    ).toContain("sign in");
    expect(
      formatOrgApiUserMessage({
        code: "FORBIDDEN",
        message: "Forbidden",
      }),
    ).toContain("permission");
  });
});
