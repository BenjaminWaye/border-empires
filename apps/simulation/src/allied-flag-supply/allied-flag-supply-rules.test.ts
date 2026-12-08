import { describe, expect, it } from "vitest";
import { computeEncirclementDeltas, isFrontierConnected, type EncirclementTileView } from "../encirclement/encirclement.js";
import { findStrandedFrontier, type StrandedFrontierTileView } from "../stranded-frontier/stranded-frontier-finder.js";
import { createAlliedFlagSupplySync } from "./allied-flag-supply-sync.js";
import { isAlliedFlagLaunchOrigin, isAlliedFlagSupply } from "./allied-flag-supply.js";

// p1's frontier at (2,0) touches no land of p1's but the ally p2's tile at
// (1,0), which carries p1's flag (owner decision 2026-12-08).
type View = StrandedFrontierTileView & EncirclementTileView;
const layout = (flagOwnerId: string | undefined): Map<string, View> => new Map<string, View>([
  ["0,0", { x: 0, y: 0, ownerId: "p1", ownershipState: "SETTLED" }],
  ["1,0", { x: 1, y: 0, ownerId: "p2", ownershipState: "SETTLED", ...(flagOwnerId ? { muster: { ownerId: flagOwnerId } } : {}) }],
  ["2,0", { x: 2, y: 0, ownerId: "p1", ownershipState: "FRONTIER" }],
  ["3,0", { x: 3, y: 0, ownerId: "p1", ownershipState: "FRONTIER" }]
]);

describe("allied-flag supply rule", () => {
  it("counts only the player's own flag on someone else's land", () => {
    expect(isAlliedFlagSupply({ ownerId: "p2", muster: { ownerId: "p1" } }, "p1")).toBe(true);
    expect(isAlliedFlagSupply({ ownerId: "p1", muster: { ownerId: "p1" } }, "p1")).toBe(false);
    expect(isAlliedFlagSupply({ ownerId: "p2", muster: { ownerId: "p2" } }, "p1")).toBe(false);
    expect(isAlliedFlagSupply({ muster: { ownerId: "p1" } }, "p1")).toBe(false);
  });

  it("launches only from an ally's land", () => {
    const actor = { id: "p1", allies: new Set(["p2"]) };
    expect(isAlliedFlagLaunchOrigin({ terrain: "LAND", ownerId: "p2", muster: { ownerId: "p1" } }, actor)).toBe(true);
    expect(isAlliedFlagLaunchOrigin({ terrain: "LAND", ownerId: "p3", muster: { ownerId: "p1" } }, actor)).toBe(false);
    expect(isAlliedFlagLaunchOrigin({ terrain: "SEA", ownerId: "p2", muster: { ownerId: "p1" } }, actor)).toBe(false);
  });

  it("isFrontierConnected treats the flag as supply", () => {
    expect(isFrontierConnected("3,0", "p1", (key) => layout("p1").get(key))).toBe(true);
    expect(isFrontierConnected("3,0", "p1", (key) => layout(undefined).get(key))).toBe(false);
    expect(isFrontierConnected("3,0", "p1", (key) => layout("p2").get(key))).toBe(false);
  });

  it("computeEncirclementDeltas does not cut off frontier the flag supplies", () => {
    const supplied = layout("p1");
    expect(computeEncirclementDeltas(["3,0"], "p1", (key) => supplied.get(key), 0).cutOff.size).toBe(0);
    const unsupplied = layout(undefined);
    expect([...computeEncirclementDeltas(["3,0"], "p1", (key) => unsupplied.get(key), 0).cutOff].sort()).toEqual(["2,0", "3,0"]);
  });

  it("findStrandedFrontier treats the flag as a terminal", () => {
    const run = (tiles: Map<string, View>) =>
      findStrandedFrontier({ seedKeys: ["3,0"], ownerId: "p1", getTile: (key) => tiles.get(key), maxVisited: 100 }).stranded.sort();
    expect(run(layout("p1"))).toEqual([]);
    expect(run(layout(undefined))).toEqual(["2,0", "3,0"]);
  });
});

describe("createAlliedFlagSupplySync", () => {
  const flagTile = { x: 1, y: 0, terrain: "LAND" as const, ownerId: "p2", ownershipState: "SETTLED" as const, muster: { ownerId: "p1", amount: 5, mode: "HOLD" as const, updatedAt: 0 } };

  it("re-checks the flag owner's supply once the outermost write ends", () => {
    const calls: Array<[string[], string]> = [];
    const sync = createAlliedFlagSupplySync({ applyEncirclement: (keys, playerId) => calls.push([keys, playerId]), players: () => new Map() });
    sync.write(() => {
      sync.write(() => sync.record(flagTile, { ...flagTile, muster: undefined }, "cmd"));
      expect(calls).toEqual([]);
    });
    expect(calls).toEqual([[["1,0"], "p1"]]);
  });

  it("ignores writes that keep the flag or never had an allied-ground one", () => {
    const calls: unknown[] = [];
    const sync = createAlliedFlagSupplySync({ applyEncirclement: () => calls.push(1), players: () => new Map() });
    sync.write(() => sync.record(flagTile, { ...flagTile, muster: { ...flagTile.muster, amount: 0 } }, "cmd"));
    sync.write(() => sync.record({ ...flagTile, ownerId: "p1" }, { ...flagTile, ownerId: "p1", muster: undefined }, "cmd"));
    expect(calls).toEqual([]);
  });

  it("re-checks when the land changes hands under the flag", () => {
    const calls: string[] = [];
    const players = new Map([["p1", { allies: new Set(["p2", "p4"]) }], ["p3", { allies: new Set<string>() }], ["p4", { allies: new Set(["p1"]) }]]);
    const sync = createAlliedFlagSupplySync({ applyEncirclement: (_keys, playerId, _cid, claimantId) => calls.push(`${playerId}<-${claimantId ?? "neutral"}`), players: () => players });
    sync.write(() => sync.record(flagTile, { ...flagTile, ownerId: "p3", muster: undefined }, "cmd"));
    sync.write(() => sync.record(flagTile, { ...flagTile, ownerId: "p4", muster: undefined }, "cmd"));
    sync.write(() => sync.record(flagTile, { ...flagTile, ownerId: undefined, muster: undefined }, "cmd"));
    expect(calls).toEqual(["p1<-p3", "p1<-neutral", "p1<-neutral"]); // an ally of the flag's owner never claims its frontier
  });
});
