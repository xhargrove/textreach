/** Shared Tailwind class strings for dashboard pages (matches root app zinc/Geist look). */

export const panelClass =
  "rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950";

export const labelClass =
  "mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300";

export const inputClass =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-zinc-400 focus:ring-2 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:ring-zinc-600";

export const btnPrimaryClass =
  "inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200";

export const btnSecondaryClass =
  "inline-flex items-center justify-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900";

export const tableWrapClass = "overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800";

export const thClass =
  "border-b border-zinc-200 bg-zinc-50 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400";

export const tdClass =
  "border-b border-zinc-100 px-4 py-3 text-sm text-zinc-800 dark:border-zinc-800 dark:text-zinc-200";

export const alertErrorClass =
  "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200";

export const alertSuccessClass =
  "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200";

/** Centered empty state inside a panel (no table chrome). */
export const emptyStateClass =
  "rounded-lg border border-dashed border-zinc-200 bg-zinc-50/80 px-6 py-10 text-center text-sm leading-relaxed text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400";
