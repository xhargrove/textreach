import Link from "next/link";
import { redirect } from "next/navigation";
import { dashboardEntryRedirect } from "@/lib/auth/auth-navigation";
import { getServerSessionUserId } from "@/lib/auth/session";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function DashboardIndexPage() {
  const userId = await getServerSessionUserId();
  if (!userId) {
    redirect("/auth/sign-in?next=%2Fdashboard");
  }

  const supabase = getSupabaseAdminClient();
  const { data: firstMembership } = await supabase
    .from("Membership")
    .select("organizationId")
    .eq("userId", userId)
    .order("createdAt", { ascending: true })
    .limit(1)
    .maybeSingle();
  const firstOrganizationId =
    ((firstMembership as { organizationId: string } | null)?.organizationId ??
      null);

  const target = dashboardEntryRedirect({
    userId,
    firstOrganizationId,
  });
  if (target) {
    redirect(target);
  }

  return (
    <div className="mx-auto max-w-lg px-6 py-16 font-sans">
      <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        Dashboard
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Your account has no organization memberships yet. Create one through the
        sign-up flow or add a membership row in the database.
      </p>
      <Link
        href="/"
        className="mt-8 inline-block text-sm font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
      >
        ← Home
      </Link>
    </div>
  );
}
