import { NextResponse } from "next/server";
import { z } from "zod";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { registerOrganizationOwner } from "@/lib/auth/register-account";
import { checkRegisterRateLimit } from "@/lib/auth/register-rate-limit";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  const rateLimited = checkRegisterRateLimit(request);
  if (rateLimited) return rateLimited;

  return runApi(async () => {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      throw ApiError.badRequest("Invalid JSON body.");
    }

    const body = registerSchema.parse(json);
    const result = await registerOrganizationOwner(getSupabaseAdminClient(), {
      name: body.name,
      email: body.email,
      password: body.password,
      organizationName: body.organizationName,
    });

    return NextResponse.json({ data: result }, { status: 201 });
  });
}
