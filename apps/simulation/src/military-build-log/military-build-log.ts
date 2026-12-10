// Rolling 24h log of finished MILITARY builds: the fort family (Palisade,
// Fort, Titanium/Thunder Bastion) and the siege ladder (Siege Battery, Siege
// Tower, Dread Tower), an upgrade to the next tier included. Feeds the daily
// story's "Military Buildup" headline (computeTopMilitaryBuilder24h, below)
// through GET /api/activity.
//
// Not read off personal-impact-log.ts, even though every completion already
// lands there as BUILDING_COMPLETED: that log carries every milestone of
// every player under one 5,000-entry cap, so on a busy day it drops the
// oldest builds and a "built the most" ranking would silently undercount
// the morning. This log takes only military completions, under its own cap.
//
// Same shape and rationale as combat-manpower-log.ts: a pure 24h activity
// feed, never snapshot state (docs/agents/state-and-persistence-discipline.md),
// persisted with the other activity logs so a deploy doesn't reset "today".
import { STRUCTURE_REGISTRY } from "@border-empires/shared";

export const MILITARY_BUILD_WINDOW_MS = 24 * 60 * 60_000;
export const MILITARY_BUILD_LOG_MAX_ENTRIES = 20_000;

export type MilitaryWorkKind = "FORTIFICATION" | "SIEGE";

export type MilitaryBuild = {
  playerId: string;
  structureType: string;
  kind: MilitaryWorkKind;
  at: number;
};

export type MilitaryBuildLogGauge = { entryCount: number; capHits: number };

export type MilitaryBuildLog = {
  record: (build: MilitaryBuild) => void;
  prune: (now: number) => void;
  entries: () => readonly MilitaryBuild[];
  gauge: () => MilitaryBuildLogGauge;
  /** Reseeds an empty log from persisted entries on boot, dropping anything outside the window. */
  restore: (entries: readonly MilitaryBuild[], now: number) => void;
};

/** Which kind of military work a structure type is, or undefined for every non-military structure. */
export const militaryWorkKindOf = (structureType: string): MilitaryWorkKind | undefined => {
  const tileField = STRUCTURE_REGISTRY[structureType]?.tileField;
  if (tileField === "fort") return "FORTIFICATION";
  if (tileField === "siegeBattery") return "SIEGE";
  return undefined;
};

const isMilitaryBuild = (value: unknown): value is MilitaryBuild => {
  const build = value as Partial<MilitaryBuild> | null;
  return !!build && typeof build.playerId === "string" && typeof build.structureType === "string" &&
    (build.kind === "FORTIFICATION" || build.kind === "SIEGE") && typeof build.at === "number";
};

export const createMilitaryBuildLog = (options: { now?: () => number } = {}): MilitaryBuildLog => {
  const now = options.now ?? (() => Date.now());
  let builds: MilitaryBuild[] = [];
  let capHits = 0;

  const prune = (at: number): void => {
    const cutoff = at - MILITARY_BUILD_WINDOW_MS;
    if (builds.length > 0 && builds[0]!.at >= cutoff) return;
    builds = builds.filter((build) => build.at >= cutoff);
  };

  return {
    record: (build) => {
      prune(now());
      builds.push(build);
      if (builds.length > MILITARY_BUILD_LOG_MAX_ENTRIES) {
        capHits += 1;
        builds = builds.slice(builds.length - MILITARY_BUILD_LOG_MAX_ENTRIES);
      }
    },
    prune,
    restore: (entries, at) => {
      const cutoff = at - MILITARY_BUILD_WINDOW_MS;
      builds = entries
        .filter((build) => isMilitaryBuild(build) && build.at >= cutoff)
        .sort((left, right) => left.at - right.at)
        .slice(-MILITARY_BUILD_LOG_MAX_ENTRIES);
    },
    entries: () => builds,
    gauge: () => ({ entryCount: builds.length, capHits })
  };
};
