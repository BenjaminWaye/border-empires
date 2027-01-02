import { PERSONAL_ACTIVITY_WINDOW_MS, type PersonalActivitySupplyEndedCard, type PersonalActivityTownUpgradedCard } from "@border-empires/game-domain";
import type { ScoutReportFindings, WaystationGoldTier, WaystationGrantedEffect } from "@border-empires/shared";

// Durable, bounded source for the personal Activity dashboard's
// high-signal milestones. Unlike DomainPlayer.eventLog this is not snapshot
// state: it is a global rolling tail persisted alongside territory/combat
// activity logs. Producers opt in explicitly; do not route general
// SimulationEvent traffic through this log (state-and-persistence-discipline).
export const PERSONAL_IMPACT_WINDOW_MS = PERSONAL_ACTIVITY_WINDOW_MS;
export const PERSONAL_IMPACT_LOG_MAX_ENTRIES = 5_000;

type PersonalImpactBase = {
  id: string;
  playerId: string;
  occurredAt: number;
  x: number;
  y: number;
};

export type PersonalImpactWaystationActivated = PersonalImpactBase & {
  kind: "WAYSTATION_ACTIVATED";
  grantedEffect: WaystationGrantedEffect;
  revealedAtX?: number;
  revealedAtY?: number;
  grantedTechId?: string;
  grantedResource?: "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";
  grantedTownName?: string;
  grantedTownX?: number;
  grantedTownY?: number;
  grantedGold?: number;
  grantedGoldTier?: WaystationGoldTier;
  grantedManpower?: number;
  populationBurst?: number;
};

type PersonalImpactTownBase = PersonalImpactBase & {
  townName?: string;
  townTier: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  townSurvived: boolean;
  populationBefore: number;
  populationAfter: number;
  capturedStructureTypes: string[];
  lostToStrike?: boolean;
  /** Captor or attacker on TOWN_LOST, previous owner on TOWN_CAPTURED. */
  counterpartyPlayerId?: string;
};

export type PersonalImpactTown = PersonalImpactTownBase & (
  | { kind: "TOWN_CAPTURED" }
  | { kind: "TOWN_LOST" }
);

// A town the player upgraded a tier (runtime-progression-command-handlers.ts).
export type PersonalImpactTownUpgraded = PersonalImpactBase & Omit<PersonalActivityTownUpgradedCard, "id" | "occurredAt" | "x" | "y">;

export type PersonalImpactDock = PersonalImpactBase & {
  kind: "DOCK_CAPTURED" | "DOCK_LOST";
  /** Captor on DOCK_LOST, previous owner on DOCK_CAPTURED. */
  counterpartyPlayerId?: string;
};

export type PersonalImpactBuildingCompleted = PersonalImpactBase & {
  kind: "BUILDING_COMPLETED";
  structureType: string;
  instantGold?: number;
  populationBurst?: number;
};

// A scout drone landed (scout-drone/scout-drone-runtime.ts): what it saw.
export type PersonalImpactScoutReport = PersonalImpactBase & ScoutReportFindings & {
  kind: "SCOUT_REPORT";
  blockedByPlayerId?: string;
};

// A rival's scout drone was turned back at this player's border.
export type PersonalImpactScoutSighted = PersonalImpactBase & {
  kind: "SCOUT_SIGHTED";
  scoutPlayerId: string;
};

// A resource supply deal ended (resource-supply-trades/supply-ended-impacts.ts).
// No tile: x/y are not part of it.
export type PersonalImpactSupplyEnded = Omit<PersonalImpactBase, "x" | "y"> & Omit<PersonalActivitySupplyEndedCard, "id" | "occurredAt">;

// A muster flag taken with the tile it stood on (muster-capture/muster-capture.ts).
export type PersonalImpactMuster = PersonalImpactBase & {
  kind: "MUSTER_CAPTURED" | "MUSTER_LOST";
  /** Manpower staged on the flag. */
  amount: number;
  /** MUSTER_CAPTURED: what fit under the captor's manpower ceiling. */
  gained?: number;
  /** Standing regiments destroyed with the flag. */
  regiments?: number;
  /** Regiments that survived and marched home. */
  fellBack?: number;
  /** MUSTER_LOST: the land under it was cut off from supply; nobody attacked the flag. */
  cutOff?: true;
  /** An Aether Purge struck the tile: no fight, and nobody took the land. */
  purged?: true;
  /** Previous owner on MUSTER_CAPTURED, captor on MUSTER_LOST; absent when cut-off land went to nobody. */
  counterpartyPlayerId?: string;
};

// Neutral land a new reach anchor brought in at once (reach-claim-impact/reach-claim-impact.ts).
export type PersonalImpactLandClaimed = PersonalImpactBase & {
  kind: "LAND_CLAIMED";
  tileCount: number;
};

export type PersonalImpactEvent =
  | PersonalImpactLandClaimed
  | PersonalImpactMuster
  | PersonalImpactSupplyEnded
  | PersonalImpactWaystationActivated
  | PersonalImpactTown
  | PersonalImpactTownUpgraded
  | PersonalImpactDock
  | PersonalImpactBuildingCompleted
  | PersonalImpactScoutReport
  | PersonalImpactScoutSighted;

export type PersonalImpactLogGauge = {
  entryCount: number;
  oldestAt: number | undefined;
  newestAt: number | undefined;
  capHits: number;
};

export type PersonalImpactLog = {
  record: (event: PersonalImpactEvent) => void;
  prune: (now: number) => void;
  entries: () => readonly PersonalImpactEvent[];
  gauge: () => PersonalImpactLogGauge;
  restore: (events: readonly PersonalImpactEvent[], now: number, capHits?: number) => void;
};

export const createPersonalImpactLog = (options: { now?: () => number } = {}): PersonalImpactLog => {
  const now = options.now ?? (() => Date.now());
  let events: PersonalImpactEvent[] = [];
  let capHits = 0;

  const prune = (at: number): void => {
    const cutoff = at - PERSONAL_IMPACT_WINDOW_MS;
    if (events.length > 0 && events[0]!.occurredAt >= cutoff) return;
    events = events.filter((event) => event.occurredAt >= cutoff);
  };

  const record = (event: PersonalImpactEvent): void => {
    prune(now());
    events.push(event);
    if (events.length > PERSONAL_IMPACT_LOG_MAX_ENTRIES) {
      capHits += 1;
      events = events.slice(events.length - PERSONAL_IMPACT_LOG_MAX_ENTRIES);
    }
  };

  const restore = (restored: readonly PersonalImpactEvent[], at: number, restoredCapHits = 0): void => {
    const cutoff = at - PERSONAL_IMPACT_WINDOW_MS;
    events = restored
      .filter((event) => event.occurredAt >= cutoff)
      .sort((left, right) => left.occurredAt - right.occurredAt)
      .slice(-PERSONAL_IMPACT_LOG_MAX_ENTRIES);
    capHits = Math.max(capHits, Number.isFinite(restoredCapHits) ? Math.max(0, restoredCapHits) : 0);
  };

  return {
    record,
    prune,
    restore,
    entries: () => events,
    gauge: () => ({
      entryCount: events.length,
      oldestAt: events[0]?.occurredAt,
      newestAt: events[events.length - 1]?.occurredAt,
      capHits
    })
  };
};
