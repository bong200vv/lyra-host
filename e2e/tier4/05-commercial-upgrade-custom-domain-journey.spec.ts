import {
  addSceneApi,
  createProjectApi,
  pickEntity,
  publishProjectApi,
  switchPlanApi,
} from "../helpers/api";
import { PLANS } from "../helpers/constants";
import { makeUniqueTestAccount, signUpViaUi } from "../helpers/auth";
import {
  assertSemanticLandmarks,
  expect,
  test,
} from "../helpers/fixtures";

test.describe("Tier 4 — Scenario 5: Commercial Upgrade & Custom Domain Launch Journey", () => {
  test("T4-05: Free quota cap -> viewer badge -> Creator upgrade removes badge & unlocks custom domain + 4th project + private visibility -> downgrade re-applies badge & domain gate", async ({
    page,
  }) => {
    // 1. Inspect commercial /pricing tiers
    await page.goto("/pricing");
    await assertSemanticLandmarks(page);
    const pricingText = await page.getByRole("main").innerText();
    for (const plan of Object.values(PLANS)) {
      expect(pricingText).toContain(plan.name);
      expect(pricingText).toContain(`$${plan.priceMonthly}`);
    }

    // 2. Sign up on Free plan and hit maxProjects=3 quota
    const creator = makeUniqueTestAccount("comm");
    await signUpViaUi(page, creator);
    const api = page.context().request;

    const p1 = await createProjectApi(api, {
      title: "Commercial Launch Hero",
      format: "visual_novel",
      coverWorldPack: "kyoto_shrine",
    });
    await addSceneApi(api, p1.id, {
      title: "Act 1",
      orderIndex: 0,
      worldPack: "kyoto_shrine",
      dialogue: "Testing badge and domain entitlements.",
    });
    await publishProjectApi(api, p1.id, "Free tier launch");

    await createProjectApi(api, {
      title: "Free Slot Two",
      format: "storyboard",
      coverWorldPack: "shibuya_rain",
    });
    await createProjectApi(api, {
      title: "Free Slot Three",
      format: "world_atlas",
      coverWorldPack: "coastal_hilltown",
    });

    // 4th project blocked on Free
    const fourthBlocked = await api.post("/api/projects", {
      data: {
        title: "Blocked Fourth Slot",
        format: "visual_novel",
        coverWorldPack: "sakura_rail",
      },
    });
    expect([402, 403]).toContain(fourthBlocked.status());

    // Verify Hosted on lyra.host badge visible, custom domain & private blocked on Free
    await page.goto(`/s/${p1.slug}`);
    await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();

    const freeDom = await api.post("/api/domains", {
      data: {
        projectId: p1.id,
        hostname: `studio-${creator.handle.slice(-6)}.kurokawa.example`,
      },
    });
    expect([402, 403]).toContain(freeDom.status());

    const freePriv = await api.patch(`/api/projects/${p1.id}`, {
      data: { visibility: "private" },
    });
    expect([402, 403]).toContain(freePriv.status());

    // 3. Upgrade workspace to Creator ($12)
    await switchPlanApi(api, "creator");

    // Platform badge removed on /s/<slug>
    await page.goto(`/s/${p1.slug}`);
    await expect(page.getByText(/Hosted on lyra\.host/i)).toHaveCount(0);

    // Attach custom domain, verify CNAME/TXT/CAA instructions & run DNS check
    const customHost = `studio-${creator.handle.slice(-6)}.kurokawa.example`;
    const domRes = await api.post("/api/domains", {
      data: { projectId: p1.id, hostname: customHost },
    });
    expect(domRes.status()).toBe(201);
    const domBody = (await domRes.json()) as Record<string, unknown>;
    const domEntity = pickEntity(domBody, ["domain", "customDomain", "data"]);
    const domainId = String(domEntity.id ?? "");
    expect(domainId.length).toBeGreaterThan(0);
    expect(String(domEntity.verificationToken ?? "")).toBeTruthy();
    expect(JSON.stringify(domBody)).toMatch(/CNAME/i);
    expect(JSON.stringify(domBody)).toMatch(/TXT/i);
    expect(JSON.stringify(domBody)).toMatch(/CAA/i);

    const verifyRes = await api.post(`/api/domains/${domainId}/verify`);
    expect(verifyRes.status()).toBe(200);
    const verifyBody = (await verifyRes.json()) as Record<string, unknown>;
    expect(JSON.stringify(verifyBody)).toMatch(
      /diagnostics|status|checkedAt|cname|txt/i,
    );

    // 4th project and private visibility now succeed
    const p4 = await createProjectApi(api, {
      title: "Creator Tier Fourth World",
      format: "character_codex",
      visibility: "private",
      coverWorldPack: "astral_library",
    });
    expect(p4.id.length).toBeGreaterThan(0);
    expect(p4.raw.visibility).toBe("private");

    // 4. Downgrade back to Free -> platform badge re-applies & new custom domain blocked
    await switchPlanApi(api, "free");
    await page.goto(`/s/${p1.slug}`);
    await expect(page.getByText(/Hosted on lyra\.host/i)).toBeVisible();

    const blockedAfterDowngrade = await api.post("/api/domains", {
      data: {
        projectId: p1.id,
        hostname: `second-${creator.handle.slice(-6)}.kurokawa.example`,
      },
    });
    expect([402, 403]).toContain(blockedAfterDowngrade.status());
  });
});
