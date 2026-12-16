"use client";

import type { ReactNode } from "react";
import type { InspectorTabId } from "./types";

export interface StudioInspectorPaneProps {
  activeTab: InspectorTabId;
  onTabChange: (tab: InspectorTabId) => void;
  children: ReactNode;
}

const TABS: readonly { id: InspectorTabId; label: string }[] = [
  { id: "scene", label: "Scene" },
  { id: "codex", label: "Codex" },
  { id: "ai", label: "AI Assist" },
  { id: "settings", label: "Settings" },
] as const;

export function StudioInspectorPane({
  activeTab,
  onTabChange,
  children,
}: StudioInspectorPaneProps) {
  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (index + 1) % TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = TABS.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const target = TABS[nextIdx];
      onTabChange(target.id);
      const el = document.getElementById(`studio-tab-${target.id}`);
      el?.focus();
    }
  };

  return (
    <aside
      aria-label="Studio inspector"
      className="flex min-w-0 flex-col border-t border-line-hairline bg-paper-elevated lg:overflow-hidden lg:border-l lg:border-t-0"
    >
      <div
        role="tablist"
        aria-label="Studio inspector sections"
        className="grid grid-cols-2 border-b border-line-hairline bg-paper-subtle sm:grid-cols-4"
      >
        {TABS.map((tab, idx) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`studio-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`studio-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={[
                "min-h-11 rounded-none border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-aizome",
                isActive
                  ? "border-vermilion bg-paper-elevated text-ink-primary"
                  : "border-transparent bg-transparent text-ink-secondary hover:text-ink-primary",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="min-w-0 flex-1 px-4 py-5 sm:px-5 lg:overflow-y-auto">
        <div
          role="tabpanel"
          id={`studio-panel-${activeTab}`}
          aria-labelledby={`studio-tab-${activeTab}`}
          tabIndex={0}
          className="min-w-0"
        >
          {children}
        </div>
      </div>
    </aside>
  );
}
