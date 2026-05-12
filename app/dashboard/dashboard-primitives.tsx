import type { ReactNode } from "react";
import { alertErrorClass, emptyStateClass } from "@/app/dashboard/ui";

export function DashboardPageHeader({
  title,
  actions,
}: {
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        {title}
      </h1>
      {actions ? (
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      ) : null}
    </div>
  );
}

export function DashboardErrorBanner({ message }: { message: string }) {
  return (
    <div className={alertErrorClass} role="alert">
      {message}
    </div>
  );
}

export function DashboardEmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={emptyStateClass}>
      <p className="font-medium text-zinc-800 dark:text-zinc-200">{title}</p>
      <div className="mt-2 space-y-2 text-sm leading-relaxed">{children}</div>
    </div>
  );
}
