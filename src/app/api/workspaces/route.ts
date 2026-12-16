import crypto from "node:crypto";
import { asc, count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, workspaceMembers, workspaces } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import { generateUniqueSlug, validateSlug } from "@/lib/slugs";

export const dynamic = "force-dynamic";

const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(60),
  slug: z.string().trim().toLowerCase().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const db = getDb();

    const rows = db
      .select({
        workspace: workspaces,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, session.user.id))
      .orderBy(asc(workspaces.createdAt))
      .all();

    const enriched = rows.map((row) => {
      const memberCountRow = db
        .select({ total: count() })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, row.workspace.id))
        .get();
      const projectCountRow = db
        .select({ total: count() })
        .from(projects)
        .where(eq(projects.workspaceId, row.workspace.id))
        .get();

      return {
        ...row.workspace,
        role: row.role,
        memberCount: memberCountRow?.total ?? 0,
        projectCount: projectCountRow?.total ?? 0,
        planLimits: getPlanConfig(row.workspace.plan),
      };
    });

    return NextResponse.json(
      {
        workspaces: enriched,
        activeWorkspaceId: session.workspace.id,
      },
      { status: 200 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawBody = await parseJsonBody(req);
    const parsed = createWorkspaceSchema.parse(rawBody);
    const db = getDb();

    let resolvedSlug: string;
    if (parsed.slug !== undefined && parsed.slug.length > 0) {
      const check = validateSlug(parsed.slug);
      if (!check.valid) {
        throw new AuthError(
          check.error ?? "Invalid workspace slug",
          400,
          check.code === "RESERVED_SLUG" ? "RESERVED_SLUG" : "INVALID_SLUG",
        );
      }
      const existing = db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.slug, check.normalized))
        .get();
      if (existing) {
        throw new AuthError(
          `Workspace slug "${check.normalized}" is already taken.`,
          409,
          "SLUG_TAKEN",
        );
      }
      resolvedSlug = check.normalized;
    } else {
      resolvedSlug = await generateUniqueSlug(
        parsed.name,
        (candidate) => {
          const existing = db
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(eq(workspaces.slug, candidate))
            .get();
          return Boolean(existing);
        },
        "studio",
      );
    }

    const nowIso = new Date().toISOString();
    const workspaceId = `ws_${crypto.randomUUID().replace(/-/g, "")}`;
    const memberId = `wsm_${crypto.randomUUID().replace(/-/g, "")}`;

    const createdWorkspace = db.transaction((tx) => {
      const wsRow = {
        id: workspaceId,
        name: parsed.name,
        slug: resolvedSlug,
        ownerId: session.user.id,
        plan: "free" as const,
        monthlyVisitsUsed: 0,
        storageBytesUsed: 0,
        aiCreditsUsed: 0,
        spendingCapCents: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.insert(workspaces).values(wsRow).run();

      tx.insert(workspaceMembers)
        .values({
          id: memberId,
          workspaceId,
          userId: session.user.id,
          role: "owner",
          invitedEmail: session.user.email,
          createdAt: nowIso,
        })
        .run();

      return wsRow;
    });

    return NextResponse.json(
      {
        workspace: {
          ...createdWorkspace,
          role: "owner" as const,
        },
        role: "owner" as const,
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
