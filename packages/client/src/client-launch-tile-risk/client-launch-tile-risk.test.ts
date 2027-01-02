// Regression (first-15 round 2): an attack beaten back cost the tile it was launched from and nothing warned the
// player beforehand -- not the tile panel, not the attack sheets, not the March To sheet.
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { attackPreviewBreakdownForTarget } from "../client-queue-logic/client-attack-preview-logic.js";
import { tileFactsFor } from "../client-hud-v2/client-hud-v2-tile-facts.js";
import { marchSheetNote } from "../client-arrow-gesture-confirm-sheet.js";
import type { Tile } from "../client-types.js";
import { MARCH_LAUNCH_TILE_RISK, launchTileHeldByFort, launchTileRiskNote } from "./client-launch-tile-risk.js";

const origin = { x: 556, y: 302, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
const dock = { x: 557, y: 303, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile;
const side = { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective: 10 };

describe("launch tile risk", () => {
  it("warns for a fight that can fail, and names the tile", () => {
    expect(launchTileRiskNote("me", origin, dock, 0.37)).toBe("If beaten back, you lose (556, 302) · a fort there prevents it");
    // Odds still loading: warn rather than stay silent.
    expect(launchTileRiskNote("me", origin, dock, undefined)).toContain("(556, 302)");
  });

  // Owner 2026-12-27: regiments left on the flag hold its tile; before, one lost attack took the flag and all of them.
  it("says the launch tile goes only when the regiments on your flag there all fall", () => {
    const flagTile = { ...origin, muster: { ownerId: "me", amount: 300, mode: "HOLD", updatedAt: 0, regiments: [{ id: "a", homeX: 0, homeY: 0, size: 100 }, { id: "b", homeX: 0, homeY: 0, size: 100 }, { id: "c", homeX: 0, homeY: 0, size: 100 }] } } as Tile;
    expect(launchTileRiskNote("me", flagTile, dock, 0.6)).toBe("If all 3 regiments there fall, you lose (556, 302) and your flag there · a fort there prevents it");
    expect(launchTileRiskNote("me", { ...flagTile, ownerId: "ally" } as Tile, dock, 0.6)).toContain("your ally loses (556, 302) and your flag there");
    expect(launchTileRiskNote("me", { ...origin, muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: 0 } } as Tile, dock, 0.6)).toBe("If beaten back, you lose (556, 302) and your flag there · a fort there prevents it");
  });

  // Playtest: a player lost an Ancillary Depot to a warning that gave only the tile.
  it("names the town, AFC or building that goes with the tile, as the march sheet does", () => {
    const on = (extra: object): string => launchTileRiskNote("me", { ...origin, ...extra } as Tile, dock, 0.37);
    expect(on({ economicStructure: { ownerId: "me", type: "ANCILLARY_DEPOT", status: "active" } })).toBe("If beaten back, you lose Ancillary Depot (556, 302) · a fort there prevents it");
    expect(on({ town: { name: "Varn" } })).toContain("you lose Varn (556, 302)");
    expect(on({ afc: { ownerId: "me", status: "active" } })).toContain("you lose your AFC (556, 302)");
    expect(on({ ownerId: "ally", afc: { ownerId: "ally", status: "active" } })).toContain("your ally loses their AFC (556, 302) and your flag there");
  });

  it("stays quiet for a certain win, a neutral target, or a launch tile a fort holds", () => {
    expect(launchTileRiskNote("me", origin, dock, 1)).toBe("");
    expect(launchTileRiskNote("me", origin, {}, 0.5)).toBe("");
    const forted = { ...origin, fort: { ownerId: "me", status: "active" } } as Tile;
    expect(launchTileHeldByFort(forted, Date.now())).toBe(true);
    expect(launchTileRiskNote("me", forted, dock, 0.37)).toBe("");
    // A disabled fort doesn't hold it (the sim checks disabledUntil too).
    const disabled = { ...origin, fort: { ownerId: "me", status: "active", disabledUntil: Date.now() + 60_000 } } as Tile;
    expect(launchTileRiskNote("me", disabled, dock, 0.37)).not.toBe("");
  });

  it("puts the risk in the tile panel next to the odds", () => {
    const state = createInitialState();
    state.me = "me";
    state.attackPreviewCacheByKey.set("556,302->557,303", { fromKey: "556,302", toKey: "557,303", valid: true, winChance: 0.37, attacker: side, defender: side, receivedAt: Date.now() });
    const breakdown = attackPreviewBreakdownForTarget(state, dock, { keyFor: (x, y) => `${x},${y}`, pickOriginForTarget: () => origin });
    expect(breakdown?.launchTileAtRisk).toEqual({ x: 556, y: 302 });
    const facts = tileFactsFor(dock, { combatBreakdown: breakdown, overviewLines: [] }, "me");
    expect(facts.slice(0, 2)).toEqual([
      { label: "Odds", value: "37%", tone: "warn" },
      { label: "Risk", value: "Lose (556, 302) if beaten back", tone: "warn" }
    ]);
  });

  it("says the ally loses the tile when the attack launches from my flag on their land", () => {
    const state = createInitialState();
    state.me = "me";
    const allyTile = { ...origin, ownerId: "ally", ownershipState: "SETTLED", muster: { ownerId: "me", mode: "HOLD", amount: 100, updatedAt: 0 } } as unknown as Tile;
    state.attackPreviewCacheByKey.set("556,302->557,303", { fromKey: "556,302", toKey: "557,303", valid: true, winChance: 0.37, attacker: side, defender: side, receivedAt: Date.now() });
    const breakdown = attackPreviewBreakdownForTarget(state, dock, { keyFor: (x, y) => `${x},${y}`, pickOriginForTarget: () => allyTile });
    expect(breakdown?.launchTileAtRisk).toEqual({ x: 556, y: 302, allied: true });
    expect(tileFactsFor(dock, { combatBreakdown: breakdown, overviewLines: [] }, "me")[1]).toEqual({ label: "Risk", value: "Ally loses (556, 302) if beaten back", tone: "warn" });
  });

  it("tells the March To sheet that the flag fills first and that failed fights cost their launch tile", () => {
    const state = createInitialState();
    state.me = "me";
    state.manpower = 2_000;
    state.tiles.set("346,306", { x: 346, y: 306, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", muster: { ownerId: "me", mode: "HOLD", amount: 112, setAt: 0, ratePerMin: 180 } } as unknown as Tile);
    state.tiles.set("350,306", dock);
    const keyFor = (x: number, y: number): string => `${x},${y}`;
    expect(marchSheetNote(state, { x: 346, y: 306 }, { x: 350, y: 306 }, keyFor, 765, 0.83)).toBe(`⚠ ${MARCH_LAUNCH_TILE_RISK}\nFlag fills in ~4m · can be attacked while filling · Camp taken: +10 coin`);
    // Enough staged and a certain win: only what it pays.
    expect(marchSheetNote(state, { x: 346, y: 306 }, { x: 350, y: 306 }, keyFor, 100, 1)).toBe("Camp taken: +10 coin");
  });
});
