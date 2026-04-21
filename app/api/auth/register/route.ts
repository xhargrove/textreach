/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(1).max(120),
});

export async function POST(request: Request) {
  return runApi(async () => {
    const body = registerSchema.parse(await request.json());
    const email = body.email.toLowerCase();
    const supabaseAdmin = getSupabaseAdminClient() as any;

    const { data: existingByEmail } = await supabaseAdmin
      .from("User")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    const existing = existingByEmail;
    if (existing) {
      throw ApiError.conflict("A user with this email already exists.");
    }

    const created = await supabaseAdmin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      user_metadata: { name: body.name },
    });
    if (created.error || !created.data.user) {
      throw ApiError.badRequest(
        created.error?.message || "Could not create auth user.",
      );
    }
    const slugBase = body.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "organization";

    const result = await (async () => {
      const nowIso = new Date().toISOString();
      const { data: user, error: userError } = await supabaseAdmin
        .from("User")
        .insert({
          id: randomUUID(),
          email,
          name: body.name,
          supabaseAuthUserId: created.data.user.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .select("id")
        .single();
      if (userError || !user) {
        throw new Error(`Failed to create local user: ${userError?.message ?? "unknown"}`);
      }

      let slug = slugBase;
      for (let i = 1; i <= 50; i += 1) {
        const { data: existingSlug } = await supabaseAdmin
          .from("Organization")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (!existingSlug) {
          break;
        }
        slug = `${slugBase}-${i}`;
      }

      const { data: organization, error: orgError } = await supabaseAdmin
        .from("Organization")
        .insert({
          id: randomUUID(),
          name: body.organizationName,
          slug,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .select("id")
        .single();
      if (orgError || !organization) {
        throw new Error(
          `Failed to create organization: ${orgError?.message ?? "unknown"}`,
        );
      }

      const { error: membershipError } = await supabaseAdmin
        .from("Membership")
        .insert({
          id: randomUUID(),
          userId: user.id,
          organizationId: organization.id,
          role: "OWNER",
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      if (membershipError) {
        throw new Error(
          `Failed to create membership: ${membershipError.message}`,
        );
      }

      return { userId: user.id, organizationId: organization.id };
    })().catch(async (e) => {
      await supabaseAdmin.auth.admin.deleteUser(created.data.user.id);
      throw e;
    });

    return NextResponse.json({ data: result }, { status: 201 });
  });
}
