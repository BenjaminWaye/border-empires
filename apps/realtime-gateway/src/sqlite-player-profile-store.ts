import type { DatabaseSync } from "node:sqlite";
import { upgradeLegacyStructureNames } from "@border-empires/shared";

import type { EmailNotificationPrefs, GatewayPlayerProfileStore, GuideStatus, HintStatePatch, StoredPlayerProfile } from "./player-profile-store/player-profile-store.js";
import { withGatewaySqliteRetry } from "./sqlite-busy-retry.js";
import { mergeMetPlayers } from "./player-profile-store/met-players-profile.js";
import { aiEnvoyShownFields, recordedAiEnvoyFields } from "./player-profile-store/ai-envoy-profile.js";

const PROFILE_COLUMNS = "player_id, display_name, tile_color, profile_complete, name_changed_season_id, color_changed_season_id, country_flag, dismissed_hints, hints_muted, onboarding_checklist_completed, muster_unlocked_season_id, dashboard_quieted_season_id, guide_status, guide_steps, guide_season_id, met_player_ids, met_players_season_id, email_notification_prefs, last_activity_seen_at, last_activity_seen_season_id, last_world_pulse_rank, last_world_pulse_rank_season_id, ai_envoy_shown_ids, ai_envoy_shown_season_id, updated_at";

type Row = {
  player_id: string;
  display_name: string | null;
  tile_color: string | null;
  profile_complete: number | null;
  name_changed_season_id: string | null;
  color_changed_season_id: string | null;
  country_flag: string | null;
  dismissed_hints: string | null;
  hints_muted: number | null;
  onboarding_checklist_completed: number | null;
  muster_unlocked_season_id: string | null;
  dashboard_quieted_season_id: string | null;
  guide_status: string | null;
  guide_steps: string | null;
  guide_season_id: string | null;
  met_player_ids: string | null;
  met_players_season_id: string | null;
  email_notification_prefs: string | null;
  last_activity_seen_at: number | null;
  last_activity_seen_season_id: string | null;
  last_world_pulse_rank: number | null;
  last_world_pulse_rank_season_id: string | null;
  ai_envoy_shown_ids: string | null;
  ai_envoy_shown_season_id: string | null;
  updated_at: number;
};

const parseEmailNotificationPrefs = (raw: string | null): EmailNotificationPrefs | undefined => {
  if (!raw) return undefined;
  try {
    const parsed: unknown = upgradeLegacyStructureNames(JSON.parse(raw) as unknown);
    if (!parsed || typeof parsed !== "object") return undefined;
    const prefs: EmailNotificationPrefs = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "boolean") (prefs as Record<string, boolean>)[key] = value;
    }
    return prefs;
  } catch {
    return undefined;
  }
};

const parseDismissedHints = (raw: string | null): string[] | undefined => {
  if (!raw) return undefined;
  try {
    const parsed: unknown = upgradeLegacyStructureNames(JSON.parse(raw) as unknown);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : undefined;
  } catch {
    return undefined;
  }
};

// Tutorial step ids are client constants, not hint or structure ids, so no
// legacy structure-name upgrade (unlike parseDismissedHints). Met player ids are read the same way.
const parseGuideSteps = (raw: string | null): string[] | undefined => {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : undefined;
  } catch {
    return undefined;
  }
};

const parseGuideStatus = (raw: string | null): GuideStatus | undefined =>
  raw === "active" || raw === "done" || raw === "dismissed" ? raw : undefined;

const toProfile = (row: Row): StoredPlayerProfile => {
  const dismissedHints = parseDismissedHints(row.dismissed_hints);
  const guideStatus = parseGuideStatus(row.guide_status);
  const guideSteps = parseGuideSteps(row.guide_steps);
  const metPlayerIds = parseGuideSteps(row.met_player_ids);
  const aiEnvoyShownIds = parseGuideSteps(row.ai_envoy_shown_ids);
  const emailNotificationPrefs = parseEmailNotificationPrefs(row.email_notification_prefs);
  return {
    playerId: row.player_id,
    ...(row.display_name ? { name: row.display_name } : {}),
    ...(row.tile_color ? { tileColor: row.tile_color } : {}),
    ...(row.country_flag ? { countryFlag: row.country_flag } : {}),
    ...(row.profile_complete !== null ? { profileComplete: row.profile_complete === 1 } : {}),
    ...(row.name_changed_season_id ? { nameChangedSeasonId: row.name_changed_season_id } : {}),
    ...(row.color_changed_season_id ? { colorChangedSeasonId: row.color_changed_season_id } : {}),
    ...(dismissedHints ? { dismissedHints } : {}),
    ...(row.hints_muted !== null ? { hintsMuted: row.hints_muted === 1 } : {}),
    ...(row.onboarding_checklist_completed !== null ? { onboardingChecklistCompleted: row.onboarding_checklist_completed === 1 } : {}),
    ...(row.muster_unlocked_season_id ? { musterUnlockedSeasonId: row.muster_unlocked_season_id } : {}),
    ...(row.dashboard_quieted_season_id ? { dashboardQuietedSeasonId: row.dashboard_quieted_season_id } : {}),
    ...(guideStatus ? { guideStatus } : {}),
    ...(guideSteps ? { guideSteps } : {}),
    ...(row.guide_season_id ? { guideSeasonId: row.guide_season_id } : {}),
    ...(metPlayerIds ? { metPlayerIds } : {}),
    ...(row.met_players_season_id ? { metPlayersSeasonId: row.met_players_season_id } : {}),
    ...(emailNotificationPrefs ? { emailNotificationPrefs } : {}),
    ...(row.last_activity_seen_at !== null ? { lastActivitySeenAt: row.last_activity_seen_at } : {}),
    ...(row.last_activity_seen_season_id ? { lastActivitySeenSeasonId: row.last_activity_seen_season_id } : {}),
    ...(row.last_world_pulse_rank !== null ? { lastWorldPulseRank: row.last_world_pulse_rank } : {}),
    ...(row.last_world_pulse_rank_season_id ? { lastWorldPulseRankSeasonId: row.last_world_pulse_rank_season_id } : {}),
    ...aiEnvoyShownFields({ ...(aiEnvoyShownIds ? { aiEnvoyShownIds } : {}), ...(row.ai_envoy_shown_season_id ? { aiEnvoyShownSeasonId: row.ai_envoy_shown_season_id } : {}) }),
    updatedAt: row.updated_at
  };
};

export class SqliteGatewayPlayerProfileStore implements GatewayPlayerProfileStore {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = () => Date.now()) {}

  async applySchema(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS player_profiles (
        player_id TEXT PRIMARY KEY,
        display_name TEXT,
        tile_color TEXT,
        profile_complete INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS player_profiles_updated_at_idx ON player_profiles (updated_at DESC);
    `);
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN name_changed_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN color_changed_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN country_flag TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN dismissed_hints TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN hints_muted INTEGER;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN onboarding_checklist_completed INTEGER;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN muster_unlocked_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN dashboard_quieted_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    for (const column of ["guide_status TEXT", "guide_steps TEXT", "guide_season_id TEXT", "met_player_ids TEXT", "met_players_season_id TEXT", "ai_envoy_shown_ids TEXT", "ai_envoy_shown_season_id TEXT"]) {
      try {
        this.db.exec(`ALTER TABLE player_profiles ADD COLUMN ${column};`);
      } catch {
        // Column already exists from a previous applySchema() call.
      }
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN email_notification_prefs TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN last_activity_seen_at INTEGER;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN last_activity_seen_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN last_world_pulse_rank INTEGER;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
    try {
      this.db.exec(`ALTER TABLE player_profiles ADD COLUMN last_world_pulse_rank_season_id TEXT;`);
    } catch {
      // Column already exists from a previous applySchema() call.
    }
  }

  async get(playerId: string): Promise<StoredPlayerProfile | undefined> {
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM player_profiles WHERE player_id = ?`)
      .get(playerId) as Row | undefined);
    return row ? toProfile(row) : undefined;
  }

  async getMany(playerIds: Iterable<string>): Promise<StoredPlayerProfile[]> {
    const ids = [...new Set([...playerIds].filter((id) => id.trim().length > 0))];
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => "?").join(",");
    const rows = await withGatewaySqliteRetry(() => this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM player_profiles WHERE player_id IN (${placeholders})`)
      .all(...ids) as Row[]);
    return rows.map(toProfile);
  }

  async listAllNamed(): Promise<StoredPlayerProfile[]> {
    const rows = await withGatewaySqliteRetry(() => this.db
      .prepare(`SELECT ${PROFILE_COLUMNS} FROM player_profiles WHERE display_name IS NOT NULL AND length(display_name) > 0`)
      .all() as Row[]);
    return rows.map(toProfile);
  }

  async setTileColor(playerId: string, tileColor: string, colorChangedSeasonId?: string): Promise<StoredPlayerProfile> {
    const now = this.now();
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, tile_color, color_changed_season_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           tile_color = excluded.tile_color,
           color_changed_season_id = COALESCE(excluded.color_changed_season_id, player_profiles.color_changed_season_id),
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, tileColor, colorChangedSeasonId ?? null, now) as Row);
    return toProfile(row);
  }

  async setProfile(playerId: string, name: string, tileColor: string, nameChangedSeasonId?: string, colorChangedSeasonId?: string, options?: { profileComplete?: boolean }): Promise<StoredPlayerProfile> {
    const now = this.now();
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, display_name, tile_color, profile_complete, name_changed_season_id, color_changed_season_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           display_name = excluded.display_name,
           tile_color = excluded.tile_color,
           profile_complete = excluded.profile_complete,
           name_changed_season_id = COALESCE(excluded.name_changed_season_id, player_profiles.name_changed_season_id),
           color_changed_season_id = COALESCE(excluded.color_changed_season_id, player_profiles.color_changed_season_id),
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, name, tileColor, options?.profileComplete === false ? 0 : 1, nameChangedSeasonId ?? null, colorChangedSeasonId ?? null, now) as Row);
    return toProfile(row);
  }

  async setCountryFlag(playerId: string, countryFlag: string): Promise<StoredPlayerProfile> {
    const now = this.now();
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, country_flag, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           country_flag = excluded.country_flag,
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, countryFlag, now) as Row);
    return toProfile(row);
  }

  async setHintState(playerId: string, patch: HintStatePatch): Promise<StoredPlayerProfile> {
    const now = this.now();
    const dismissedHintsJson = patch.dismissedHints ? JSON.stringify(patch.dismissedHints) : null;
    const hintsMutedInt = typeof patch.hintsMuted === "boolean" ? (patch.hintsMuted ? 1 : 0) : null;
    const checklistInt = typeof patch.onboardingChecklistCompleted === "boolean" ? (patch.onboardingChecklistCompleted ? 1 : 0) : null;
    const musterUnlockedSeasonId = patch.musterUnlockedSeasonId ?? null;
    const dashboardQuietedSeasonId = patch.dashboardQuietedSeasonId ?? null;
    const guideStatus = patch.guideStatus ?? null;
    const guideStepsJson = patch.guideSteps ? JSON.stringify(patch.guideSteps) : null;
    const guideSeasonId = patch.guideSeasonId ?? null;
    // The met set is a union per season, so it reads the stored one first (as setEmailNotificationPrefs does).
    const metPlayers = patch.metPlayerIds && patch.metPlayersSeasonId ? mergeMetPlayers(await this.get(playerId), patch) : undefined;
    const metPlayerIdsJson = metPlayers ? JSON.stringify(metPlayers.metPlayerIds) : null;
    const metPlayersSeasonId = metPlayers?.metPlayersSeasonId ?? null;
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, dismissed_hints, hints_muted, onboarding_checklist_completed, muster_unlocked_season_id, dashboard_quieted_season_id, guide_status, guide_steps, guide_season_id, met_player_ids, met_players_season_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           dismissed_hints = COALESCE(excluded.dismissed_hints, player_profiles.dismissed_hints),
           hints_muted = COALESCE(excluded.hints_muted, player_profiles.hints_muted),
           onboarding_checklist_completed = COALESCE(excluded.onboarding_checklist_completed, player_profiles.onboarding_checklist_completed),
           muster_unlocked_season_id = COALESCE(excluded.muster_unlocked_season_id, player_profiles.muster_unlocked_season_id),
           dashboard_quieted_season_id = COALESCE(excluded.dashboard_quieted_season_id, player_profiles.dashboard_quieted_season_id),
           guide_status = COALESCE(excluded.guide_status, player_profiles.guide_status),
           guide_steps = COALESCE(excluded.guide_steps, player_profiles.guide_steps),
           guide_season_id = COALESCE(excluded.guide_season_id, player_profiles.guide_season_id),
           met_player_ids = COALESCE(excluded.met_player_ids, player_profiles.met_player_ids),
           met_players_season_id = COALESCE(excluded.met_players_season_id, player_profiles.met_players_season_id),
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, dismissedHintsJson, hintsMutedInt, checklistInt, musterUnlockedSeasonId, dashboardQuietedSeasonId, guideStatus, guideStepsJson, guideSeasonId, metPlayerIdsJson, metPlayersSeasonId, now) as Row);
    return toProfile(row);
  }

  async setEmailNotificationPrefs(playerId: string, patch: EmailNotificationPrefs): Promise<StoredPlayerProfile> {
    const now = this.now();
    const existing = await this.get(playerId);
    const mergedPrefs = JSON.stringify({ ...existing?.emailNotificationPrefs, ...patch });
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, email_notification_prefs, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           email_notification_prefs = excluded.email_notification_prefs,
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, mergedPrefs, now) as Row);
    return toProfile(row);
  }

  async setActivitySeen(playerId: string, seenAtMs: number, seasonId: string): Promise<StoredPlayerProfile> {
    const now = this.now();
    const existing = await this.get(playerId);
    const sameSeason = existing?.lastActivitySeenSeasonId === seasonId;
    const lastActivitySeenAt = sameSeason ? Math.max(existing?.lastActivitySeenAt ?? 0, seenAtMs) : seenAtMs;
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, last_activity_seen_at, last_activity_seen_season_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           last_activity_seen_at = excluded.last_activity_seen_at,
           last_activity_seen_season_id = excluded.last_activity_seen_season_id,
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, lastActivitySeenAt, seasonId, now) as Row);
    return toProfile(row);
  }

  async setWorldPulseRank(playerId: string, rank: number, seasonId: string): Promise<StoredPlayerProfile> {
    const now = this.now();
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, last_world_pulse_rank, last_world_pulse_rank_season_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           last_world_pulse_rank = excluded.last_world_pulse_rank,
           last_world_pulse_rank_season_id = excluded.last_world_pulse_rank_season_id,
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, rank, seasonId, now) as Row);
    return toProfile(row);
  }

  async recordAiEnvoyShown(playerId: string, houseIds: string | readonly string[], seasonId: string): Promise<{ profile: StoredPlayerProfile; evicted: number }> {
    const now = this.now();
    const { fields, evicted } = recordedAiEnvoyFields(await this.get(playerId), houseIds, seasonId);
    const row = await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO player_profiles (player_id, ai_envoy_shown_ids, ai_envoy_shown_season_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET
           ai_envoy_shown_ids = excluded.ai_envoy_shown_ids,
           ai_envoy_shown_season_id = excluded.ai_envoy_shown_season_id,
           updated_at = excluded.updated_at
         RETURNING ${PROFILE_COLUMNS}`
      )
      .get(playerId, JSON.stringify(fields.aiEnvoyShownIds), fields.aiEnvoyShownSeasonId, now) as Row);
    return { profile: toProfile(row), evicted };
  }
}
