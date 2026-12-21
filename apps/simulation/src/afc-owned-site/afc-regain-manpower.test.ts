import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { applyTileToPlayerSummary, createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";
import { playerManpowerCap, refreshManpowerOnlyForPlayer, type RuntimeManpowerEconomyContext } from "../runtime/runtime-manpower-economy.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";
import { applySummaryThenAfcRegain, settleManpowerBeforeTileWrite } from "./afc-regain-manpower.js";

const setup = (startingTiles: DomainTileState[] = []) => {
  const summary = createEmptyPlayerRuntimeSummary();
  for (const tile of startingTiles) applyTileToPlayerSummary(summary, `${tile.x},${tile.y}`, tile);
  const player = buildPlayer("p", { manpower: 100, landingReserveGranted: true });
  const ctx: RuntimeManpowerEconomyContext = {
    players: new Map([["p", player]]), now: () => 1000, summaryForPlayer: () => summary,
    cachedManpowerStructureBonusForPlayer: () => ({ ancillaryDepotCount: 0, reserveLatticeNetworkAncillaryDepotCount: 0, neuralWorksNetworkAncillaryFactoryCount: 0, ancillaryFactoryCount: 0, censusDirectorateManpowerBuildingCount: 0 }),
    wonderCacheByPlayer: new Map(), getAbilityCooldownUntil: () => 0, applyEconomyAccrual: () => undefined
  };
  refreshManpowerOnlyForPlayer(ctx, player, 1000);
  player.manpower = 100;
  // The runtime's order: settle before the write, update the summary, then move the snapshot.
  const write = (tile: DomainTileState): void =>
    applySummaryThenAfcRegain(settleManpowerBeforeTileWrite(ctx, undefined, tile), () => applyTileToPlayerSummary(summary, `${tile.x},${tile.y}`, tile));
  const settle = (): void => refreshManpowerOnlyForPlayer(ctx, player, 1000);
  return { player, write, settle, cap: () => playerManpowerCap(ctx, player) };
};
const afcTile = (x: number): DomainTileState => ({ x, y: 1, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", afc: { ownerId: "p", status: "active" } });
const townTile = (x: number): DomainTileState => ({ x, y: 1, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] });

describe("settleManpowerBeforeTileWrite: AFC regain", () => {
  it("moves the cap snapshot with an AFC regain, so the next settle adds nothing to the pool", () => {
    const f = setup();
    // Losing the last AFC keeps the pool above the lower cap as overflow (recordAfcLoss).
    f.player.waystationManpowerOverflow = Math.max(0, f.player.manpower - f.cap());
    const capBefore = f.cap();
    f.write(afcTile(1));
    // The snapshot is the new cap exactly (never above it), so the next settle adds nothing.
    expect(f.cap()).toBeGreaterThan(capBefore);
    expect(f.player.manpowerCapSnapshot).toBe(f.cap());
    f.settle();
    expect(f.player.manpower).toBe(100);
  });

  it("leaves a town's cap increase to fill the pool, as before", () => {
    const f = setup([afcTile(1)]);
    const snapshot = f.player.manpowerCapSnapshot;
    f.write(townTile(3));
    expect(f.player.manpowerCapSnapshot).toBe(snapshot);
    f.settle();
    expect(f.player.manpower).toBeGreaterThan(100);
  });

  it("ignores a second AFC (the baseline counts once per House)", () => {
    const f = setup([afcTile(1)]);
    const snapshot = f.player.manpowerCapSnapshot;
    f.write(afcTile(5));
    expect(f.player.manpowerCapSnapshot).toBe(snapshot);
  });

  // Review of #3363: these ran on a House that already had an AFC, so they never reached the tile test.
  it("ignores a FRONTIER AFC and a rival's AFC on a House with no AFC", () => {
    const f = setup();
    const snapshot = f.player.manpowerCapSnapshot;
    f.write({ ...afcTile(9), ownershipState: "FRONTIER" });
    f.write({ ...afcTile(12), afc: { ownerId: "e", status: "active" } });
    expect(f.player.manpowerCapSnapshot).toBe(snapshot);
  });
});
