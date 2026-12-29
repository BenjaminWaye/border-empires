// Durable backing for the rolling activity feeds -- territory-flip-log,
// combat-manpower-log, personal-impact-log and military-build-log. The first
// two produce GET /api/activity's wars, territory momentum, biggest swing,
// frontline hotspots, manpowerLost24h and biggestBattle24h (and, through
// those, the daily digest); the third supplies personal milestone cards; the
// fourth, the digest's Military Buildup headline.
//
// All of these logs are in-memory only and rebuilt empty on restart, so every prod
// deploy silently reset the dashboard's "today" to whatever had happened since
// that deploy. Those numbers are presented as a trailing 24h, so a deploy made
// them quietly wrong rather than obviously missing.
//
// Why one blob saved with the season summary rather than append-only rows
// through the SQLite writer worker: a per-record write path (plus a chunked
// prune and a new table) is a large amount of machinery on the hottest path in
// the sim, for data a single periodic upsert already covers. That upsert runs
// at boot, on every season-victory recheck (at most 5 minutes apart) and on a
// graceful shutdown, so a deploy loses nothing and a crash loses <=5 minutes.
//
// The blob is the whole of each log, with no tighter cap of its own. Each log
// is already bounded by its time prune and its entry cap (50,000 for the public
// logs, 5,000 for personal impacts), so that is the ceiling here too: about
// 20 MB if both public logs are full, roughly 100 ms of JSON.stringify plus a
// few hundred ms of synchronous SQLite upsert on the sim thread
// (sqlite-season-summary-store.ts warns when a save gets slow). An earlier
// 5,000-entry persist cap assumed a few hundred flips per day; every capture
// and expansion world-wide is a flip, so a busy day passed it within hours and
// each restart cut every player's "Yours" timeline back to that newest slice.
import type { ActivityDashboardSnapshot, DomainPlayer, DomainTileState } from "@border-empires/game-domain";

import { buildActivityDashboardSnapshot } from "./activity-dashboard-snapshot.js";
import { lastDayEntries } from "./last-day-entries.js";
import type { CombatManpowerLog, CombatManpowerLoss } from "../combat-manpower-log/combat-manpower-log.js";
import type { MilitaryBuild, MilitaryBuildLog } from "../military-build-log/military-build-log.js";
import type { PersonalImpactEvent, PersonalImpactLog } from "../personal-impact-log/personal-impact-log.js";
import type { TerritoryFlip, TerritoryFlipLog } from "../territory-flip-log/territory-flip-log.js";

export type PersistedActivityLogs = {
  flips: TerritoryFlip[];
  combat: CombatManpowerLoss[];
  personalImpacts: PersonalImpactEvent[];
  personalImpactCapHits?: number;
  /** Optional: absent from a blob saved before the military build log existed. */
  militaryBuilds?: MilitaryBuild[];
};

/** Every rolling activity log, as runtime-activity-logs.ts owns them. */
export type ActivityLogSet = {
  territory: Pick<TerritoryFlipLog, "entries" | "prune" | "restore">;
  combat: Pick<CombatManpowerLog, "entries" | "prune" | "restore">;
  personalImpacts: Pick<PersonalImpactLog, "entries" | "gauge" | "restore">;
  militaryBuilds: Pick<MilitaryBuildLog, "entries" | "prune" | "restore">;
};

export const exportActivityLogs = (logs: ActivityLogSet): PersistedActivityLogs => ({
  flips: [...logs.territory.entries()],
  combat: [...logs.combat.entries()],
  personalImpacts: [...logs.personalImpacts.entries()],
  personalImpactCapHits: logs.personalImpacts.gauge().capHits,
  militaryBuilds: [...logs.militaryBuilds.entries()]
});

/**
 * Reseeds all logs on boot. Each log's own restore() drops entries already
 * outside its window, so a process that was down for longer than that
 * correctly comes back with nothing rather than stale "today" numbers.
 */
export const restoreActivityLogs = (logs: ActivityLogSet, persisted: PersistedActivityLogs | undefined, now: number): void => {
  if (!persisted) return;
  if (Array.isArray(persisted.flips)) logs.territory.restore(persisted.flips, now);
  if (Array.isArray(persisted.combat)) logs.combat.restore(persisted.combat, now);
  if (Array.isArray(persisted.personalImpacts)) logs.personalImpacts.restore(persisted.personalImpacts, now, persisted.personalImpactCapHits);
  if (Array.isArray(persisted.militaryBuilds)) logs.militaryBuilds.restore(persisted.militaryBuilds, now);
};

/**
 * Prunes the public logs and builds the dashboard snapshot from their last 24h.
 *
 * Extracted from SimulationRuntime.exportActivityDashboardSnapshot so runtime.ts
 * (far over the repo's 500-line cap, and so may not grow) can expose the
 * persistence accessors above; the prune-then-build pairing lives naturally
 * beside the persistence helpers that share the public logs.
 */
export const exportActivityDashboardSnapshotFrom = (
  logs: Pick<ActivityLogSet, "territory" | "combat" | "militaryBuilds">,
  tiles: ReadonlyMap<string, DomainTileState>,
  players: ReadonlyMap<string, DomainPlayer>,
  now: number
): ActivityDashboardSnapshot => {
  logs.territory.prune(now);
  logs.combat.prune(now);
  logs.militaryBuilds.prune(now);
  return buildActivityDashboardSnapshot({
    tiles,
    players,
    flipLogEntries: lastDayEntries(logs.territory.entries(), now),
    combatManpowerLogEntries: lastDayEntries(logs.combat.entries(), now),
    militaryBuildEntries: logs.militaryBuilds.entries(),
    now
  });
};
