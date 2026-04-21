import Link from "next/link";

export default function DashboardIndexPage() {
  return (
    <div className="mx-auto max-w-lg px-6 py-16 font-sans">
      <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        Dashboard
      </h1>
      <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        Choose an organization by id. There is no placeholder organization in
        this app—navigate to{" "}
        <code className="rounded bg-zinc-200 px-1 font-mono text-xs dark:bg-zinc-800">
          /dashboard/&lt;organizationId&gt;/contacts
        </code>{" "}
        with an id that exists in your database and that your signed-in user
        can access.
      </p>
      <p className="mt-6 text-sm text-zinc-500">
        Append your organization id and{" "}
        <span className="font-mono text-xs">/contacts</span> to{" "}
        <span className="font-mono text-xs">/dashboard/</span>.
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
