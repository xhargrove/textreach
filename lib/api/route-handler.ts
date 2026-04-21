import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@/app/generated/prisma/client";
import { errorBody, isApiError } from "./errors";

function sanitizeMessage(msg: string, max = 500): string {
  return msg.length <= max ? msg : `${msg.slice(0, max)}…`;
}

function logUnhandledError(requestRef: string, e: unknown) {
  const payload: Record<string, unknown> = {
    event: "api_unhandled_error",
    requestRef,
  };
  if (e instanceof Error) {
    payload.errName = e.name;
    payload.errMessage = sanitizeMessage(e.message);
  } else {
    payload.errType = typeof e;
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    payload.prismaCode = e.code;
  }
  console.error(JSON.stringify(payload));
}

export async function runApi(
  handler: () => Promise<Response>,
): Promise<Response> {
  const requestRef = randomUUID();
  try {
    return await handler();
  } catch (e) {
    if (isApiError(e)) {
      return NextResponse.json(
        errorBody(e.code, e.message),
        { status: e.status },
      );
    }
    if (e instanceof ZodError) {
      const issues = e.issues.map((i) => ({
        path: i.path,
        message: i.message,
        code: i.code,
      }));
      return NextResponse.json(
        errorBody("VALIDATION_ERROR", "Request validation failed", {
          issues,
        }),
        { status: 400 },
      );
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json(
        errorBody("CONFLICT", "A record with this unique value already exists", {
          prismaCode: e.code,
        }),
        { status: 409 },
      );
    }
    logUnhandledError(requestRef, e);
    return NextResponse.json(
      errorBody("INTERNAL_ERROR", "An unexpected error occurred", {
        requestRef,
      }),
      { status: 500 },
    );
  }
}
