import { after, NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { launchCampaign } from "@/lib/campaigns/campaign-service";
import { runCampaignSendJobWorkerBatch } from "@/lib/campaigns/campaign-send-job-service";
import {
  ProductionLogEvents,
  logProductionAlert,
  logProductionInfo,
  shortIdForLog,
  truncateForLog,
} from "@/lib/observability/production-log";

type RouteContext = {
  params: Promise<{ organizationId: string; campaignId: string }>;
};

/** Launch returns quickly; send work continues in `after()` (see below). */
export const maxDuration = 60;

function afterLaunchDrainJobCount(): number {
  const raw = process.env.CAMPAIGN_SEND_AFTER_LAUNCH_MAX_JOBS;
  const n = raw ? Number(raw) : 25;
  if (!Number.isFinite(n)) {
    return 25;
  }
  return Math.min(Math.max(Math.floor(n), 1), 100);
}

/**
 * Transitions DRAFT → SENDING, creates recipient rows + PENDING CampaignSendJob.
 * When `sendJob` is present, schedules `runCampaignSendJobWorkerBatch` via Next.js `after()`
 * so Twilio sends run without the browser calling the worker secret endpoint.
 * For separate hosts / long queues, still use `POST /api/worker/campaign-send-jobs` + cron.
 */
export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const result = await launchCampaign(organizationId, campaignId);

    if ("sendJob" in result && result.sendJob) {
      const maxJobs = afterLaunchDrainJobCount();
      after(() => {
        void runCampaignSendJobWorkerBatch(maxJobs)
          .then((r) => {
            logProductionInfo({
              event: ProductionLogEvents.CAMPAIGN_AFTER_LAUNCH_DRAIN_OK,
              organizationId,
              campaignId,
              processed: r.processed,
              lastJobIdSuffix: shortIdForLog(r.lastJobId ?? undefined),
            });
          })
          .catch((e: unknown) => {
            logProductionAlert({
              event: ProductionLogEvents.CAMPAIGN_AFTER_LAUNCH_DRAIN_FAILED,
              organizationId,
              campaignId,
              error: truncateForLog(
                e instanceof Error ? e.message : String(e),
                400,
              ),
            });
          });
      });
    }

    return NextResponse.json({
      data: result,
    });
  });
}
