import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-zinc-50 px-6 py-24 font-sans dark:bg-black">
      <main className="w-full max-w-xl space-y-6 text-center sm:text-left">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          TextReach
        </h1>
        <p className="text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
          Contacts live under the organization dashboard. Use your real{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            organization id
          </span>{" "}
          from the database (no sample data is embedded here).
        </p>
        <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Path pattern:{" "}
          <code className="rounded-md bg-zinc-200/80 px-2 py-0.5 font-mono text-xs text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
            /dashboard/&lt;organizationId&gt;/contacts
          </code>
        </p>
        <p className="text-sm text-zinc-500 dark:text-zinc-500">
          APIs require an authenticated session and membership (see{" "}
          <code className="font-mono text-xs">lib/auth/session.ts</code>{" "}
          and <code className="font-mono text-xs">lib/auth/require-org-member.ts</code>
          ). For local development only, set{" "}
          <code className="font-mono text-xs">DEV_IMPERSONATE_USER_ID</code>{" "}
          to a real <code className="font-mono text-xs">User.id</code> (see{" "}
          <code className="font-mono text-xs">.env.example</code>
          ) when no session exists.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/auth/sign-in"
            className="inline-flex rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            Sign in
          </Link>
          <Link
            href="/auth/sign-up"
            className="inline-flex rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            Create account
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            Dashboard index
          </Link>
        </div>
      </main>
    </div>
  );
}
