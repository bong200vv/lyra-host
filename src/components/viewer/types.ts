import type {
  ProjectFormat,
  ReactionKind,
  ReleaseSnapshot,
  Visibility,
} from "@/lib/types";

export interface ViewerReactionCounts {
  applause: number;
  spark: number;
  bookmark: number;
  total: number;
}

export interface ViewerReactionItem {
  id: string;
  kind: ReactionKind;
  comment: string;
  createdAt: string;
}

export interface HostedViewerData {
  projectId: string;
  slug: string;
  visibility: Visibility;
  allowEmbed: boolean;
  allowFork: boolean;
  releaseId: string;
  versionNumber: number;
  publishedAt: string;
  snapshot: ReleaseSnapshot;
  showPlatformBadge: boolean;
  isWorkspaceMember: boolean;
  isAuthenticated: boolean;
  liveUrl: string;
  embedUrl: string;
  subdomainUrl: string;
  hostBaseDomain: string;
  initialReactions: {
    counts: ViewerReactionCounts;
    recent: ViewerReactionItem[];
  };
}

export interface EmbedViewerData {
  projectId: string;
  slug: string;
  releaseId: string;
  snapshot: ReleaseSnapshot;
  liveUrl: string;
  showPlatformBadge: boolean;
}

export const FORMAT_LABELS: Readonly<Record<ProjectFormat, string>> = {
  visual_novel: "Visual Novel",
  character_codex: "Character Codex",
  storyboard: "Storyboard",
  world_atlas: "World Atlas",
};

export const VISIBILITY_LABELS: Readonly<Record<Visibility, string>> = {
  public: "Public",
  unlisted: "Unlisted",
  private: "Private",
  password: "Password protected",
  email_gate: "Email gate",
};
