import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { applyTileToPlayerSummary, createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";
import { refreshManpowerOnlyForPlayer, type RuntimeManpowerEconomyContext } from "../runtime/runtime-manpower-economy.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";
import { withAfcRegainManpowerHold } from "./afc-regain-manpower.js";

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
  const write = (tile: DomainTileState): void =>
    withAfcRegainManpowerHold(() => ctx, undefined, tile, () => applyTileToPlayerSummary(summary, `${tile.x},${tile.y}`, tile));
  const settle = (): void => refreshManpowerOnlyForPlayer(ctx, player, 1000);
  return { player, write, settle };
};
const afcTile = (x: number): DomainTileState => ({ x, y: 1, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", afc: { ownerId: "p", status: "active" } });
const townTile = (x: number): DomainTileState => ({ x, y: 1, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"] });

describe("withAfcRegainManpowerHold", () => {
  it("moves the cap snapshot with an AFC regain, so the next settle adds nothing to the pool", () => {
    const f = setup();
    f.write(afcTile(1));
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

  it("ignores a second AFC, a FRONTIER AFC and a rival's AFC (none of them changes this House's AFC baseline)", () => {
    const f = setup([afcTile(1)]);
    const snapshot = f.player.manpowerCapSnapshot;
    f.write(afcTile(5));
    f.write({ ...afcTile(9), ownershipState: "FRONTIER" });
    f.write({ ...afcTile(12), afc: { ownerId: "e", status: "active" } });
    expect(f.player.manpowerCapSnapshot).toBe(snapshot);
  });
});
