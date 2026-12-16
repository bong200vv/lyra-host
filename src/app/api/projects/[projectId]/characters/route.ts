import { asc, count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { characters, projects, type CharacterRow } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import { EMOTIONS, HAIR_STYLES, OUTFIT_STYLES } from "@/lib/types";
import {
  generateCharacterId,
  hexColorSchema,
  MAX_CHARACTERS_PER_PROJECT,
  parseStatsInput,
  requireProjectAccess,
  serializeCharacter,
} from "../../_helpers";

export const dynamic = "force-dynamic";

const createCharacterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Character name is required.")
    .max(80, "Character name must be at most 80 characters."),
  epithet: z.string().trim().max(80).optional().default(""),
  japaneseName: z.string().trim().max(80).optional().default(""),
  role: z.string().trim().max(60).optional().default("Protagonist"),
  bio: z.string().trim().max(2000).optional().default(""),
  hairStyle: z.enum(HAIR_STYLES).optional().default("short_spiky"),
  hairColor: hexColorSchema.optional().default("#1f2430"),
  eyeColor: hexColorSchema.optional().default("#c50516"),
  accentColor: hexColorSchema.optional().default("#c50516"),
  outfitStyle: z.enum(OUTFIT_STYLES).optional().default("academy"),
  defaultEmotion: z.enum(EMOTIONS).optional().default("calm"),
  stats: z.unknown().optional(),
  statsJson: z.unknown().optional(),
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
      .from(characters)
      .where(eq(characters.projectId, projectId))
      .orderBy(asc(characters.createdAt), asc(characters.id))
      .all();

    return NextResponse.json({
      characters: rows.map(serializeCharacter),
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
    await requireProjectAccess(projectId, session.user.id, "editor");

    const body = await parseJsonBody(req);
    const parsed = createCharacterSchema.parse(body);
    const normalizedStats =
      parseStatsInput(parsed.stats, parsed.statsJson) ?? [];

    const nowIso = new Date().toISOString();
    const db = getDb();

    const created = db.transaction(
      (tx) => {
        const countRow = tx
          .select({ value: count() })
          .from(characters)
          .where(eq(characters.projectId, projectId))
          .get();

        const currentCount = countRow?.value ?? 0;
        if (currentCount >= MAX_CHARACTERS_PER_PROJECT) {
          throw new AuthError(
            `Projects can contain at most ${MAX_CHARACTERS_PER_PROJECT} characters.`,
            400,
            "CHARACTER_LIMIT_EXCEEDED",
            { limit: MAX_CHARACTERS_PER_PROJECT },
          );
        }

        const row: CharacterRow = {
          id: generateCharacterId(),
          projectId,
          name: parsed.name,
          epithet: parsed.epithet,
          japaneseName: parsed.japaneseName,
          role: parsed.role || "Protagonist",
          bio: parsed.bio,
          hairStyle: parsed.hairStyle,
          hairColor: parsed.hairColor,
          eyeColor: parsed.eyeColor,
          accentColor: parsed.accentColor,
          outfitStyle: parsed.outfitStyle,
          defaultEmotion: parsed.defaultEmotion,
          statsJson: JSON.stringify(normalizedStats),
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        tx.insert(characters).values(row).run();
        tx.update(projects)
          .set({ updatedAt: nowIso })
          .where(eq(projects.id, projectId))
          .run();

        return row;
      },
      { behavior: "immediate" },
    );

    return NextResponse.json(
      { character: serializeCharacter(created) },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
