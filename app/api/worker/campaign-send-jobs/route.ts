import { NextResponse } from "next/server";
import { runCampaignSendJobWorkerBatch } from "@/lib/campaigns/campaign-send-job-service";
import {
  isCampaignWorkerAuthorized,
  isCampaignWorkerConfigured,
} from "@/lib/worker/campaign-worker-auth";
import {
  ProductionLogEvents,
  logProductionAlert,
  logProductionInfo,
  logProductionWarn,
  shortIdForLog,
} from "@/lib/observability/production-log";

export const runtime = "nodejs";

/**
 * Campaign send worker:
 * - **Both** `CAMPAIGN_SEND_WORKER_SECRET` and `CRON_SECRET` set: `GET` (Vercel Cron) must use `Bearer <CRON_SECRET>`;
 *   `POST` must use `Bearer <CAMPAIGN_SEND_WORKER_SECRET>`.
 * - **Only one** secret set: that token works on both verbs (backward compatible).
 *
 * POST accepts optional JSON `{ "maxJobs": number }` (non-numbers ignored).
 * GET uses default `maxJobs` 5; batch size is clamped inside `runCampaignSendJobWorkerBatch`.
 */
async function handleWorker(request: Request, parseJsonBody: boolean) {
  if (!isCampaignWorkerConfigured()) {
    logProductionAlert({
      event: ProductionLogEvents.CAMPAIGN_WORKER_SECRET_MISSING,
    });
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "Worker is not configured. Set CAMPAIGN_SEND_WORKER_SECRET and/or CRON_SECRET.",
        },
      },
      { status: 503 },
    );
  }

  if (!isCampaignWorkerAuthorized(request, parseJsonBody ? "manual" : "cron")) {
    logProductionWarn({
      event: ProductionLogEvents.CAMPAIGN_WORKER_UNAUTHORIZED,
      hasAuthorizationHeader: Boolean(request.headers.get("authorization")),
    });
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid worker credentials." } },
      { status: 401 },
    );
  }

  let maxJobs = 5;
  if (parseJsonBody) {
    try {
      const body: unknown = await request.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "maxJobs" in body &&
        typeof (body as { maxJobs: unknown }).maxJobs === "number"
      ) {
        maxJobs = (body as { maxJobs: number }).maxJobs;
      }
    } catch {
      // empty body
    }
  }

  const result = await runCampaignSendJobWorkerBatch(maxJobs);
  logProductionInfo({
    event: ProductionLogEvents.CAMPAIGN_WORKER_BATCH_HTTP_OK,
    processed: result.processed,
    lastJobIdSuffix: shortIdForLog(result.lastJobId ?? undefined),
    trigger: parseJsonBody ? "post" : "get",
  });
  return NextResponse.json({ data: result });
}

export async function GET(request: Request) {
  return handleWorker(request, false);
}

export async function POST(request: Request) {
  return handleWorker(request, true);
}
