-- CreateTable
CREATE TABLE "OrganizationMessagingProfile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "messagingServiceSid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationMessagingProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SendingPhoneNumber" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "e164" TEXT NOT NULL,
    "label" TEXT,
    "twilioSid" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SendingPhoneNumber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationMessagingProfile_organizationId_key" ON "OrganizationMessagingProfile"("organizationId");

-- CreateIndex
CREATE INDEX "SendingPhoneNumber_organizationId_idx" ON "SendingPhoneNumber"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "SendingPhoneNumber_organizationId_e164_key" ON "SendingPhoneNumber"("organizationId", "e164");

-- AddForeignKey
ALTER TABLE "OrganizationMessagingProfile" ADD CONSTRAINT "OrganizationMessagingProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SendingPhoneNumber" ADD CONSTRAINT "SendingPhoneNumber_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
