import { describe, expect, it } from "vitest";
import type { FrontierCombatModifiers } from "@border-empires/shared";

import { createPlannerAttackOdds } from "./ai-attack-odds-planner.js";
import type { AutomationPlannerTile } from "./automation-command-planner-types.js";
import { betterEnemySelection, type FrontierSelection } from "./frontier-scoring.js";

const garrison = (overrides: Partial<AutomationPlannerTile> = {}): AutomationPlannerTile => ({
  x: 12, y: 10, terrain: "LAND", ownerId: "human-1", ownershipState: "SETTLED", ...overrides
});
const EVEN: FrontierCombatModifiers = {};
/** The rival has weapons factories, this House has none. */
const OUTGUNNED: FrontierCombatModifiers = { noWarIndustryDefenseVulnerabilityMult: 2 };
const oddsAgainst = (target: AutomationPlannerTile, attackModifiers: FrontierCombatModifiers | undefined, owned: AutomationPlannerTile[] = []) =>
  createPlannerAttackOdds({
    playerId: "ai-1",
    hostileNeighbours: [{ playerId: "human-1", availableManpower: 500, ...(attackModifiers ? { attackModifiers } : {}) }],
    ownedTiles: owned,
    tilesByKey: new Map([target, ...owned].map((tile) => [`${tile.x},${tile.y}`, tile] as const)),
    issuedAt: 1_000
  });

describe("createPlannerAttackOdds", () => {
  it("takes an even fight against a plain garrison but not one against a Fort", () => {
    expect(oddsAgainst(garrison(), EVEN).isPoor(garrison())).toBe(false);
    const fort = garrison({ fort: { ownerId: "human-1", status: "active", variant: "FORT" } });
    expect(oddsAgainst(fort, EVEN).isPoor(fort)).toBe(true);
  });

  it("turns down a garrison whose owner alone has weapons factories, and counts it once", () => {
    const odds = oddsAgainst(garrison(), OUTGUNNED);
    expect(odds.isPoor(garrison())).toBe(true);
    odds.isPoor(garrison());
    expect(odds.poorTargetCount()).toBe(1);
  });

  it("never turns down an undefended frontier plot, which falls without a fight", () => {
    const frontier = garrison({ ownershipState: "FRONTIER" });
    expect(oddsAgainst(frontier, OUTGUNNED).isPoor(frontier)).toBe(false);
  });

  it("counts an active siege engine nearby, not one still being built", () => {
    const engine = (status: string): AutomationPlannerTile => ({ x: 11, y: 10, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", siegeBattery: { ownerId: "ai-1", status } });
    const bare = oddsAgainst(garrison(), EVEN).oddsOf(garrison())!;
    expect(oddsAgainst(garrison(), EVEN, [engine("active")]).oddsOf(garrison())!).toBeGreaterThan(bare);
    expect(oddsAgainst(garrison(), EVEN, [engine("under_construction")]).oddsOf(garrison())!).toBe(bare);
  });

  it("counts the old tier of a Fort being upgraded, which still defends", () => {
    const upgrading = garrison({ fort: { ownerId: "human-1", status: "under_construction", variant: "TITANIUM_BASTION", upgradingFrom: "FORT" } });
    const fort = garrison({ fort: { ownerId: "human-1", status: "active", variant: "FORT" } });
    expect(oddsAgainst(upgrading, EVEN).oddsOf(upgrading)).toBe(oddsAgainst(fort, EVEN).oddsOf(fort));
  });

  it("leaves alone what a struck flag turned down, frontier land a flag of regiments holds included", () => {
    const isPoor = (target: AutomationPlannerTile) =>
      createPlannerAttackOdds({
        playerId: "ai-1", ownedTiles: [], issuedAt: 1_000, poorOddsTargetKeys: new Set(["12,10"]),
        tilesByKey: new Map([["12,10", target]])
      }).isPoor(target);
    expect(isPoor(garrison())).toBe(true);
    // Ground that lost its defenders never reaches the worker's list (poor-odds-memory.test.ts).
    expect(isPoor(garrison({ ownershipState: "FRONTIER" }))).toBe(true);
  });

  it("holds nothing against a House whose strength was not exported", () => {
    const odds = oddsAgainst(garrison(), undefined);
    expect(odds.oddsOf(garrison())).toBeUndefined();
    expect(odds.isPoor(garrison())).toBe(false);
  });
});

describe("betterEnemySelection", () => {
  const pick = (x: number, score: number): FrontierSelection => ({ from: garrison({ x: 11 }), target: garrison({ x }), score });
  const poorAt12 = (tile: { x: number }) => tile.x === 12;

  it("prefers a fair fight over a richer tile the House would likely lose, in either order", () => {
    const poorFirst = betterEnemySelection(pick(13, 10), betterEnemySelection(pick(12, 500), undefined, poorAt12), poorAt12);
    const fairFirst = betterEnemySelection(pick(12, 500), betterEnemySelection(pick(13, 10), undefined, poorAt12), poorAt12);
    expect(poorFirst.target.x).toBe(13);
    expect(fairFirst.target.x).toBe(13);
  });

  it("keeps the poor one, marked, when it is all there is", () => {
    expect(betterEnemySelection(pick(12, 500), undefined, poorAt12)).toMatchObject({ poorOdds: true });
  });
});
