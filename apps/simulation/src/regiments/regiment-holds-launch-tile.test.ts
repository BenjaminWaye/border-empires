import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { launchTileHeldByRegiments } from "./regiment-holds-launch-tile.js";

const regiment = (id: string, size = 100) => ({ id, homeX: 0, homeY: 0, size });
const flagTile = (regiments: ReturnType<typeof regiment>[], ownerId = "player-1"): DomainTileState =>
  ({ x: 5, y: 5, terrain: "LAND", ownerId, ownershipState: "FRONTIER", muster: { ownerId: "player-1", amount: regiments.reduce((sum, r) => sum + r.size, 0), mode: "ADVANCE", updatedAt: 0, regiments } }) as DomainTileState;

describe("regiments hold the tile a failed attack launched from", () => {
  it("holds while a regiment is left after the attack's losses, on an ally's land too", () => {
    expect(launchTileHeldByRegiments(flagTile([regiment("a"), regiment("b")]), { playerId: "player-1", loss: 150, committed: 200 })).toBe(true);
    expect(launchTileHeldByRegiments(flagTile([regiment("a"), regiment("b")]), { playerId: "player-1", loss: 100, committed: 100 })).toBe(true);
    expect(launchTileHeldByRegiments(flagTile([regiment("a")], "ally"), { playerId: "player-1", loss: 40, committed: 100 })).toBe(true);
  });

  it("falls when the last regiment falls, with no regiments, and under another House's flag", () => {
    expect(launchTileHeldByRegiments(flagTile([regiment("a"), regiment("b")]), { playerId: "player-1", loss: 200, committed: 200 })).toBe(false);
    expect(launchTileHeldByRegiments(flagTile([]), { playerId: "player-1", loss: 10, committed: 60 })).toBe(false);
    expect(launchTileHeldByRegiments(flagTile([regiment("a")]), { playerId: "player-2", loss: 10, committed: 60 })).toBe(false);
  });

  it("leaves the flag's regiments out of a loss another flag paid", () => {
    expect(launchTileHeldByRegiments(flagTile([regiment("a")]), { playerId: "player-1", musterSourceKey: "9,9", loss: 300, committed: 300 })).toBe(true);
  });
});
