/**
 * Browser fetch helper for org-scoped JSON APIs (same error envelope as route handlers).
 */

import { z } from "zod";

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
};

const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

function successEnvelopeSchema<T>(dataSchema: z.ZodType<T>) {
  return z.object({ data: dataSchema });
}

export async function orgApiJson<T>(
  path: string,
  dataSchema: z.ZodType<T>,
  init?: RequestInit,
): Promise<
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiErrorBody["error"] }
> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers as HeadersInit | undefined);
  if (
    method !== "GET" &&
    method !== "HEAD" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers,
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
    const parsedErr = errorEnvelopeSchema.safeParse(body);
    if (parsedErr.success) {
      return {
        ok: false,
        status: res.status,
        error: parsedErr.data.error,
      };
    }
    const err = body as Partial<ApiErrorBody>;
    const error = err.error ?? {
      code: "HTTP_ERROR",
      message: res.statusText || "Request failed",
    };
    return { ok: false, status: res.status, error };
  }

  const envelope = successEnvelopeSchema(dataSchema).safeParse(body);
  if (!envelope.success) {
    return {
      ok: false,
      status: res.status,
      error: {
        code: "INVALID_RESPONSE_ENVELOPE",
        message: envelope.error.issues
          .map((i) => i.message)
          .join("; "),
        details: { zodIssues: envelope.error.issues },
      },
    };
  }

  return {
    ok: true,
    status: res.status,
    data: envelope.data.data,
  };
}
