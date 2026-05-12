import type { ApiErrorBody } from "./org-client";

type ValidationIssue = {
  path?: unknown;
  message?: unknown;
};

function formatValidationIssues(details: Record<string, unknown>): string | null {
  const raw = details.issues;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const lines = raw.map((item) => {
    const issue = item as ValidationIssue;
    const path = Array.isArray(issue.path)
      ? issue.path.filter((p) => typeof p === "string" || typeof p === "number").join(".")
      : "";
    const msg = typeof issue.message === "string" ? issue.message : "Invalid value";
    return path ? `${path}: ${msg}` : msg;
  });
  return lines.join(" ");
}

/**
 * Turns API error envelopes into copy suitable for alerts (no raw error codes).
 */
export function formatOrgApiUserMessage(error: ApiErrorBody["error"]): string {
  const fromIssues =
    error.code === "VALIDATION_ERROR" && error.details
      ? formatValidationIssues(error.details as Record<string, unknown>)
      : null;
  if (fromIssues) return fromIssues;

  switch (error.code) {
    case "UNAUTHORIZED":
      return "You need to sign in again.";
    case "FORBIDDEN":
      return "You don’t have permission to do that.";
    case "NOT_FOUND":
      return error.message || "That item could not be found.";
    case "CONFLICT":
    case "BAD_REQUEST":
    case "MESSAGING_NOT_READY":
      return error.message;
    default:
      return error.message || "Something went wrong. Try again.";
  }
}
