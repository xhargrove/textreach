import type { NextRequest } from "next/server";
import { assertProductionRuntimeEnvOnce } from "@/lib/env/deployment";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  assertProductionRuntimeEnvOnce();
  return updateSupabaseSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static assets and image optimizer:
     * - _next/static
     * - _next/image
     * - favicon.ico
     * - common image file extensions
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
