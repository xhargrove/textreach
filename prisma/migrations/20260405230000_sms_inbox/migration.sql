-- CreateEnum
CREATE TYPE "SmsMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateTable
CREATE TABLE "SmsConversation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "participantPhoneE164" TEXT NOT NULL,
    "contactId" TEXT,
    "receivingSendingPhoneNumberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsConversationMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "direction" "SmsMessageDirection" NOT NULL,
    "body" TEXT NOT NULL,
    "fromE164" TEXT NOT NULL,
    "toE164" TEXT NOT NULL,
    "twilioMessageSid" TEXT,
    "providerError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SmsConversation_organizationId_participantPhoneE164_key" ON "SmsConversation"("organizationId", "participantPhoneE164");

-- CreateIndex
CREATE INDEX "SmsConversation_organizationId_updatedAt_idx" ON "SmsConversation"("organizationId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SmsConversationMessage_twilioMessageSid_key" ON "SmsConversationMessage"("twilioMessageSid");

-- CreateIndex
CREATE INDEX "SmsConversationMessage_conversationId_createdAt_idx" ON "SmsConversationMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "SendingPhoneNumber_e164_idx" ON "SendingPhoneNumber"("e164");

-- AddForeignKey
ALTER TABLE "SmsConversation" ADD CONSTRAINT "SmsConversation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsConversation" ADD CONSTRAINT "SmsConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsConversation" ADD CONSTRAINT "SmsConversation_receivingSendingPhoneNumberId_fkey" FOREIGN KEY ("receivingSendingPhoneNumberId") REFERENCES "SendingPhoneNumber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsConversationMessage" ADD CONSTRAINT "SmsConversationMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "SmsConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
