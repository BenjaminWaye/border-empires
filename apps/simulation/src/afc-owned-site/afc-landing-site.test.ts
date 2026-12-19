import { expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { CombatLockIndex } from "../combat-lock-index/combat-lock-index.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";
import { afcLandingSite } from "./afc-recovery.js";

const tiles = (): Map<string, DomainTileState> => {
  const map = new Map<string, DomainTileState>();
  for (let x = 8; x <= 12; x++) for (let y = 8; y <= 12; y++) map.set(`${x},${y}`, { x, y, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED" });
  map.set("11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "r", ownershipState: "SETTLED", economicStructure: { ownerId: "r", type: "RELAY_BEACON", status: "active" } });
  return map;
};
const context = (shielded: boolean) => ({
  tiles: tiles(), now: () => 1_000, locksByTile: new CombatLockIndex(), players: new Map([["p", buildPlayer("p")]]),
  isTileShieldedByAegisLock: (_actorId: string, x: number, y: number) => shielded && x === 11 && y === 10
});

// Review of #3348: a rival's Aegis Lock stops attacks on its ground, so it stops an AFC landing strike there too.
it("refuses to strike ground a rival's Aegis Lock shields, and strikes it otherwise", () => {
  expect(afcLandingSite(context(true), "p", 10, 10)).toEqual({ problem: "A rival's Aegis Lock shields part of the 3×3 landing zone" });
  const open = afcLandingSite(context(false), "p", 10, 10);
  expect("plan" in open && open.plan.seize).toEqual([{ x: 11, y: 10, ownerId: "r" }]);
});

it("names the reason a site can't take an AFC", () => {
  const ctx = context(false);
  expect(afcLandingSite(ctx, "p", 11, 10)).toEqual({ problem: "An AFC needs land you own" });
  ctx.tiles.set("10,10", { ...ctx.tiles.get("10,10")!, ownershipState: "FRONTIER", captureHoldUntil: 5_000 });
  expect(afcLandingSite(ctx, "p", 10, 10)).toEqual({ problem: "That land is still in a capture hold" });
});
