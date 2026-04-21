import { redirect } from "next/navigation";
import { authPageRedirect } from "@/lib/auth/auth-navigation";
import { getServerSessionUserId } from "@/lib/auth/session";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const userId = await getServerSessionUserId();
  const qp = await searchParams;
  const target = authPageRedirect({ userId, nextPath: qp.next });
  if (target) {
    redirect(target);
  }
  return <SignInForm nextPath={qp.next || "/dashboard"} />;
}
