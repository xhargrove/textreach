/**
 * Browser fetch helper for org-scoped JSON APIs (same error envelope as route handlers).
 */

export type ApiErrorBody = {
  error: { code: string; message: string };
};

export async function orgApiJson<T>(
  path: string,
  init?: RequestInit,
): Promise<
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiErrorBody["error"] }
> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return {
      ok: false,
      status: res.status,
      error: {
        code: "PARSE_ERROR",
        message: "Invalid JSON response",
      },
    };
  }

  if (!res.ok) {
    const err = body as Partial<ApiErrorBody>;
    const error = err.error ?? {
      code: "HTTP_ERROR",
      message: res.statusText || "Request failed",
    };
    return { ok: false, status: res.status, error };
  }

  return {
    ok: true,
    status: res.status,
    data: (body as { data: T }).data,
  };
}
