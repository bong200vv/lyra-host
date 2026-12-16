import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { characters, projects, scenes } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import { EMOTIONS, HAIR_STYLES, OUTFIT_STYLES } from "@/lib/types";
import {
  hexColorSchema,
  parseStatsInput,
  requireProjectAccess,
  serializeCharacter,
} from "../../../_helpers";

export const dynamic = "force-dynamic";

const updateCharacterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Character name cannot be empty.")
    .max(80, "Character name must be at most 80 characters.")
    .optional(),
  epithet: z.string().trim().max(80).optional(),
  japaneseName: z.string().trim().max(80).optional(),
  role: z.string().trim().max(60).optional(),
  bio: z.string().trim().max(2000).optional(),
  hairStyle: z.enum(HAIR_STYLES).optional(),
  hairColor: hexColorSchema.optional(),
  eyeColor: hexColorSchema.optional(),
  accentColor: hexColorSchema.optional(),
  outfitStyle: z.enum(OUTFIT_STYLES).optional(),
  defaultEmotion: z.enum(EMOTIONS).optional(),
  stats: z.unknown().optional(),
  statsJson: z.unknown().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ projectId: string; characterId: string }> },
) {
  try {
    const { projectId, characterId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "editor");

    const body = await parseJsonBody(req);
    const parsed = updateCharacterSchema.parse(body);
    const normalizedStats = parseStatsInput(parsed.stats, parsed.statsJson);

    const nowIso = new Date().toISOString();
    const db = getDb();

    const updated = db.transaction(
      (tx) => {
        const current = tx
          .select()
          .from(characters)
          .where(
            and(
              eq(characters.id, characterId),
              eq(characters.projectId, projectId),
            ),
          )
          .get();

        if (!current) {
          throw new AuthError("Character not found", 404, "CHARACTER_NOT_FOUND");
        }

        tx.update(characters)
          .set({
            name: parsed.name ?? current.name,
            epithet: parsed.epithet ?? current.epithet,
            japaneseName: parsed.japaneseName ?? current.japaneseName,
            role: parsed.role ?? current.role,
            bio: parsed.bio ?? current.bio,
            hairStyle: parsed.hairStyle ?? current.hairStyle,
            hairColor: parsed.hairColor ?? current.hairColor,
            eyeColor: parsed.eyeColor ?? current.eyeColor,
            accentColor: parsed.accentColor ?? current.accentColor,
            outfitStyle: parsed.outfitStyle ?? current.outfitStyle,
            defaultEmotion: parsed.defaultEmotion ?? current.defaultEmotion,
            statsJson:
              normalizedStats !== undefined
                ? JSON.stringify(normalizedStats)
                : current.statsJson,
            updatedAt: nowIso,
          })
          .where(
            and(
              eq(characters.id, characterId),
              eq(characters.projectId, projectId),
            ),
          )
          .run();

        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        const refreshed = tx
          .select()
          .from(characters)
          .where(
            and(
              eq(characters.id, characterId),
              eq(characters.projectId, projectId),
            ),
          )
          .get();

        if (!refreshed) {
          throw new AuthError("Character not found", 404, "CHARACTER_NOT_FOUND");
        }
        return refreshed;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json({
      character: serializeCharacter(updated),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ projectId: string; characterId: string }> },
) {
  try {
    const { projectId, characterId } = await context.params;
    const session = await requireAuth(req);
    await requireProjectAccess(projectId, session.user.id, "editor");

    const nowIso = new Date().toISOString();
    const db = getDb();

    const clearedSceneCount = db.transaction(
      (tx) => {
        const existing = tx
          .select()
          .from(characters)
          .where(
            and(
              eq(characters.id, characterId),
              eq(characters.projectId, projectId),
            ),
          )
          .get();

        if (!existing) {
          throw new AuthError("Character not found", 404, "CHARACTER_NOT_FOUND");
        }

        const cleared = tx
          .update(scenes)
          .set({
            speakerCharacterId: null,
            updatedAt: nowIso,
          })
          .where(
            and(
              eq(scenes.projectId, projectId),
              eq(scenes.speakerCharacterId, characterId),
            ),
          )
          .run();

        tx.delete(characters)
          .where(
            and(
              eq(characters.id, characterId),
              eq(characters.projectId, projectId),
            ),
          )
          .run();

        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        return cleared.changes;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json({
      ok: true,
      deletedCharacterId: characterId,
      clearedSceneCount,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
