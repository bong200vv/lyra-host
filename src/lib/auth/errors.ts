import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { UserRow } from "@/db/schema";
import type { PublicUser } from "@/lib/types";

export class AuthError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 401,
    code = "AUTH_ERROR",
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    handle: user.handle,
    bio: user.bio,
    avatarPalette: user.avatarPalette,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function parseJsonBody<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AuthError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
}

function isSqliteUniqueError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { code?: string; cause?: { code?: string }; message?: string };
  if (
    err.code === "SQLITE_CONSTRAINT_UNIQUE" ||
    err.cause?.code === "SQLITE_CONSTRAINT_UNIQUE"
  ) {
    return true;
  }
  return (
    typeof err.message === "string" &&
    err.message.includes("UNIQUE constraint failed")
  );
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? "Invalid request payload",
        code: "VALIDATION_ERROR",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  if (isSqliteUniqueError(error)) {
    return NextResponse.json(
      {
        error: "Resource already exists",
        code: "CONFLICT",
      },
      { status: 409 },
    );
  }

  console.error("[lyra] Unhandled API error:", error);
  return NextResponse.json(
    {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    },
    { status: 500 },
  );
}
