/**
 * Auth for `GET`/`POST` /api/worker/campaign-send-jobs.
 * - **Both secrets set:** `GET` (Vercel Cron) must use `CRON_SECRET`; `POST` (manual / external schedulers) must use `CAMPAIGN_SEND_WORKER_SECRET`.
 * - **Only one secret set:** that token is accepted on **both** verbs so single-secret deploys keep working.
 */
export type CampaignWorkerAuthMode = "cron" | "manual";

export function isCampaignWorkerConfigured(): boolean {
  return Boolean(
    process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim() ||
      process.env.CRON_SECRET?.trim(),
  );
}

export function isCampaignWorkerAuthorized(
  request: Request,
  mode: CampaignWorkerAuthMode,
): boolean {
  const raw = request.headers.get("authorization")?.trim();
  if (!raw) return false;
  const m = /^Bearer\s+(.+)$/i.exec(raw);
  if (!m) return false;
  const token = m[1].trim();
  const workerSecret = process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (cronSecret && workerSecret) {
    if (mode === "cron") return token === cronSecret;
    return token === workerSecret;
  }

  if (workerSecret && token === workerSecret) return true;
  if (cronSecret && token === cronSecret) return true;
  return false;
}
