"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export function SignOutButton() {
  async function onSignOut() {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    window.location.assign("/auth/sign-in");
  }

  return (
    <button
      type="button"
      className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
      onClick={() => void onSignOut()}
    >
      Sign out
    </button>
  );
}
