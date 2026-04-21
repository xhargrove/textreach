import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: { code: "GONE", message: "NextAuth was removed. Use Supabase Auth." } },
    { status: 410 },
  );
}

export async function POST() {
  return GET();
}
