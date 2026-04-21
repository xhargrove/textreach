import { NextResponse } from "next/server";

/**
 * Intentional tombstone: older docs or bookmarks may hit `/api/auth/*` (NextAuth-era).
 * Auth is Supabase-only (`lib/supabase/*`, `/auth/sign-in`). Do not reintroduce NextAuth here.
 */
export async function GET() {
  return NextResponse.json(
    { error: { code: "GONE", message: "NextAuth was removed. Use Supabase Auth." } },
    { status: 410 },
  );
}

export async function POST() {
  return GET();
}
