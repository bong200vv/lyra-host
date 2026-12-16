"use client";

import { useCallback, useRef, useState } from "react";
import { X } from "lucide-react";
import type {
  ArtDirectionDraft,
  DialogueBranchesDraft,
  SceneScriptDraft,
} from "@/lib/providers/types";
import type { SceneChoice } from "@/lib/types";
import { AiAssistTab } from "./AiAssistTab";
import { CharacterCodexDrawer } from "./CharacterCodexDrawer";
import { CharacterCodexTab } from "./CharacterCodexTab";
import { ProjectSettingsTab } from "./ProjectSettingsTab";
import { SceneInspectorTab } from "./SceneInspectorTab";
import { SceneTimelineRail } from "./SceneTimelineRail";
import { StudioHeaderBar } from "./StudioHeaderBar";
import { StudioInspectorPane } from "./StudioInspectorPane";
import { StudioStagePane } from "./StudioStagePane";
import {
  readApiErrorMessage,
  type InspectorTabId,
  type StageMode,
  type StudioCharacterDTO,
  type StudioInitialData,
  type StudioNotice,
  type StudioProjectDTO,
  type StudioSceneDTO,
} from "./types";

export interface StudioWorkspaceProps {
  initialData: StudioInitialData;
}

function cloneScene(scene: StudioSceneDTO): StudioSceneDTO {
  return {
    ...scene,
    choices: scene.choices.map((c) => ({ ...c })),
  };
}

const NOTICE_STYLES: Readonly<Record<StudioNotice["tone"], string>> = {
  success: "bg-status-success-soft text-status-success",
  info: "bg-aizome-soft text-aizome",
  warning: "bg-status-warning-soft text-status-warning",
  danger: "bg-status-danger-soft text-status-danger",
};

export function StudioWorkspace({ initialData }: StudioWorkspaceProps) {
  const [project, setProject] = useState<StudioProjectDTO>(initialData.project);
  const [workspace, setWorkspace] = useState(initialData.workspace);
  const [scenes, setScenes] = useState<StudioSceneDTO[]>(initialData.scenes);
  const [characters, setCharacters] = useState<StudioCharacterDTO[]>(
    initialData.characters,
  );

  const [activeSceneId, setActiveSceneId] = useState<string | null>(
    initialData.scenes[0]?.id ?? null,
  );
  const [sceneDraft, setSceneDraft] = useState<StudioSceneDTO | null>(
    initialData.scenes[0] ? cloneScene(initialData.scenes[0]) : null,
  );
  const [sceneDirty, setSceneDirty] = useState(false);

  const [stageMode, setStageMode] = useState<StageMode>("edit");
  const [playSceneId, setPlaySceneId] = useState<string | null>(
    initialData.scenes[0]?.id ?? null,
  );
  const [playHistory, setPlayHistory] = useState<string[]>([]);

  const [activeTab, setActiveTab] = useState<InspectorTabId>("scene");
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(
    initialData.characters[0]?.id ?? null,
  );
  const [codexDrawerOpen, setCodexDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<StudioNotice | null>(null);

  const [savingScene, setSavingScene] = useState(false);
  const [addingScene, setAddingScene] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [deletingSceneId, setDeletingSceneId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const codexTriggerRef = useRef<HTMLButtonElement | null>(null);

  const { canEdit, planConfig, hostBaseDomain } = initialData;

  const handleCreditsUpdated = useCallback((used: number) => {
    setWorkspace((prev) =>
      prev.aiCreditsUsed === used ? prev : { ...prev, aiCreditsUsed: used },
    );
  }, []);

  const handleSelectScene = (sceneId: string) => {
    const found = scenes.find((s) => s.id === sceneId) ?? null;
    setActiveSceneId(found?.id ?? null);
    setSceneDraft(found ? cloneScene(found) : null);
    setSceneDirty(false);
    if (stageMode === "play" && found) {
      setPlaySceneId(found.id);
      setPlayHistory([]);
    }
  };

  const handleUpdateDraft = (
    updater: (prev: StudioSceneDTO) => StudioSceneDTO,
  ) => {
    setSceneDraft((prev) => (prev ? updater(prev) : null));
    setSceneDirty(true);
  };

  const saveActiveScene = async (): Promise<boolean> => {
    if (!canEdit || !sceneDraft) {
      return true;
    }

    const trimmedTitle = sceneDraft.title.trim();
    if (!trimmedTitle) {
      setNotice({ tone: "danger", message: "Scene title cannot be empty." });
      return false;
    }

    setSavingScene(true);
    try {
      const cleanedChoices = sceneDraft.choices
        .map((c) => ({
          id: c.id,
          label: c.label.trim(),
          targetSceneId: c.targetSceneId || null,
        }))
        .filter((c) => c.label.length > 0);

      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/scenes/${encodeURIComponent(sceneDraft.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: trimmedTitle,
            worldPack: sceneDraft.worldPack,
            timeOfDay: sceneDraft.timeOfDay,
            atmosphere: sceneDraft.atmosphere,
            speakerName: sceneDraft.speakerName.trim(),
            speakerCharacterId: sceneDraft.speakerCharacterId,
            speakerEmotion: sceneDraft.speakerEmotion,
            speakerPosition: sceneDraft.speakerPosition,
            narration: sceneDraft.narration,
            dialogue: sceneDraft.dialogue,
            choices: cleanedChoices,
            cameraNote: sceneDraft.cameraNote,
          }),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to save scene.");
        setNotice({ tone: "danger", message: msg });
        return false;
      }

      const data = (await res.json()) as { scene: StudioSceneDTO };
      setScenes((prev) =>
        prev.map((s) => (s.id === data.scene.id ? data.scene : s)),
      );
      setSceneDraft(cloneScene(data.scene));
      setSceneDirty(false);
      setNotice({
        tone: "success",
        message: `Saved scene "${data.scene.title}".`,
      });
      return true;
    } catch {
      setNotice({ tone: "danger", message: "Network error while saving scene." });
      return false;
    } finally {
      setSavingScene(false);
    }
  };

  const handleAddScene = async () => {
    if (!canEdit) return;
    setAddingScene(true);
    try {
      const nextNum = scenes.length + 1;
      const defaultChar = characters[0] ?? null;
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/scenes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Scene ${nextNum}`,
            worldPack: sceneDraft?.worldPack ?? project.coverWorldPack,
            timeOfDay: sceneDraft?.timeOfDay ?? "dusk",
            atmosphere: sceneDraft?.atmosphere ?? "none",
            speakerCharacterId: defaultChar?.id ?? null,
            speakerName: defaultChar?.name ?? "",
            speakerEmotion: defaultChar?.defaultEmotion ?? "calm",
            speakerPosition: "center",
            narration: "A new cut opens on the studio stage.",
            dialogue: '"Write the dialogue for this beat."',
            cameraNote: "35mm medium frame.",
          }),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to add scene.");
        setNotice({ tone: "danger", message: msg });
        return;
      }

      const data = (await res.json()) as { scene: StudioSceneDTO };
      setScenes((prev) => [...prev, data.scene]);
      setActiveSceneId(data.scene.id);
      setSceneDraft(cloneScene(data.scene));
      setSceneDirty(false);
      setPlaySceneId((prev) => prev ?? data.scene.id);
      setNotice({
        tone: "success",
        message: `Added "${data.scene.title}" to the timeline.`,
      });
    } catch {
      setNotice({ tone: "danger", message: "Network error while adding scene." });
    } finally {
      setAddingScene(false);
    }
  };

  const handleMoveScene = async (sceneId: string, direction: "up" | "down") => {
    if (!canEdit) return;
    const currentIdx = scenes.findIndex((s) => s.id === sceneId);
    if (currentIdx < 0) return;
    const targetIdx = direction === "up" ? currentIdx - 1 : currentIdx + 1;
    if (targetIdx < 0 || targetIdx >= scenes.length) return;

    const nextOrder = [...scenes];
    const [moved] = nextOrder.splice(currentIdx, 1);
    nextOrder.splice(targetIdx, 0, moved);

    setReordering(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/scenes/reorder`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sceneIds: nextOrder.map((s) => s.id) }),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to reorder scenes.");
        setNotice({ tone: "danger", message: msg });
        return;
      }

      const data = (await res.json()) as { scenes: StudioSceneDTO[] };
      setScenes(data.scenes);
      setNotice({ tone: "info", message: "Updated scene timeline order." });
    } catch {
      setNotice({
        tone: "danger",
        message: "Network error while reordering scenes.",
      });
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteScene = async (sceneId: string) => {
    if (!canEdit) return;
    setDeletingSceneId(sceneId);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/scenes/${encodeURIComponent(sceneId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to delete scene.");
        setNotice({ tone: "danger", message: msg });
        return;
      }

      const data = (await res.json()) as { scenes: StudioSceneDTO[] };
      setScenes(data.scenes);

      if (activeSceneId === sceneId) {
        const nextActive = data.scenes[0] ?? null;
        setActiveSceneId(nextActive?.id ?? null);
        setSceneDraft(nextActive ? cloneScene(nextActive) : null);
        setSceneDirty(false);
      } else {
        // Scrub any choice pointing to the deleted scene in current sceneDraft
        setSceneDraft((prev) =>
          prev
            ? {
                ...prev,
                choices: prev.choices.map((c) =>
                  c.targetSceneId === sceneId ? { ...c, targetSceneId: null } : c,
                ),
              }
            : null,
        );
      }

      if (playSceneId === sceneId) {
        setPlaySceneId(data.scenes[0]?.id ?? null);
        setPlayHistory([]);
      } else {
        setPlayHistory((prev) => prev.filter((id) => id !== sceneId));
      }

      setNotice({ tone: "info", message: "Scene deleted from timeline." });
    } catch {
      setNotice({
        tone: "danger",
        message: "Network error while deleting scene.",
      });
    } finally {
      setDeletingSceneId(null);
    }
  };

  const handleStageModeChange = (nextMode: StageMode) => {
    setStageMode(nextMode);
    if (nextMode === "play") {
      const startId = activeSceneId ?? scenes[0]?.id ?? null;
      setPlaySceneId(startId);
      setPlayHistory([]);
    }
  };

  // Play Mode scene list merges unsaved sceneDraft so Play Mode reflects live edits immediately
  const playScenes = scenes.map((s) =>
    sceneDraft && s.id === sceneDraft.id ? sceneDraft : s,
  );
  const playIndex = playScenes.findIndex((s) => s.id === playSceneId);
  const currentPlayScene =
    playIndex >= 0 ? playScenes[playIndex] : (playScenes[0] ?? null);

  const editIndex = scenes.findIndex((s) => s.id === activeSceneId);
  const displayScene = stageMode === "play" ? currentPlayScene : sceneDraft;
  const displaySceneIndex =
    stageMode === "play" ? (playIndex >= 0 ? playIndex : 0) : editIndex;

  const speakerCharacter = displayScene?.speakerCharacterId
    ? (characters.find((c) => c.id === displayScene.speakerCharacterId) ?? null)
    : null;

  const handlePlayChoiceSelect = (choice: SceneChoice) => {
    if (!currentPlayScene) return;
    if (choice.targetSceneId) {
      const targetExists = playScenes.some((s) => s.id === choice.targetSceneId);
      if (targetExists) {
        setPlayHistory((prev) => [...prev, currentPlayScene.id]);
        setPlaySceneId(choice.targetSceneId);
        return;
      }
    }
    handleAdvancePlay();
  };

  const handleAdvancePlay = () => {
    if (!currentPlayScene || playScenes.length === 0) return;
    const idx = playScenes.findIndex((s) => s.id === currentPlayScene.id);
    if (idx >= 0 && idx + 1 < playScenes.length) {
      setPlayHistory((prev) => [...prev, currentPlayScene.id]);
      setPlaySceneId(playScenes[idx + 1].id);
      return;
    }
    // End of sequence -> restart cleanly from Scene 1
    setPlaySceneId(playScenes[0].id);
    setPlayHistory([]);
    setNotice({
      tone: "info",
      message: "Reached the end of the sequence. Restarted at Scene 1.",
    });
  };

  const handlePlayBack = () => {
    if (playHistory.length === 0) return;
    const previousId = playHistory[playHistory.length - 1];
    setPlayHistory((prev) => prev.slice(0, -1));
    setPlaySceneId(previousId);
  };

  const handlePlayRestart = () => {
    if (playScenes.length === 0) return;
    setPlaySceneId(playScenes[0].id);
    setPlayHistory([]);
  };

  // Character Codex callbacks
  const handleCharacterCreated = (created: StudioCharacterDTO) => {
    setCharacters((prev) => [...prev, created]);
    setSelectedCharacterId(created.id);
  };

  const handleCharacterUpdated = (updated: StudioCharacterDTO) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c)),
    );
  };

  const handleCharacterDeleted = (characterId: string) => {
    const nextCharacters = characters.filter((c) => c.id !== characterId);
    setCharacters(nextCharacters);
    setSelectedCharacterId((prevSelected) =>
      prevSelected === characterId
        ? (nextCharacters[0]?.id ?? null)
        : prevSelected,
    );
    setScenes((prev) =>
      prev.map((s) =>
        s.speakerCharacterId === characterId
          ? { ...s, speakerCharacterId: null }
          : s,
      ),
    );
    setSceneDraft((prev) =>
      prev && prev.speakerCharacterId === characterId
        ? { ...prev, speakerCharacterId: null }
        : prev,
    );
  };

  // AI Assist 1-click apply callbacks
  const handleApplySceneScript = (draft: SceneScriptDraft) => {
    if (!sceneDraft) return;
    const matchedChar = characters.find(
      (c) => c.name.toLowerCase() === draft.speakerName.toLowerCase(),
    );
    handleUpdateDraft((prev) => ({
      ...prev,
      title: draft.title,
      worldPack: draft.worldPack,
      timeOfDay: draft.timeOfDay,
      atmosphere: draft.atmosphere,
      speakerName: draft.speakerName,
      speakerCharacterId: matchedChar ? matchedChar.id : prev.speakerCharacterId,
      speakerEmotion: draft.speakerEmotion,
      speakerPosition: draft.speakerPosition,
      narration: draft.narration,
      dialogue: draft.dialogue,
      cameraNote: draft.cameraNote,
      choices: draft.choices.map((c, idx) => ({
        id: `ch_ai_${Date.now().toString(36)}_${idx}`,
        label: c.label,
        targetSceneId: c.targetSceneId,
      })),
    }));
    setActiveTab("scene");
    setNotice({
      tone: "success",
      message: "Applied AI scene draft to the live stage. Click Save scene to persist.",
    });
  };

  const handleApplyDialogueBranches = (draft: DialogueBranchesDraft) => {
    if (!sceneDraft) return;
    handleUpdateDraft((prev) => {
      const remainingSlots = Math.max(0, 8 - prev.choices.length);
      const appended = draft.choices.slice(0, remainingSlots).map((c, idx) => ({
        id: `ch_ai_${Date.now().toString(36)}_${idx}`,
        label: c.label,
        targetSceneId: c.targetSceneId,
      }));
      return {
        ...prev,
        narration: draft.narrationSuggestion,
        dialogue: draft.dialogueSuggestion,
        choices: [...prev.choices, ...appended],
      };
    });
    setActiveTab("scene");
    setNotice({
      tone: "success",
      message: "Appended AI dialogue branches to the current scene. Click Save scene to persist.",
    });
  };

  const handleApplyArtDirection = (draft: ArtDirectionDraft) => {
    if (!sceneDraft) return;
    handleUpdateDraft((prev) => ({
      ...prev,
      worldPack: draft.worldPack,
      timeOfDay: draft.timeOfDay,
      atmosphere: draft.atmosphere,
      speakerEmotion: draft.speakerEmotion,
      speakerPosition: draft.speakerPosition,
      cameraNote: draft.cameraNote,
    }));
    setActiveTab("scene");
    setNotice({
      tone: "success",
      message: "Applied AI art direction to the live stage. Click Save scene to persist.",
    });
  };

  const handleCharacterCreatedFromAi = (created: StudioCharacterDTO) => {
    handleCharacterCreated(created);
    setActiveTab("codex");
  };

  // Publish handler (graceful fallback when M3 /api/publish is not yet mounted)
  const handlePublish = async () => {
    if (!canEdit) return;
    setPublishing(true);
    try {
      if (sceneDirty && sceneDraft) {
        const savedOk = await saveActiveScene();
        if (!savedOk) {
          return;
        }
      }

      if (!initialData.publishEndpointReady) {
        setNotice({
          tone: "info",
          message:
            "Live .host publishing activates once the M3 publishing route is connected. All scenes and characters are saved.",
        });
        return;
      }

      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          commitMessage: "Studio publish",
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          release?: { id?: string };
          liveUrl?: string;
        };
        setProject((prev) => ({
          ...prev,
          status: "published",
          activeReleaseId: data.release?.id ?? prev.activeReleaseId,
        }));
        setNotice({
          tone: "success",
          message: data.liveUrl
            ? `Published live at ${data.liveUrl}.`
            : `Published live at /s/${project.slug}.`,
        });
        return;
      }

      if (res.status === 404 || res.status === 501) {
        setNotice({
          tone: "info",
          message:
            "Live .host publishing activates once the M3 publishing route is connected. All scenes and characters are saved.",
        });
        return;
      }

      const msg = await readApiErrorMessage(res, "Unable to publish project.");
      setNotice({ tone: "danger", message: msg });
    } catch {
      setNotice({
        tone: "info",
        message:
          "Live .host publishing is not yet reachable. All studio edits are saved.",
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground lg:h-screen lg:overflow-hidden">
      <a
        href="#main-content"
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-md bg-aizome px-4 py-2 text-sm font-semibold text-paper-elevated transition-transform duration-150 ease-editorial focus:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
      >
        Skip to main content
      </a>

      <StudioHeaderBar
        project={project}
        canEdit={canEdit}
        sceneDirty={sceneDirty}
        stageMode={stageMode}
        publishing={publishing}
        onStageModeChange={handleStageModeChange}
        onPublish={handlePublish}
      />

      {notice ? (
        <div
          role={notice.tone === "danger" ? "alert" : "status"}
          className={[
            "flex min-w-0 items-center justify-between gap-3 border-b border-line-hairline px-4 py-2.5 text-sm font-medium lg:px-5",
            NOTICE_STYLES[notice.tone],
          ].join(" ")}
        >
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">
            {notice.message}
          </span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-sm transition-colors duration-150 ease-editorial hover:bg-paper-elevated focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <main
        id="main-content"
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)_384px]"
      >
        <SceneTimelineRail
          scenes={scenes}
          activeSceneId={activeSceneId}
          canEdit={canEdit}
          addingScene={addingScene}
          reordering={reordering}
          deletingSceneId={deletingSceneId}
          onSelectScene={handleSelectScene}
          onAddScene={handleAddScene}
          onMoveScene={handleMoveScene}
          onDeleteScene={handleDeleteScene}
        />

        <StudioStagePane
          displayScene={displayScene}
          displaySceneIndex={displaySceneIndex}
          totalScenes={playScenes.length}
          speakerCharacter={speakerCharacter}
          coverAccent={project.coverAccent}
          stageMode={stageMode}
          characterCount={characters.length}
          canStepBack={playHistory.length > 0}
          hasNextScene={
            displaySceneIndex >= 0 && displaySceneIndex + 1 < playScenes.length
          }
          codexTriggerRef={codexTriggerRef}
          onOpenCodex={() => setCodexDrawerOpen(true)}
          onChoiceSelect={handlePlayChoiceSelect}
          onAdvancePlay={handleAdvancePlay}
          onPlayBack={handlePlayBack}
          onPlayRestart={handlePlayRestart}
        />

        <StudioInspectorPane activeTab={activeTab} onTabChange={setActiveTab}>
          {activeTab === "scene" ? (
            <SceneInspectorTab
              sceneDraft={sceneDraft}
              scenes={scenes}
              characters={characters}
              canEdit={canEdit}
              sceneDirty={sceneDirty}
              savingScene={savingScene}
              addingScene={addingScene}
              onUpdateDraft={handleUpdateDraft}
              onSaveScene={() => {
                void saveActiveScene();
              }}
              onAddScene={() => {
                void handleAddScene();
              }}
            />
          ) : null}

          {activeTab === "codex" ? (
            <CharacterCodexTab
              projectId={project.id}
              characters={characters}
              selectedCharacterId={selectedCharacterId}
              canEdit={canEdit}
              onSelectCharacter={setSelectedCharacterId}
              onCharacterCreated={handleCharacterCreated}
              onCharacterUpdated={handleCharacterUpdated}
              onCharacterDeleted={handleCharacterDeleted}
              onNotice={setNotice}
            />
          ) : null}

          {activeTab === "ai" ? (
            <AiAssistTab
              project={project}
              workspace={workspace}
              maxAiCredits={planConfig.maxAiCredits}
              scenes={scenes}
              activeScene={sceneDraft}
              characters={characters}
              canEdit={canEdit}
              onCreditsUpdated={handleCreditsUpdated}
              onApplySceneScript={handleApplySceneScript}
              onApplyDialogueBranches={handleApplyDialogueBranches}
              onApplyArtDirection={handleApplyArtDirection}
              onCharacterCreatedFromAi={handleCharacterCreatedFromAi}
              onNotice={setNotice}
            />
          ) : null}

          {activeTab === "settings" ? (
            <ProjectSettingsTab
              project={project}
              planConfig={planConfig}
              hostBaseDomain={hostBaseDomain}
              canEdit={canEdit}
              onProjectUpdated={setProject}
              onNotice={setNotice}
            />
          ) : null}
        </StudioInspectorPane>
      </main>

      <CharacterCodexDrawer
        open={codexDrawerOpen}
        characters={characters}
        returnFocusRef={codexTriggerRef}
        onClose={() => setCodexDrawerOpen(false)}
      />
    </div>
  );
}
