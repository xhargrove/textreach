import { NextResponse } from "next/server";
import { runCampaignSendJobWorkerBatch } from "@/lib/campaigns/campaign-send-job-service";

export const runtime = "nodejs";

/**
 * Processes up to `maxJobs` pending campaign send jobs (default 5).
 * Secure with `Authorization: Bearer <CAMPAIGN_SEND_WORKER_SECRET>`.
 * Invoke from cron (e.g. Vercel cron), a long-running process, or manually after launch.
 */
export async function POST(request: Request) {
  const secret = process.env.CAMPAIGN_SEND_WORKER_SECRET?.trim();
  if (!secret) {
    console.error(
      JSON.stringify({ event: "campaign_send_worker_secret_missing" }),
    );
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: "Worker is not configured." } },
      { status: 503 },
    );
  }

  const auth = request.headers.get("authorization")?.trim();
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Invalid worker credentials." } },
      { status: 401 },
    );
  }

  let maxJobs = 5;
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

  const result = await runCampaignSendJobWorkerBatch(maxJobs);
  return NextResponse.json({ data: result });
}
