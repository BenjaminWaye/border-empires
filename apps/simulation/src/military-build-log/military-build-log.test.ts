import { describe, expect, it } from "vitest";

import { computeTopMilitaryBuilder24h } from "./military-build-log-aggregations.js";
import { createMilitaryBuildLog, MILITARY_BUILD_LOG_MAX_ENTRIES, MILITARY_BUILD_WINDOW_MS, militaryWorkKindOf, type MilitaryBuild } from "./military-build-log.js";

const NOW = 1_800_000_000_000;
const build = (playerId: string, structureType: string, at = NOW): MilitaryBuild => ({
  playerId,
  structureType,
  kind: militaryWorkKindOf(structureType)!,
  at
});

describe("militaryWorkKindOf", () => {
  it("classifies the fort family and the siege ladder, and nothing else", () => {
    expect(["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"].map(militaryWorkKindOf)).toEqual(Array(4).fill("FORTIFICATION"));
    expect(["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"].map(militaryWorkKindOf)).toEqual(Array(3).fill("SIEGE"));
    expect(["RELAY_BEACON", "OBSERVATORY", "MANUFACTORY", "NOT_A_STRUCTURE"].map(militaryWorkKindOf)).toEqual(Array(4).fill(undefined));
  });
});

describe("createMilitaryBuildLog", () => {
  it("prunes builds older than 24h", () => {
    const log = createMilitaryBuildLog({ now: () => NOW });
    log.record(build("p1", "FORT", NOW - MILITARY_BUILD_WINDOW_MS - 1));
    log.record(build("p1", "FORT"));
    log.prune(NOW);
    expect(log.entries()).toEqual([build("p1", "FORT")]);
  });

  it("caps its size and counts every eviction", () => {
    const log = createMilitaryBuildLog({ now: () => NOW });
    for (let i = 0; i <= MILITARY_BUILD_LOG_MAX_ENTRIES; i += 1) log.record(build("p1", "PALISADE"));
    expect(log.gauge()).toEqual({ entryCount: MILITARY_BUILD_LOG_MAX_ENTRIES, capHits: 1 });
  });

  it("drops malformed and stale persisted entries on restore", () => {
    const log = createMilitaryBuildLog({ now: () => NOW });
    log.restore([build("p1", "FORT", NOW - 2 * MILITARY_BUILD_WINDOW_MS), { playerId: "p1" } as MilitaryBuild, build("p2", "SIEGE_TOWER")], NOW);
    expect(log.entries()).toEqual([build("p2", "SIEGE_TOWER")]);
  });
});

describe("computeTopMilitaryBuilder24h", () => {
  it("returns null on a day with no military builds", () => {
    expect(computeTopMilitaryBuilder24h([], "barbarian-1")).toBeNull();
  });

  it("names the player with the most finished military works, split by kind, ignoring barbarians", () => {
    const log = [
      build("barbarian-1", "FORT"), build("barbarian-1", "FORT"), build("barbarian-1", "FORT"),
      build("p1", "FORT"), build("p1", "SIEGE_BATTERY"),
      build("p2", "PALISADE"), build("p2", "TITANIUM_BASTION"), build("p2", "DREAD_TOWER")
    ];
    expect(computeTopMilitaryBuilder24h(log, "barbarian-1")).toEqual({ builderId: "p2", built: 3, fortifications: 2, siegeWorks: 1 });
  });

  it("breaks a tie in favour of whoever built first", () => {
    const log = [build("p1", "FORT", NOW - 10), build("p2", "FORT", NOW - 5)];
    expect(computeTopMilitaryBuilder24h(log, "barbarian-1")?.builderId).toBe("p1");
  });
});
