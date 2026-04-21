/**
 * Shared audience rules for campaign targeting (client + server).
 * No server-only imports — safe to import from Client Components.
 */

export const CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE =
  "Choose at least one list, tag, or segment before sending.";

export type AudienceSelection = {
  targetListIds: readonly string[];
  targetTagIds: readonly string[];
  targetSegmentId: string | null | undefined;
};

export function hasAudienceSelection(a: AudienceSelection): boolean {
  return (
    a.targetListIds.length > 0 ||
    a.targetTagIds.length > 0 ||
    Boolean(a.targetSegmentId?.trim())
  );
}
