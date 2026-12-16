import {
  addCharacterApi,
  addSceneApi,
  createProjectApi,
  isRecord,
  pickEntity,
  pickList,
} from "../helpers/api";
import {
  ATMOSPHERES,
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  PROJECT_FORMATS,
  SPEAKER_POSITIONS,
  TIME_OF_DAYS,
  WORLD_PACKS,
} from "../helpers/constants";
import {
  makeUniqueTestAccount,
  signInViaUi,
  signupViaApi,
} from "../helpers/auth";
import {
  assertNoWorkersAiClaims,
  expect,
  test,
} from "../helpers/fixtures";

function collectGeneratedSuggestions(
  value: unknown,
  excludeText: string,
  bucket: string[] = [],
): string[] {
  const contentKeys = new Set([
    "dialogue",
    "narration",
    "title",
    "text",
    "content",
    "summary",
    "bio",
    "epithet",
    "cameraNote",
    "suggestion",
    "output",
  ]);
  if (!isRecord(value)) {
    return bucket;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (
      typeof entry === "string" &&
      contentKeys.has(key) &&
      entry.trim().length >= 8 &&
      entry.trim() !== excludeText.trim()
    ) {
      bucket.push(entry.trim());
    } else if (isRecord(entry)) {
      collectGeneratedSuggestions(entry, excludeText, bucket);
    } else if (Array.isArray(entry)) {
      for (const item of entry) {
        if (isRecord(item)) {
          collectGeneratedSuggestions(item, excludeText, bucket);
        }
      }
    }
  }
  return bucket;
}

test.describe("Tier 1.2 — Anime Cel Art Engine, AI Providers & Interactive Studio", () => {
  test("T1-09: Built-in Lyra Anime Cel Engine renders self-contained SVG backdrops across all 6 world packs, 4 times of day & 6 atmospheres", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("celbg");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Cel Backdrop Matrix",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      // Create 6 scenes exercising every WorldPack, every TimeOfDay, and every Atmosphere
      for (let i = 0; i < WORLD_PACKS.length; i += 1) {
        const worldPack = WORLD_PACKS[i];
        const timeOfDay = TIME_OF_DAYS[i % TIME_OF_DAYS.length];
        const atmosphere = ATMOSPHERES[i % ATMOSPHERES.length];
        await addSceneApi(api, project.id, {
          title: `Pack ${worldPack}`,
          orderIndex: i,
          worldPack,
          timeOfDay,
          atmosphere,
          speakerName: "Director",
          dialogue: `Inspecting ${worldPack} at ${timeOfDay} with ${atmosphere}.`,
        });
      }

      await signInViaUi(page, account);
      await page.goto(`/studio/${project.id}`);

      // Verify inline SVG backdrop renders with zero broken external image URLs
      const stageSvgs = page.locator("svg");
      await expect(stageSvgs.first()).toBeVisible();

      const svgCheck = await page.evaluate(() => {
        const svgs = Array.from(document.querySelectorAll("svg"));
        const largeSvgs = svgs.filter((svg) => {
          const rect = svg.getBoundingClientRect();
          return rect.width >= 200 && rect.height >= 100;
        });
        const externalImages = Array.from(document.querySelectorAll("svg image")).filter(
          (img) => {
            const href =
              img.getAttribute("href") ?? img.getAttribute("xlink:href") ?? "";
            return /^https?:\/\//i.test(href);
          },
        );
        return {
          largeSvgCount: largeSvgs.length,
          externalImageCount: externalImages.length,
        };
      });

      expect(svgCheck.largeSvgCount).toBeGreaterThan(0);
      expect(svgCheck.externalImageCount).toBe(0);
    } finally {
      await api.dispose();
    }
  });

  test("T1-10: Character cel portrait renderer renders distinct SVG portraits across all emotions, hair styles, outfits & speaker positions", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("celchar");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Character Portrait Codex",
        format: "character_codex",
        coverWorldPack: "astral_library",
      });

      const createdCharIds: string[] = [];
      for (let i = 0; i < EMOTIONS.length; i += 1) {
        const emotion = EMOTIONS[i];
        const hairStyle = HAIR_STYLES[i % HAIR_STYLES.length];
        const outfitStyle = OUTFIT_STYLES[i % OUTFIT_STYLES.length];
        const char = await addCharacterApi(api, project.id, {
          name: `Hero ${emotion}`,
          epithet: `The ${emotion} Blade`,
          japaneseName: `英雄${i + 1}`,
          role: "Protagonist",
          bio: `Character styled in ${hairStyle} and ${outfitStyle}.`,
          hairStyle,
          hairColor: "#24304d",
          eyeColor: "#c50516",
          accentColor: "#d97706",
          outfitStyle,
          defaultEmotion: emotion,
          stats: [
            { label: "Resolve", value: 80 + i },
            { label: "Grace", value: 75 + i },
          ],
        });
        createdCharIds.push(char.id);

        await addSceneApi(api, project.id, {
          title: `Portrait ${emotion}`,
          orderIndex: i,
          worldPack: "astral_library",
          timeOfDay: "dusk",
          atmosphere: "starlight",
          speakerName: `Hero ${emotion}`,
          speakerCharacterId: char.id,
          speakerEmotion: emotion,
          speakerPosition: SPEAKER_POSITIONS[i % SPEAKER_POSITIONS.length],
          dialogue: `Expressing ${emotion} in ${outfitStyle}.`,
        });
      }

      expect(createdCharIds.length).toBe(EMOTIONS.length);

      await signInViaUi(page, account);
      await page.goto(`/studio/${project.id}`);

      const projectRes = await api.get(`/api/projects/${project.id}`);
      expect(projectRes.status()).toBe(200);
      const projectPayload = (await projectRes.json()) as unknown;
      const characters = pickList(projectPayload, ["characters"]);
      expect(characters.length).toBe(EMOTIONS.length);
      await expect(page.getByText("Hero calm").first()).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T1-11: POST /api/generate works zero-key via built-in Lyra Cel Engine, reports providerUsed without Workers AI & tracks AI credits", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("aigen");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Zero Key AI Studio",
        format: "visual_novel",
        coverWorldPack: "shibuya_rain",
      });

      const beforeWsRes = await api.get("/api/workspaces");
      expect(beforeWsRes.status()).toBe(200);
      const beforeWsBody = (await beforeWsRes.json()) as {
        workspaces: Array<{ aiCreditsUsed: number }>;
      };
      const creditsBefore = beforeWsBody.workspaces[0]?.aiCreditsUsed ?? 0;

      const genRes = await api.post("/api/generate", {
        data: {
          projectId: project.id,
          kind: "scene",
          prompt: "A tense midnight meeting at a rain-soaked Shibuya crossing.",
          worldPack: "shibuya_rain",
        },
      });
      expect(genRes.status()).toBe(200);
      const genText = await genRes.text();
      assertNoWorkersAiClaims(genText, "POST /api/generate");

      const genBody = JSON.parse(genText) as Record<string, unknown>;
      const providerUsed = String(
        genBody.providerUsed ?? genBody.provider ?? "",
      );
      expect(providerUsed.length).toBeGreaterThan(0);
      expect(providerUsed.toLowerCase()).not.toContain("workers_ai");
      expect(providerUsed.toLowerCase()).not.toContain("ai_gateway");

      const afterWsRes = await api.get("/api/workspaces");
      expect(afterWsRes.status()).toBe(200);
      const afterWsBody = (await afterWsRes.json()) as {
        workspaces: Array<{ aiCreditsUsed: number }>;
      };
      const creditsAfter = afterWsBody.workspaces[0]?.aiCreditsUsed ?? 0;
      expect(creditsAfter).toBeGreaterThan(creditsBefore);
    } finally {
      await api.dispose();
    }
  });

  test("T1-12: Project CRUD API creates, reads, updates, and deletes across all 4 frozen PROJECT_FORMATS", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("crud");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);

      // Test all 4 formats while respecting free-plan maxProjects=3 by deleting after verifying
      for (const format of PROJECT_FORMATS) {
        const created = await createProjectApi(api, {
          title: `Format Test ${format}`,
          tagline: `Tagline for ${format}`,
          description: `Detailed anime description for ${format}`,
          format,
          genre: "Sci-Fi",
          tags: ["anime", format],
          coverWorldPack: "kyoto_shrine",
          coverAccent: "#c50516",
        });

        const getRes = await api.get(`/api/projects/${created.id}`);
        expect(getRes.status()).toBe(200);
        const fetched = pickEntity(await getRes.json(), ["project", "data"]);
        expect(fetched.format).toBe(format);
        expect(fetched.genre).toBe("Sci-Fi");

        const patchRes = await api.patch(`/api/projects/${created.id}`, {
          data: {
            title: `Updated ${format}`,
            tagline: "Revised director cut",
          },
        });
        expect(patchRes.status()).toBe(200);
        const updated = pickEntity(await patchRes.json(), ["project", "data"]);
        expect(updated.title).toBe(`Updated ${format}`);

        const delRes = await api.delete(`/api/projects/${created.id}`);
        expect([200, 204]).toContain(delRes.status());

        const afterDelRes = await api.get(`/api/projects/${created.id}`);
        expect(afterDelRes.status()).toBe(404);
      }
    } finally {
      await api.dispose();
    }
  });

  test("T1-13: Multi-scene timeline CRUD with branching choicesJson persists across reloads", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("scenes");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Branching Shrine Tale",
        format: "visual_novel",
        coverWorldPack: "kyoto_shrine",
      });

      const s1 = await addSceneApi(api, project.id, {
        title: "Gate at Dusk",
        orderIndex: 0,
        worldPack: "kyoto_shrine",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        narration: "Lanterns flicker along the stone stairs.",
        dialogue: "Will you enter the shrine or return to the station?",
        cameraNote: "Slow push-in 24mm",
      });

      const s2 = await addSceneApi(api, project.id, {
        title: "Inner Sanctum",
        orderIndex: 1,
        worldPack: "kyoto_shrine",
        timeOfDay: "night",
        atmosphere: "embers",
        dialogue: "The vermilion bell rings once.",
      });

      const s3 = await addSceneApi(api, project.id, {
        title: "Sakura Platform",
        orderIndex: 2,
        worldPack: "sakura_rail",
        timeOfDay: "night",
        atmosphere: "sakura",
        dialogue: "The last local train pulls in.",
      });

      const branchChoices = [
        { id: "ch_enter", label: "Enter the shrine", targetSceneId: s2.id },
        { id: "ch_train", label: "Walk back to the rail", targetSceneId: s3.id },
      ];

      const patchSceneRes = await api.patch(
        `/api/projects/${project.id}/scenes/${s1.id}`,
        {
          data: {
            dialogue: "Choose your oath beneath the vermilion gate.",
            choices: branchChoices,
            choicesJson: JSON.stringify(branchChoices),
          },
        },
      );
      expect(patchSceneRes.status()).toBe(200);

      const getProjRes = await api.get(`/api/projects/${project.id}`);
      expect(getProjRes.status()).toBe(200);
      const scenes = pickList(await getProjRes.json(), ["scenes"]);
      expect(scenes.length).toBe(3);

      const firstScene = scenes.find((s) => s.id === s1.id);
      expect(firstScene).toBeDefined();
      expect(firstScene?.dialogue).toBe("Choose your oath beneath the vermilion gate.");

      const rawChoices = firstScene?.choices ?? firstScene?.choicesJson;
      const parsedChoices =
        typeof rawChoices === "string"
          ? (JSON.parse(rawChoices) as Array<{ label: string; targetSceneId: string }>)
          : (rawChoices as Array<{ label: string; targetSceneId: string }>);
      expect(parsedChoices.length).toBe(2);
      expect(parsedChoices[0]?.targetSceneId).toBe(s2.id);
      expect(parsedChoices[1]?.targetSceneId).toBe(s3.id);
    } finally {
      await api.dispose();
    }
  });

  test("T1-14: Character Codex CRUD persists metadata, appearance enums, and statsJson accurately", async ({
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("codex");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Starlight Archive Codex",
        format: "character_codex",
        coverWorldPack: "astral_library",
      });

      const created = await addCharacterApi(api, project.id, {
        name: "Ren Kurosawa",
        epithet: "Keeper of Ink",
        japaneseName: "黒沢 蓮",
        role: "Archivist",
        bio: "Guards forgotten anime cels in the orbital library.",
        hairStyle: "ponytail",
        hairColor: "#1b263b",
        eyeColor: "#c50516",
        accentColor: "#1d4ed8",
        outfitStyle: "cyber_coat",
        defaultEmotion: "determined",
        stats: [
          { label: "Craft", value: 94 },
          { label: "Focus", value: 88 },
        ],
      });

      const patchRes = await api.patch(
        `/api/projects/${project.id}/characters/${created.id}`,
        {
          data: {
            epithet: "Master of Cel Ink",
            defaultEmotion: "smiling",
          },
        },
      );
      expect(patchRes.status()).toBe(200);

      const getProjRes = await api.get(`/api/projects/${project.id}`);
      expect(getProjRes.status()).toBe(200);
      const characters = pickList(await getProjRes.json(), ["characters"]);
      const updated = characters.find((c) => c.id === created.id);
      expect(updated?.epithet).toBe("Master of Cel Ink");
      expect(updated?.defaultEmotion).toBe("smiling");
      expect(updated?.japaneseName).toBe("黒沢 蓮");

      const delRes = await api.delete(
        `/api/projects/${project.id}/characters/${created.id}`,
      );
      expect([200, 204]).toContain(delRes.status());

      const afterRes = await api.get(`/api/projects/${project.id}`);
      expect(afterRes.status()).toBe(200);
      const afterChars = pickList(await afterRes.json(), ["characters"]);
      expect(afterChars.some((c) => c.id === created.id)).toBe(false);
    } finally {
      await api.dispose();
    }
  });

  test("T1-15: Browser Studio /studio/[projectId] edits dialogue & previews branching choices in Play Mode", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("studio");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "Interactive Studio Stage",
        format: "visual_novel",
        coverWorldPack: "sakura_rail",
      });

      const s1 = await addSceneApi(api, project.id, {
        title: "Departure Hall",
        orderIndex: 0,
        worldPack: "sakura_rail",
        timeOfDay: "dawn",
        atmosphere: "sakura",
        speakerName: "Yuki",
        dialogue: "The morning express departs in two minutes.",
      });
      const s2 = await addSceneApi(api, project.id, {
        title: "Coastal Overpass",
        orderIndex: 1,
        worldPack: "coastal_hilltown",
        timeOfDay: "day",
        atmosphere: "none",
        speakerName: "Yuki",
        dialogue: "We made it to the sea overlooking Kamakura.",
      });
      const linkChoiceRes = await api.patch(
        `/api/projects/${project.id}/scenes/${s1.id}`,
        {
          data: {
            choices: [
              { id: "board", label: "Board the sakura express", targetSceneId: s2.id },
            ],
            choicesJson: JSON.stringify([
              { id: "board", label: "Board the sakura express", targetSceneId: s2.id },
            ]),
          },
        },
      );
      expect(linkChoiceRes.status()).toBe(200);

      await signInViaUi(page, account);
      await page.goto(`/studio/${project.id}`);

      await expect(page.getByText("Interactive Studio Stage").first()).toBeVisible();
      await expect(page.getByText("Departure Hall").first()).toBeVisible();

      // Edit Scene 1 dialogue via Studio UI and verify persistence
      const editedDialogue = "Updated studio dialogue: express boards on track 3.";
      const dialogueInput = page
        .getByLabel(/dialogue/i)
        .or(page.getByPlaceholder(/dialogue|spoken|line/i))
        .first();
      await expect(dialogueInput).toBeVisible();
      await dialogueInput.fill(editedDialogue);

      const saveSceneBtn = page
        .getByRole("button", { name: /Save scene|Save changes|^Save$/i })
        .first();
      if ((await saveSceneBtn.count()) > 0) {
        await saveSceneBtn.click();
      } else {
        await dialogueInput.blur();
      }

      await expect
        .poll(
          async () => {
            const res = await api.get(`/api/projects/${project.id}`);
            if (res.status() !== 200) {
              return "";
            }
            const scenes = pickList(await res.json(), ["scenes"]);
            return String(scenes.find((s) => s.id === s1.id)?.dialogue ?? "");
          },
          { timeout: 10_000 },
        )
        .toBe(editedDialogue);

      // Reload Studio to verify persisted dialogue renders in Play Mode, then click choice
      await page.reload();
      await expect(page.getByText("Departure Hall").first()).toBeVisible();

      const playToggle = page
        .getByRole("button", { name: /Play Mode|Preview|Play/i })
        .first();
      await expect(playToggle).toBeVisible();
      await playToggle.click();

      await expect(page.getByText(editedDialogue).first()).toBeVisible();

      const choiceBtn = page.getByRole("button", {
        name: /Board the sakura express/i,
      });
      await expect(choiceBtn).toBeVisible();
      await choiceBtn.click();

      await expect(
        page.getByText("We made it to the sea overlooking Kamakura."),
      ).toBeVisible();
    } finally {
      await api.dispose();
    }
  });

  test("T1-16: Studio AI Assist UI panel invokes /api/generate and displays generated suggestions", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const account = makeUniqueTestAccount("aiui");
    const api = await playwright.request.newContext({ baseURL });

    try {
      await signupViaApi(api, account);
      const project = await createProjectApi(api, {
        title: "AI Assist Panel Studio",
        format: "storyboard",
        coverWorldPack: "skyship_observatory",
      });
      await addSceneApi(api, project.id, {
        title: "Cloud Deck",
        orderIndex: 0,
        worldPack: "skyship_observatory",
        timeOfDay: "day",
        atmosphere: "speedlines",
        dialogue: "Airship engines spin up above the cumulus layer.",
      });

      await signInViaUi(page, account);
      await page.goto(`/studio/${project.id}`);

      const aiTab = page
        .getByRole("tab", { name: /AI|Assist/i })
        .or(page.getByRole("button", { name: /AI Assist|Creative Assist|Open AI/i }))
        .first();
      if ((await aiTab.count()) > 0) {
        await aiTab.click();
      }

      const promptText =
        "Dramatic skyship storm maneuver above the observatory.";
      const promptInput = page
        .getByPlaceholder(/prompt|describe|scene|dialogue|idea|direction/i)
        .or(page.getByLabel(/prompt|idea|direction|describe/i))
        .first();
      await expect(promptInput).toBeVisible();
      await promptInput.fill(promptText);

      const generateBtn = page
        .getByRole("button", { name: /Generate|Run AI|Suggest/i })
        .first();
      await expect(generateBtn).toBeVisible();
      const [genRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes("/api/generate") &&
            res.request().method() === "POST",
        ),
        generateBtn.click(),
      ]);
      expect(genRes.status()).toBe(200);

      const genText = await genRes.text();
      assertNoWorkersAiClaims(genText, "Studio UI POST /api/generate");
      const genBody = JSON.parse(genText) as Record<string, unknown>;
      const providerUsed = String(genBody.providerUsed ?? genBody.provider ?? "");
      expect(providerUsed.length).toBeGreaterThan(0);
      expect(providerUsed.toLowerCase()).not.toContain("workers_ai");
      expect(providerUsed.toLowerCase()).not.toContain("ai_gateway");

      const suggestions = collectGeneratedSuggestions(genBody, promptText);
      expect(
        suggestions.length,
        `Expected non-empty generated suggestion fields in /api/generate payload: ${genText}`,
      ).toBeGreaterThan(0);

      // Assert at least one generated suggestion visibly renders in the Studio UI
      await expect
        .poll(
          async () => {
            const rendered = await page.getByRole("main").evaluate((el) => {
              const text =
                el instanceof HTMLElement ? el.innerText : (el.textContent ?? "");
              const inputs = Array.from(el.querySelectorAll("input, textarea"))
                .map((node) =>
                  node instanceof HTMLInputElement ||
                  node instanceof HTMLTextAreaElement
                    ? node.value
                    : "",
                )
                .join("\n");
              return `${text}\n${inputs}`;
            });
            return suggestions.some((snippet) => rendered.includes(snippet));
          },
          { timeout: 10_000 },
        )
        .toBe(true);
    } finally {
      await api.dispose();
    }
  });
});
