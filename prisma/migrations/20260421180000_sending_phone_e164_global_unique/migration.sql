-- Inbound SMS routing resolves org by `To` E.164 alone; duplicate numbers across orgs are invalid.
DROP INDEX IF EXISTS "SendingPhoneNumber_organizationId_e164_key";
DROP INDEX IF EXISTS "SendingPhoneNumber_e164_idx";
CREATE UNIQUE INDEX "SendingPhoneNumber_e164_key" ON "SendingPhoneNumber"("e164");
