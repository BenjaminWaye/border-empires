// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { combatWinChance } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { battleRowPlan, battleSideName, liveBattleBreakdown, liveBattleTarget, sheetClosedPlan, previewBreakdownNow } from "./client-hud-v2-battle-runtime.js";

type Input = Parameters<typeof liveBattleTarget>[0];
const state = (capture: Partial<NonNullable<ClientState["capture"]>> | undefined, tiles: Tile[] = []): Input => ({
  me: "me",
  detachedAttacksByCommandId: new Map(),
  tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])),
  capture: capture ? ({ startAt: 0, resolvesAt: 60_000, target: { x: 4, y: 5 }, ...capture } as NonNullable<ClientState["capture"]>) : undefined
});
const enemyTile = { x: 4, y: 5, ownerId: "elin" } as Tile;

describe("reopening the live battle from the tracker", () => {
  // Regression: the tracker said "Battle at" for a fight with a combat snapshot but no actionType, and pressing it only centred the map.
  it("treats any capture the tracker calls a battle as a live fight", () => {
    expect(liveBattleTarget(state({ combatSnapshot: { winChance: 0.6 } as never }, [enemyTile]))).toMatchObject({ x: 4, y: 5, tile: enemyTile });
    expect(liveBattleTarget(state({ actionType: "ATTACK" }, [enemyTile]))).toMatchObject({ x: 4, y: 5 });
  });

  it("still opens when the target tile is not loaded", () => {
    expect(liveBattleTarget(state({ actionType: "ATTACK" }))).toEqual({ x: 4, y: 5, tile: undefined });
  });

  // Regression (review): once the server locks an attack it leaves state.capture
  // (several attacks can resolve at once), so the tracker found no fight.
  it("finds an attack that has left the dispatch slot", () => {
    const input = state(undefined, [enemyTile]);
    input.detachedAttacksByCommandId.set("cmd-1", { targetX: 4, targetY: 5, startAt: Date.now(), resolvesAt: Date.now() + 15_000 });
    expect(liveBattleTarget(input)).toMatchObject({ x: 4, y: 5, tile: enemyTile });
  });

  it("does not open for an expansion, no capture, or a tile already yours", () => {
    expect(liveBattleTarget(state({ actionType: "EXPAND" }, [enemyTile]))).toBeUndefined();
    expect(liveBattleTarget(state(undefined))).toBeUndefined();
    expect(liveBattleTarget(state({ actionType: "ATTACK" }, [{ ...enemyTile, ownerId: "me" }]))).toBeUndefined();
  });
});

describe("each side's strength on a reopened battle", () => {
  const side = (effective: number) => ({ base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [{ label: "Fort", mult: 1.5 }], battleMult: 1.5, effective });
  // Odds the strengths give through the win-chance formula, as the server's preview and locked result report them.
  const odds = combatWinChance(30, 18);
  const snapshot = { winChance: odds, attackerEffective: 30, defenderEffective: 18, defenderOwnerId: "elin" };

  // Regression: reopening a live battle from the tracker left both side cards on "Reading the odds…" for the whole fight.
  it("uses the modifiers captured at launch", () => {
    const breakdown = { winChance: odds, attacker: side(30), defender: side(18) };
    expect(liveBattleBreakdown({ ...snapshot, breakdown })).toEqual(breakdown);
  });

  it("shows the snapshot's locked strengths over the launch preview's", () => {
    const breakdown = { winChance: odds, attacker: side(30), defender: side(18) };
    const locked = { ...snapshot, winChance: combatWinChance(41, 18), attackerEffective: 41, breakdown };
    expect(liveBattleBreakdown(locked)).toMatchObject({ winChance: combatWinChance(41, 18), attacker: { effective: 41, battle: [{ label: "Fort" }] }, defender: { effective: 18 } });
  });

  it("falls back to each side's effective strength", () => {
    expect(liveBattleBreakdown(snapshot)).toMatchObject({ winChance: odds, attacker: { effective: 30, battle: [] }, defender: { effective: 18 } });
  });

  it("is unknown without the attacker's strength, but an undefended target is a real 0", () => {
    expect(liveBattleBreakdown(undefined)).toBeUndefined();
    expect(liveBattleBreakdown({ ...snapshot, attackerEffective: 0 })).toBeUndefined();
    expect(liveBattleBreakdown({ ...snapshot, defenderEffective: 0 })).toMatchObject({ defender: { effective: 0 } });
  });
});

describe("pressing the tracker's battle row", () => {
  // Regression: with any other screen up the row only centred the map -- no zoom, no battle screen.
  it("clears another screen out of the way", () => {
    expect(battleRowPlan("chronicle", undefined, "4,5")).toBe("close");
    expect(battleRowPlan("town", undefined, "4,5")).toBe("close");
    expect(battleRowPlan(null, undefined, "4,5")).toBe("open");
  });

  it("keeps this fight's battle screen but replaces another fight's", () => {
    expect(battleRowPlan("battle", "4,5", "4,5")).toBe("keep");
    expect(battleRowPlan("battle", "9,9", "4,5")).toBe("close");
  });
});

describe("closing the effort sheet", () => {
  // Regression (first-15 r4, pt-warlord): after Confirm attack the screen stayed up, still showing the Confirm
  // button, and closed with no result; the win only reached the Chronicle. It now closes on the target tile,
  // where the result marker lands.
  it("closes on Confirm with the camera on the target", () => {
    expect(sheetClosedPlan("preview", true)).toBe("close-on-tile");
  });

  it("returns to the earlier view on Back, and ignores a fight already shown", () => {
    expect(sheetClosedPlan("preview", false)).toBe("close");
    expect(sheetClosedPlan("live", true)).toBe("ignore");
    expect(sheetClosedPlan(undefined, true)).toBe("ignore");
  });
});

describe("naming each side of the battle", () => {
  const state = { me: "me", meName: "Ada", leaderboard: { overall: [], byTiles: [], byIncome: [], byTechs: [] }, playerNames: new Map([["me", "Ada"], ["ai-2", "House Vell"]]) } as unknown as Parameters<typeof battleSideName>[0];
  it("names the Insurgents, who have no player name", () => {
    expect(battleSideName(state, "barbarian-1")).toBe("Insurgents");
  });
  it("names the Insurgents even when an older world stored another name for them", () => {
    const old = { ...state, playerNames: new Map([...state.playerNames, ["barbarian-1", "Barbarians"]]) };
    expect(battleSideName(old, "barbarian-1", "Defender")).toBe("Insurgents");
  });
  it("uses player names, else a generic Empire", () => {
    expect(battleSideName(state, "me")).toBe("Ada");
    expect(battleSideName(state, "ai-2")).toBe("House Vell");
    expect(battleSideName(state, "ai-9")).toBe("Empire");
    expect(battleSideName(state, "ai-9", "Defender")).toBe("Defender");
  });
});

describe("odds that land after the Assault screen opened", () => {
  // Regression (fast playtest run 10, pt-predator): both cards stayed on "Reading the odds…".
  it("reads them from the target's own menu view", () => {
    const combatBreakdown = { winChance: 1 } as never;
    const deps = { state: { tiles: new Map([["5,5", { x: 5, y: 5 }]]) }, actionFlow: { tileMenuViewForTile: () => ({ combatBreakdown }) } } as never;
    expect(previewBreakdownNow(deps, "5,5")).toBe(combatBreakdown);
    expect(previewBreakdownNow(deps, "6,6")).toBeUndefined();
  });
});
