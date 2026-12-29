import type { DomainPlayer, DomainTileState, PersonalActivityTimeline } from "@border-empires/game-domain";

import {
  exportActivityDashboardSnapshotFrom,
  exportActivityLogs,
  restoreActivityLogs,
  type PersistedActivityLogs
} from "./activity-log-persistence.js";
import { createCombatManpowerLog, type CombatManpowerLoss } from "../combat-manpower-log/combat-manpower-log.js";
import { aggregatePersonalActivity } from "../personal-activity-aggregation/personal-activity-aggregation.js";
import { createPersonalImpactLog, type PersonalImpactEvent } from "../personal-impact-log/personal-impact-log.js";
import { createTerritoryFlipLog, isBarbarianRoamingFlip, type TerritoryFlip } from "../territory-flip-log/territory-flip-log.js";
import { BARBARIAN_PLAYER_ID } from "../ai/system-job-barbarian-planner.js";
import { topCaptorOf } from "../elimination-captor/elimination-captor.js";
import { lastDayEntries } from "./last-day-entries.js";
import { reachClaimImpacts } from "../reach-claim-impact/reach-claim-impact.js";
import { lostTilesOf, type LostTile } from "../lost-tile-memory/lost-tile-memory.js";
import { createMilitaryBuildLog, militaryWorkKindOf } from "../military-build-log/military-build-log.js";

// Cohesive ownership of all non-snapshot, rolling activity history. Keeping
// this state out of runtime.ts both honors the source-file cap and makes the
// logs' shared persistence contract impossible to drift at call sites.
export const createRuntimeActivityLogs = (now: () => number) => {
  const territory = createTerritoryFlipLog({ now, ignore: (flip) => isBarbarianRoamingFlip(flip, BARBARIAN_PLAYER_ID) });
  const combat = createCombatManpowerLog({ now });
  const personalImpacts = createPersonalImpactLog({ now });
  const militaryBuilds = createMilitaryBuildLog({ now });
  const logs = { territory, combat, personalImpacts, militaryBuilds };

  // Every finished build already reports here as BUILDING_COMPLETED
  // (runtime-structure-build-completion.ts); the military ones are also
  // counted into their own log for the daily "Military Buildup" headline.
  const recordPersonalImpact = (event: PersonalImpactEvent): void => {
    personalImpacts.record(event);
    if (event.kind !== "BUILDING_COMPLETED") return;
    const kind = militaryWorkKindOf(event.structureType);
    if (kind) militaryBuilds.record({ playerId: event.playerId, structureType: event.structureType, kind, at: event.occurredAt });
  };
  return {
    recordTileFlip: (flip: TerritoryFlip): void => territory.record(flip),
    recordCombatManpowerLoss: (loss: CombatManpowerLoss): void => combat.record(loss),
    recordPersonalImpact,
    recordReachClaim: (tiles: ReadonlyMap<string, DomainTileState>, claimedTileKeys: readonly string[], playerId: string, claimCommandId: string): void => {
      for (const impact of reachClaimImpacts(tiles, claimedTileKeys, playerId, claimCommandId, now())) recordPersonalImpact(impact);
    },
    exportDashboardSnapshot: (tiles: ReadonlyMap<string, DomainTileState>, players: ReadonlyMap<string, DomainPlayer>) =>
      exportActivityDashboardSnapshotFrom(logs, tiles, players, now()),
    export: (): PersistedActivityLogs => exportActivityLogs(logs),
    restore: (persisted: PersistedActivityLogs | undefined): void => restoreActivityLogs(logs, persisted, now()),
    /** Who took the most of this player's land in the last 24h (elimination notice). */
    topCaptorOf: (playerId: string): string | undefined => topCaptorOf(playerId, lastDayEntries(territory.entries(), now())),
    /** Land this player lost in the last 24h and who took it, for their fog memory (lost-tile-memory.ts). */
    lostTilesOf: (playerId: string): LostTile[] => lostTilesOf(playerId, lastDayEntries(territory.entries(), now())),
    /** Size/cap gauges of every log, sampled into sim metrics (simulation-service-activity-log-metrics.ts). */
    gauges: () => ({
      territory: territory.gauge(),
      combat: combat.gauge(),
      personalImpact: personalImpacts.gauge(),
      militaryBuild: militaryBuilds.gauge()
    }),
    /** The durable impact tail, oldest first: who captured which town (diplomacy-town-return/). */
    personalImpactEntries: (): readonly PersonalImpactEvent[] => personalImpacts.entries(),
    personalTimeline: (playerId: string, from: number, to: number): PersonalActivityTimeline =>
      aggregatePersonalActivity(playerId, { from, to }, territory.entries(), combat.entries(), personalImpacts.entries())
  };
};
