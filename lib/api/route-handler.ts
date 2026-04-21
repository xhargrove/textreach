import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@/app/generated/prisma/client";
import { ApiError, errorBody } from "./errors";

export async function runApi(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json(
        errorBody(e.code, e.message),
        { status: e.status },
      );
    }
    if (e instanceof ZodError) {
      const msg = e.issues.map((i) => i.message).join("; ");
      return NextResponse.json(errorBody("VALIDATION_ERROR", msg), {
        status: 400,
      });
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json(
        errorBody("CONFLICT", "A record with this unique value already exists"),
        { status: 409 },
      );
    }
    console.error(e);
    return NextResponse.json(
      errorBody("INTERNAL_ERROR", "An unexpected error occurred"),
      { status: 500 },
    );
  }
}
