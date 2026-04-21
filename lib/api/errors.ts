export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  static unauthorized(message = "Authentication required") {
    return new ApiError(401, "UNAUTHORIZED", message);
  }

  static forbidden(message = "Forbidden") {
    return new ApiError(403, "FORBIDDEN", message);
  }

  static notFound(message = "Not found") {
    return new ApiError(404, "NOT_FOUND", message);
  }

  static conflict(message: string) {
    return new ApiError(409, "CONFLICT", message);
  }

  static badRequest(message: string) {
    return new ApiError(400, "BAD_REQUEST", message);
  }
}

/** Robust when ApiError is duplicated across bundles (instanceof may fail). */
export function isApiError(e: unknown): e is ApiError {
  return (
    e instanceof ApiError ||
    (typeof e === "object" &&
      e !== null &&
      (e as ApiError).name === "ApiError" &&
      typeof (e as ApiError).code === "string" &&
      typeof (e as ApiError).status === "number" &&
      typeof (e as ApiError).message === "string")
  );
}

export function errorBody(
  code: string,
  message: string,
  details?: Record<string, unknown>,
) {
  return {
    error: {
      code,
      message,
      ...(details && Object.keys(details).length > 0 ? { details } : {}),
    },
  };
}
