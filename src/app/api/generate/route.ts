import { and, eq, lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, workspaces } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import {
  assertSafeExternalUrl,
  generateCreativeAssist,
  GENERATION_MODES,
  getByokConfig,
  isBedrockConfigured,
  isByokConfigured,
  ProviderError,
  resolveByokTargetUrl,
  type GenerateResult,
} from "@/lib/providers";
import {
  ATMOSPHERES,
  PROJECT_FORMATS,
  TIME_OF_DAYS,
  WORLD_PACKS,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const generateRequestSchema = z.object({
  mode: z.enum(GENERATION_MODES),
  prompt: z
    .string()
    .trim()
    .min(3, "Prompt must be at least 3 characters.")
    .max(1500, "Prompt must be at most 1500 characters."),
  provider: z
    .enum(["auto", "bedrock", "byok", "lyra_cel"])
    .optional()
    .default("auto"),
  workspaceId: z.string().trim().min(1).max(80).optional(),
  projectId: z.string().trim().min(1).max(80).optional(),
  context: z
    .object({
      projectTitle: z.string().trim().max(120).optional(),
      projectFormat: z.enum(PROJECT_FORMATS).optional(),
      genre: z.string().trim().max(60).optional(),
      sceneTitle: z.string().trim().max(120).optional(),
      worldPack: z.enum(WORLD_PACKS).optional(),
      timeOfDay: z.enum(TIME_OF_DAYS).optional(),
      atmosphere: z.enum(ATMOSPHERES).optional(),
      existingCharacters: z
        .array(
          z.object({
            id: z.string().trim().max(80).optional(),
            name: z.string().trim().min(1).max(80),
            role: z.string().trim().max(60).optional(),
          }),
        )
        .max(30)
        .optional(),
      existingScenes: z
        .array(
          z.object({
            id: z.string().trim().min(1).max(80),
            title: z.string().trim().min(1).max(120),
          }),
        )
        .max(30)
        .optional(),
    })
    .optional(),
  byok: z
    .object({
      endpoint: z.string().trim().min(1).max(2048),
      apiKey: z.string().trim().min(1).max(512),
      model: z.string().trim().min(1).max(120).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const body = await parseJsonBody(req);
    const parsed = generateRequestSchema.parse(body);

    const db = getDb();
    let targetWorkspaceId = parsed.workspaceId ?? session.workspace.id;

    if (parsed.projectId) {
      const project = db
        .select({
          id: projects.id,
          workspaceId: projects.workspaceId,
        })
        .from(projects)
        .where(eq(projects.id, parsed.projectId))
        .get();

      if (!project) {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }

      // Enforce membership on the project's workspace before revealing mismatch
      await requireWorkspaceRole(project.workspaceId, session.user.id, "editor");

      if (parsed.workspaceId && parsed.workspaceId !== project.workspaceId) {
        throw new AuthError(
          "Provided workspaceId does not match the specified project.",
          400,
          "WORKSPACE_MISMATCH",
        );
      }
      targetWorkspaceId = project.workspaceId;
    }

    const { workspace } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "editor",
    );

    // Pre-flight provider configuration & SSRF validation BEFORE reserving credits
    if (parsed.provider === "bedrock" && !isBedrockConfigured()) {
      throw new AuthError(
        "Amazon Bedrock is not configured for this environment.",
        400,
        "PROVIDER_NOT_CONFIGURED",
        { provider: "bedrock" },
      );
    }

    if (parsed.provider === "byok" && !isByokConfigured(parsed.byok)) {
      throw new AuthError(
        "BYOK provider requires both an endpoint URL and API key.",
        400,
        "PROVIDER_NOT_CONFIGURED",
        { provider: "byok" },
      );
    }

    const willAttemptByok =
      parsed.provider === "byok" ||
      (parsed.provider === "auto" &&
        !isBedrockConfigured() &&
        isByokConfigured(parsed.byok));

    if (willAttemptByok) {
      const byokCfg = getByokConfig(parsed.byok);
      if (byokCfg.endpoint) {
        try {
          await assertSafeExternalUrl(byokCfg.endpoint);
          const resolvedTarget = resolveByokTargetUrl(byokCfg.endpoint);
          await assertSafeExternalUrl(resolvedTarget);
        } catch (err) {
          if (err instanceof ProviderError) {
            throw new AuthError(err.message, err.status, err.code, {
              provider: err.provider,
            });
          }
          throw err;
        }
      }
    }

    // Atomic credit reservation in a single conditional SQLite UPDATE ... RETURNING
    const planConfig = getPlanConfig(workspace.plan);
    const nowIso = new Date().toISOString();

    const reserved = db
      .update(workspaces)
      .set({
        aiCreditsUsed: sql`${workspaces.aiCreditsUsed} + 1`,
        updatedAt: nowIso,
      })
      .where(
        and(
          eq(workspaces.id, workspace.id),
          lt(workspaces.aiCreditsUsed, planConfig.maxAiCredits),
        ),
      )
      .returning({ aiCreditsUsed: workspaces.aiCreditsUsed })
      .get();

    if (!reserved) {
      throw new AuthError(
        `AI credit quota (${planConfig.maxAiCredits}) reached on the ${planConfig.name} plan.`,
        402,
        "AI_CREDITS_EXHAUSTED",
        {
          plan: workspace.plan,
          limit: planConfig.maxAiCredits,
          used: workspace.aiCreditsUsed,
          remaining: 0,
        },
      );
    }

    let result: GenerateResult;
    try {
      result = await generateCreativeAssist({
        mode: parsed.mode,
        prompt: parsed.prompt,
        provider: parsed.provider,
        context: parsed.context,
        byok: parsed.byok,
      });
    } catch (err) {
      // Refund the reserved credit when provider execution fails
      db.update(workspaces)
        .set({
          aiCreditsUsed: sql`CASE WHEN ${workspaces.aiCreditsUsed} > 0 THEN ${workspaces.aiCreditsUsed} - 1 ELSE 0 END`,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(workspaces.id, workspace.id))
        .run();

      if (err instanceof ProviderError) {
        throw new AuthError(err.message, err.status, err.code, {
          provider: err.provider,
        });
      }
      throw err;
    }

    const used = reserved.aiCreditsUsed;
    return NextResponse.json({
      ...result,
      credits: {
        plan: workspace.plan,
        used,
        limit: planConfig.maxAiCredits,
        remaining: Math.max(0, planConfig.maxAiCredits - used),
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
