import { asc, count, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, scenes, type SceneRow } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import {
  ATMOSPHERES,
  EMOTIONS,
  SPEAKER_POSITIONS,
  TIME_OF_DAYS,
  WORLD_PACKS,
} from "@/lib/types";
import {
  assertChoicesTargetsBelongToProject,
  assertSpeakerCharacterBelongsToProject,
  generateSceneId,
  MAX_SCENES_PER_PROJECT,
  parseChoicesInput,
  requireProjectAccess,
  serializeScene,
} from "../../_helpers";

export const dynamic = "force-dynamic";

const createSceneSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Scene title is required.")
    .max(120, "Scene title must be at most 120 characters."),
  orderIndex: z.number().int().min(0).max(MAX_SCENES_PER_PROJECT).optional(),
  worldPack: z.enum(WORLD_PACKS).optional(),
  timeOfDay: z.enum(TIME_OF_DAYS).optional().default("dusk"),
  atmosphere: z.enum(ATMOSPHERES).optional().default("none"),
  speakerName: z.string().trim().max(80).optional(),
  speakerCharacterId: z
    .union([z.string().trim().max(80), z.null()])
    .optional()
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null)),
  speakerEmotion: z.enum(EMOTIONS).optional().default("calm"),
  speakerPosition: z.enum(SPEAKER_POSITIONS).optional().default("center"),
  narration: z.string().trim().max(4000).optional().default(""),
  dialogue: z.string().trim().max(4000).optional().default(""),
  choices: z.unknown().optional(),
  choicesJson: z.unknown().optional(),
  cameraNote: z.string().trim().max(500).optional().default(""),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "viewer");

    const db = getDb();
    const rows = db
      .select()
      .from(scenes)
      .where(eq(scenes.projectId, projectId))
      .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
      .all();

    return NextResponse.json({
      scenes: rows.map(serializeScene),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    const { project } = await requireProjectAccess(
      projectId,
      session.user.id,
      "editor",
    );

    const body = await parseJsonBody(req);
    const parsed = createSceneSchema.parse(body);
    const normalizedChoices =
      parseChoicesInput(parsed.choices, parsed.choicesJson) ?? [];

    const nowIso = new Date().toISOString();
    const db = getDb();

    const created = db.transaction(
      (tx) => {
        const countRow = tx
          .select({ value: count() })
          .from(scenes)
          .where(eq(scenes.projectId, projectId))
          .get();

        const currentCount = countRow?.value ?? 0;
        if (currentCount >= MAX_SCENES_PER_PROJECT) {
          throw new AuthError(
            `Projects can contain at most ${MAX_SCENES_PER_PROJECT} scenes.`,
            400,
            "SCENE_LIMIT_EXCEEDED",
            { limit: MAX_SCENES_PER_PROJECT },
          );
        }

        const speakerCharacter = assertSpeakerCharacterBelongsToProject(
          tx,
          projectId,
          parsed.speakerCharacterId ?? null,
        );
        assertChoicesTargetsBelongToProject(tx, projectId, normalizedChoices);

        let nextOrderIndex: number;
        if (parsed.orderIndex !== undefined) {
          const existingScenes = tx
            .select({ id: scenes.id, orderIndex: scenes.orderIndex })
            .from(scenes)
            .where(eq(scenes.projectId, projectId))
            .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
            .all();

          const insertAt = Math.max(
            0,
            Math.min(parsed.orderIndex, existingScenes.length),
          );
          nextOrderIndex = insertAt;

          // Update shifted trailing scenes in reverse order, then normalize leading indices
          for (let i = existingScenes.length - 1; i >= insertAt; i -= 1) {
            const item = existingScenes[i];
            const targetIdx = i + 1;
            if (item && item.orderIndex !== targetIdx) {
              tx.update(scenes)
                .set({ orderIndex: targetIdx, updatedAt: nowIso })
                .where(eq(scenes.id, item.id))
                .run();
            }
          }
          for (let i = 0; i < insertAt; i += 1) {
            const item = existingScenes[i];
            if (item && item.orderIndex !== i) {
              tx.update(scenes)
                .set({ orderIndex: i, updatedAt: nowIso })
                .where(eq(scenes.id, item.id))
                .run();
            }
          }
        } else {
          const maxOrderRow = tx
            .select({
              maxOrder: sql<number | null>`max(${scenes.orderIndex})`,
            })
            .from(scenes)
            .where(eq(scenes.projectId, projectId))
            .get();

          nextOrderIndex =
            maxOrderRow && typeof maxOrderRow.maxOrder === "number"
              ? maxOrderRow.maxOrder + 1
              : 0;
        }

        const speakerName =
          parsed.speakerName !== undefined
            ? parsed.speakerName
            : (speakerCharacter?.name ?? "");

        const row: SceneRow = {
          id: generateSceneId(),
          projectId,
          orderIndex: nextOrderIndex,
          title: parsed.title,
          worldPack: parsed.worldPack ?? project.coverWorldPack,
          timeOfDay: parsed.timeOfDay,
          atmosphere: parsed.atmosphere,
          speakerName,
          speakerCharacterId: speakerCharacter?.id ?? null,
          speakerEmotion: parsed.speakerEmotion,
          speakerPosition: parsed.speakerPosition,
          narration: parsed.narration,
          dialogue: parsed.dialogue,
          choicesJson: JSON.stringify(normalizedChoices),
          cameraNote: parsed.cameraNote,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        tx.insert(scenes).values(row).run();
        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        return row;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json(
      { scene: serializeScene(created) },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
