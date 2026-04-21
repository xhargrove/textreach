/**
 * Resolve the authenticated TextReach user id for this HTTP request.
 *
 * Wire this to your real session layer (e.g. NextAuth `getServerSession`,
 * Clerk `auth()`, custom JWT/cookie validation). This module intentionally
 * performs no credential verification so that auth is not duplicated here.
 */
export async function getSessionUserId(_request: Request): Promise<string | null> {
  void _request;
  return null;
}
