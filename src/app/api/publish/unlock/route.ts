import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { leadCaptures } from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/auth/password";
import {
  emitPublishWebhookEvent,
  setProjectUnlockCookie,
} from "@/lib/publishing";
import {
  lookupProjectByIdOrSlug,
  stripControlChars,
  toPublishErrorResponse,
} from "../_helpers";

export const dynamic = "force-dynamic";

const unlockBodySchema = z.object({
  projectId: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  password: z.string().max(128).optional(),
  email: z.string().trim().max(254).optional(),
  note: z.string().max(500).optional(),
});

const emailValidator = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(254);

export async function POST(req: Request) {
  try {
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = unlockBodySchema.parse(rawBody);

    if (!parsed.projectId && !parsed.slug) {
      throw new AuthError(
        "Either projectId or slug is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const project = lookupProjectByIdOrSlug({
      projectId: parsed.projectId,
      slug: parsed.slug,
    });

    if (!project || project.status !== "published" || !project.activeReleaseId) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    if (project.visibility === "private") {
      throw new AuthError(
        "This showcase is private and requires workspace membership.",
        403,
        "PRIVATE_PROJECT",
      );
    }

    if (project.visibility === "public" || project.visibility === "unlisted") {
      return NextResponse.json(
        {
          unlocked: true,
          visibility: project.visibility,
          projectId: project.id,
          slug: project.slug,
        },
        { status: 200 },
      );
    }

    if (project.visibility === "password") {
      const candidatePassword = parsed.password ?? "";
      if (candidatePassword.length === 0) {
        throw new AuthError(
          "Access password is required.",
          400,
          "PASSWORD_REQUIRED",
        );
      }

      const storedHash = project.accessPasswordHash ?? DUMMY_PASSWORD_HASH;
      const matches = await verifyPassword(candidatePassword, storedHash);
      if (!project.accessPasswordHash || !matches) {
        throw new AuthError(
          "Incorrect password. Try again.",
          401,
          "INVALID_PASSWORD",
        );
      }

      const res = NextResponse.json(
        {
          unlocked: true,
          kind: "password",
          projectId: project.id,
          slug: project.slug,
        },
        { status: 200 },
      );

      setProjectUnlockCookie(res, {
        id: project.id,
        visibility: "password",
        accessPasswordHash: project.accessPasswordHash,
      });

      return res;
    }

    // email_gate
    const rawEmail = parsed.email ?? "";
    if (rawEmail.length === 0) {
      throw new AuthError(
        "Email address is required.",
        400,
        "EMAIL_REQUIRED",
      );
    }

    const emailCheck = emailValidator.safeParse(rawEmail);
    if (!emailCheck.success) {
      throw new AuthError(
        "Enter a valid email address.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const normalizedEmail = emailCheck.data.toLowerCase();
    const cleanNote = stripControlChars(parsed.note ?? "", 500);
    const leadId = `lead_${crypto.randomUUID().replace(/-/g, "")}`;
    const createdAt = new Date().toISOString();

    const db = getDb();
    db.insert(leadCaptures)
      .values({
        id: leadId,
        projectId: project.id,
        email: normalizedEmail,
        note: cleanNote,
        createdAt,
      })
      .run();

    await emitPublishWebhookEvent(project.workspaceId, "lead.captured", {
      projectId: project.id,
      slug: project.slug,
      leadId,
      email: normalizedEmail,
      createdAt,
    });

    const res = NextResponse.json(
      {
        unlocked: true,
        kind: "email_gate",
        projectId: project.id,
        slug: project.slug,
        leadId,
      },
      { status: 200 },
    );

    setProjectUnlockCookie(res, {
      id: project.id,
      visibility: "email_gate",
      accessPasswordHash: null,
    });

    return res;
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}
