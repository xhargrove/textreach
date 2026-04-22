import { NextResponse } from "next/server";
import { runCampaignSendJobWorkerBatch } from "@/lib/campaigns/campaign-send-job-service";
import {
  isCampaignWorkerAuthorized,
  isCampaignWorkerConfigured,
} from "@/lib/worker/campaign-worker-auth";

export const runtime = "nodejs";

/**
 * Campaign send worker: `Authorization: Bearer <CAMPAIGN_SEND_WORKER_SECRET>` or,
 * for Vercel Cron, `Bearer <CRON_SECRET>` (see `.env.example`).
 *
 * POST accepts optional JSON `{ "maxJobs": number }`.
 * GET uses default maxJobs (for Vercel Cron, which issues GET).
 */
async function handleWorker(request: Request, parseJsonBody: boolean) {
  if (!isCampaignWorkerConfigured()) {
    console.error(
      JSON.stringify({ event: "campaign_send_worker_secret_missing" }),
    );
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

  if (!isCampaignWorkerAuthorized(request)) {
    console.warn(
      JSON.stringify({
        event: "campaign_send_worker_unauthorized",
        hasAuthorizationHeader: Boolean(request.headers.get("authorization")),
      }),
    );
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
  return NextResponse.json({ data: result });
}

export async function GET(request: Request) {
  return handleWorker(request, false);
}

export async function POST(request: Request) {
  return handleWorker(request, true);
}
