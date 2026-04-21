-- CreateEnum
CREATE TYPE "CampaignSendJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELED');

-- CreateTable
CREATE TABLE "CampaignSendJob" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "status" "CampaignSendJobStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignSendJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CampaignSendJob_organizationId_idx" ON "CampaignSendJob"("organizationId");

-- CreateIndex
CREATE INDEX "CampaignSendJob_campaignId_idx" ON "CampaignSendJob"("campaignId");

-- CreateIndex
CREATE INDEX "CampaignSendJob_status_createdAt_idx" ON "CampaignSendJob"("status", "createdAt");

-- At most one active (PENDING or RUNNING) job per campaign — prevents duplicate concurrent send work.
CREATE UNIQUE INDEX "CampaignSendJob_active_campaign_unique" ON "CampaignSendJob" ("campaignId") WHERE status IN ('PENDING', 'RUNNING');

-- AddForeignKey
ALTER TABLE "CampaignSendJob" ADD CONSTRAINT "CampaignSendJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignSendJob" ADD CONSTRAINT "CampaignSendJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
