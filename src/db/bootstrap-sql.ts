/**
 * Bundled mirror of `src/db/migrations/0001_initial.sql` for zero-FS-path-fragility
 * initialization inside Next.js server bundles, Docker standalone builds, and Vitest.
 * Parity against `src/db/migrations/0001_initial.sql` is enforced by automated Vitest test.
 */
export const INITIAL_SCHEMA_SQL = `-- Lyra (lyra.host) Initial SQLite / Cloudflare D1 Compatible Schema
-- Standard DDL statements only for full Cloudflare D1 migration compatibility.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  handle TEXT NOT NULL UNIQUE,
  bio TEXT NOT NULL DEFAULT '',
  avatar_palette TEXT NOT NULL DEFAULT 'vermilion',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  monthly_visits_used INTEGER NOT NULL DEFAULT 0,
  storage_bytes_used INTEGER NOT NULL DEFAULT 0,
  ai_credits_used INTEGER NOT NULL DEFAULT 0,
  spending_cap_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON workspaces (owner_id);

CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'viewer',
  invited_email TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_workspace_members_ws_user ON workspace_members (workspace_id, user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id ON workspace_members (user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_ws_email ON workspace_members (workspace_id, invited_email);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'visual_novel',
  genre TEXT NOT NULL DEFAULT 'Fantasy',
  tags_json TEXT NOT NULL DEFAULT '[]',
  cover_world_pack TEXT NOT NULL DEFAULT 'kyoto_shrine',
  cover_accent TEXT NOT NULL DEFAULT '#c50516',
  visibility TEXT NOT NULL DEFAULT 'public',
  access_password_hash TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  active_release_id TEXT,
  forked_from_project_id TEXT,
  allow_embed INTEGER NOT NULL DEFAULT 1,
  allow_fork INTEGER NOT NULL DEFAULT 1,
  view_count INTEGER NOT NULL DEFAULT 0,
  reaction_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_workspace_id ON projects (workspace_id);
CREATE INDEX IF NOT EXISTS idx_projects_author_id ON projects (author_id);
CREATE INDEX IF NOT EXISTS idx_projects_visibility_status ON projects (visibility, status);
CREATE INDEX IF NOT EXISTS idx_projects_format ON projects (format);
CREATE INDEX IF NOT EXISTS idx_projects_active_release_id ON projects (active_release_id);

CREATE TABLE IF NOT EXISTS scenes (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  world_pack TEXT NOT NULL DEFAULT 'kyoto_shrine',
  time_of_day TEXT NOT NULL DEFAULT 'dusk',
  atmosphere TEXT NOT NULL DEFAULT 'none',
  speaker_name TEXT NOT NULL DEFAULT '',
  speaker_character_id TEXT,
  speaker_emotion TEXT NOT NULL DEFAULT 'calm',
  speaker_position TEXT NOT NULL DEFAULT 'center',
  narration TEXT NOT NULL DEFAULT '',
  dialogue TEXT NOT NULL DEFAULT '',
  choices_json TEXT NOT NULL DEFAULT '[]',
  camera_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scenes_project_order ON scenes (project_id, order_index);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  epithet TEXT NOT NULL DEFAULT '',
  japanese_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Protagonist',
  bio TEXT NOT NULL DEFAULT '',
  hair_style TEXT NOT NULL DEFAULT 'short_spiky',
  hair_color TEXT NOT NULL DEFAULT '#1f2430',
  eye_color TEXT NOT NULL DEFAULT '#c50516',
  accent_color TEXT NOT NULL DEFAULT '#c50516',
  outfit_style TEXT NOT NULL DEFAULT 'academy',
  default_emotion TEXT NOT NULL DEFAULT 'calm',
  stats_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_characters_project_id ON characters (project_id);

CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  commit_message TEXT NOT NULL DEFAULT 'Initial release',
  snapshot_json TEXT NOT NULL,
  asset_hash TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'live',
  published_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_releases_project_version ON releases (project_id, version_number);
CREATE INDEX IF NOT EXISTS idx_releases_project_status ON releases (project_id, status);

CREATE TABLE IF NOT EXISTS deploy_logs (
  id TEXT PRIMARY KEY NOT NULL,
  release_id TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info',
  step TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deploy_logs_release_created ON deploy_logs (release_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deploy_logs_project_created ON deploy_logs (project_id, created_at);

CREATE TABLE IF NOT EXISTS custom_domains (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL UNIQUE,
  verification_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  ssl_status TEXT NOT NULL DEFAULT 'pending',
  last_checked_at TEXT,
  diagnostics_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_domains_project_id ON custom_domains (project_id);
CREATE INDEX IF NOT EXISTS idx_custom_domains_workspace_id ON custom_domains (workspace_id);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  release_id TEXT,
  event_type TEXT NOT NULL,
  scene_id TEXT,
  visitor_hash TEXT NOT NULL,
  referrer TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analytics_project_created ON analytics_events (project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_project_type ON analytics_events (project_id, event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_project_visitor ON analytics_events (project_id, visitor_hash);

CREATE TABLE IF NOT EXISTS lead_captures (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lead_captures_project_created ON lead_captures (project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lead_captures_project_email ON lead_captures (project_id, email);

CREATE TABLE IF NOT EXISTS reactions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'applause',
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reactions_project_created ON reactions (project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reactions_project_visitor_kind ON reactions (project_id, visitor_hash, kind);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_keys_workspace_id ON api_keys (workspace_id);

CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  events_json TEXT NOT NULL DEFAULT '[]',
  secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhooks_workspace_active ON webhooks (workspace_id, active);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY NOT NULL,
  webhook_id TEXT NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 0,
  response_body TEXT NOT NULL DEFAULT '',
  success INTEGER NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook_created ON webhook_deliveries (webhook_id, created_at);
`;
