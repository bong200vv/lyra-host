import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, scenes } from "@/db/schema";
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
  parseChoicesInput,
  requireProjectAccess,
  safeParseChoices,
  serializeScene,
} from "../../../_helpers";

export const dynamic = "force-dynamic";

const updateSceneSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Scene title cannot be empty.")
    .max(120, "Scene title must be at most 120 characters.")
    .optional(),
  worldPack: z.enum(WORLD_PACKS).optional(),
  timeOfDay: z.enum(TIME_OF_DAYS).optional(),
  atmosphere: z.enum(ATMOSPHERES).optional(),
  speakerName: z.string().trim().max(80).optional(),
  speakerCharacterId: z
    .union([z.string().trim().max(80), z.null()])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      return typeof v === "string" && v.length > 0 ? v : null;
    }),
  speakerEmotion: z.enum(EMOTIONS).optional(),
  speakerPosition: z.enum(SPEAKER_POSITIONS).optional(),
  narration: z.string().trim().max(4000).optional(),
  dialogue: z.string().trim().max(4000).optional(),
  choices: z.unknown().optional(),
  choicesJson: z.unknown().optional(),
  cameraNote: z.string().trim().max(500).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ projectId: string; sceneId: string }> },
) {
  try {
    const { projectId, sceneId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "editor");

    const body = await parseJsonBody(req);
    const parsed = updateSceneSchema.parse(body);
    const normalizedChoices = parseChoicesInput(
      parsed.choices,
      parsed.choicesJson,
    );

    const nowIso = new Date().toISOString();
    const db = getDb();

    const updated = db.transaction(
      (tx) => {
        const current = tx
          .select()
          .from(scenes)
          .where(and(eq(scenes.id, sceneId), eq(scenes.projectId, projectId)))
          .get();

        if (!current) {
          throw new AuthError("Scene not found", 404, "SCENE_NOT_FOUND");
        }

        if (
          parsed.speakerCharacterId !== undefined &&
          parsed.speakerCharacterId !== null
        ) {
          assertSpeakerCharacterBelongsToProject(
            tx,
            projectId,
            parsed.speakerCharacterId,
          );
        }

        if (normalizedChoices !== undefined) {
          assertChoicesTargetsBelongToProject(tx, projectId, normalizedChoices);
        }

        tx.update(scenes)
          .set({
            title: parsed.title ?? current.title,
            worldPack: parsed.worldPack ?? current.worldPack,
            timeOfDay: parsed.timeOfDay ?? current.timeOfDay,
            atmosphere: parsed.atmosphere ?? current.atmosphere,
            speakerName: parsed.speakerName ?? current.speakerName,
            speakerCharacterId:
              parsed.speakerCharacterId !== undefined
                ? parsed.speakerCharacterId
                : current.speakerCharacterId,
            speakerEmotion: parsed.speakerEmotion ?? current.speakerEmotion,
            speakerPosition: parsed.speakerPosition ?? current.speakerPosition,
            narration: parsed.narration ?? current.narration,
            dialogue: parsed.dialogue ?? current.dialogue,
            choicesJson:
              normalizedChoices !== undefined
                ? JSON.stringify(normalizedChoices)
                : current.choicesJson,
            cameraNote: parsed.cameraNote ?? current.cameraNote,
            updatedAt: nowIso,
          })
          .where(and(eq(scenes.id, sceneId), eq(scenes.projectId, projectId)))
          .run();

        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        const refreshed = tx
          .select()
          .from(scenes)
          .where(and(eq(scenes.id, sceneId), eq(scenes.projectId, projectId)))
          .get();

        if (!refreshed) {
          throw new AuthError("Scene not found", 404, "SCENE_NOT_FOUND");
        }
        return refreshed;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json({
      scene: serializeScene(updated),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ projectId: string; sceneId: string }> },
) {
  try {
    const { projectId, sceneId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "editor");

    const nowIso = new Date().toISOString();
    const db = getDb();

    const remaining = db.transaction(
      (tx) => {
        const existing = tx
          .select()
          .from(scenes)
          .where(and(eq(scenes.id, sceneId), eq(scenes.projectId, projectId)))
          .get();

        if (!existing) {
          throw new AuthError("Scene not found", 404, "SCENE_NOT_FOUND");
        }

        tx.delete(scenes)
          .where(and(eq(scenes.id, sceneId), eq(scenes.projectId, projectId)))
          .run();

        const rest = tx
          .select()
          .from(scenes)
          .where(eq(scenes.projectId, projectId))
          .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
          .all();

        const updatedRest = rest.map((sc, idx) => {
          const parsedChoices = safeParseChoices(sc.choicesJson);
          let choicesChanged = false;
          const cleanedChoices = parsedChoices.map((choice) => {
            if (choice.targetSceneId === sceneId) {
              choicesChanged = true;
              return { ...choice, targetSceneId: null };
            }
            return choice;
          });

          const nextChoicesJson = choicesChanged
            ? JSON.stringify(cleanedChoices)
            : sc.choicesJson;

          if (sc.orderIndex !== idx || choicesChanged) {
            tx.update(scenes)
              .set({
                orderIndex: idx,
                choicesJson: nextChoicesJson,
                updatedAt: nowIso,
              })
              .where(eq(scenes.id, sc.id))
              .run();

            return {
              ...sc,
              orderIndex: idx,
              choicesJson: nextChoicesJson,
              updatedAt: nowIso,
            };
          }
          return sc;
        });

        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        return updatedRest;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json({
      ok: true,
      deletedSceneId: sceneId,
      scenes: remaining.map(serializeScene),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
