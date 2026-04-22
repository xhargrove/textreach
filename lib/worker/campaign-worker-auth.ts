/**
 * Auth for `GET`/`POST` /api/worker/campaign-send-jobs.
 * - `CAMPAIGN_SEND_WORKER_SECRET`: manual/cron POST (e.g. external schedulers).
 * - `CRON_SECRET`: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` (see Vercel cron docs).
 */
export function isCampaignWorkerConfigured(): boolean {
  return Boolean(
    process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim() ||
      process.env.CRON_SECRET?.trim(),
  );
}

export function isCampaignWorkerAuthorized(request: Request): boolean {
  const auth = request.headers.get("authorization")?.trim();
  if (!auth?.startsWith("Bearer ")) return false;
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const workerSecret = process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (workerSecret && token === workerSecret) return true;
  if (cronSecret && token === cronSecret) return true;
  return false;
}
