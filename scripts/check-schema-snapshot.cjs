/**
 * Ensures `supabase/sql/textreach_public_schema.sql` still contains constructs
 * that only appear in Prisma migrations (partial indexes, etc.).
 * See docs/SCHEMA_SYNC.md.
 */
const fs = require("node:fs");
const path = require("node:path");

const sqlPath = path.join(__dirname, "..", "supabase", "sql", "textreach_public_schema.sql");
const sql = fs.readFileSync(sqlPath, "utf8");

const requiredSubstrings = [
  "CampaignSendJob_active_campaign_unique",
  'WHERE status IN (\'PENDING\', \'RUNNING\')',
];

let failed = false;
for (const s of requiredSubstrings) {
  if (!sql.includes(s)) {
    console.error(`check-schema-snapshot: missing expected marker: ${s}`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

console.log("check-schema-snapshot: OK");
