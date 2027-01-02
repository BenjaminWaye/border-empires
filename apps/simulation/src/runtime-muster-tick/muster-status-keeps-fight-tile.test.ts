import type { DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it, vi } from "vitest";
import { syncMusterStatus } from "./muster-auto-fire-shared.js";

// Six-player playtest 2026-12-29: three players read "Fighting nearby" on a flag that was only claiming its way, because
// the cooldown between two steps dropped the tile the running step was on.
describe("a flag's status while an action runs", () => {
  const sync = (tile: DomainTileState, patch: Parameters<typeof syncMusterStatus>[5]): DomainTileState => {
    let next = tile;
    syncMusterStatus({ replaceTileState: (_key, updated) => { next = updated; }, emitEvent: vi.fn(), tileDeltaFromState: (t) => t }, tile, "0,0", "me", 0, patch);
    return next;
  };
  const flag = { x: 0, y: 0, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 100, mode: "MARCH", updatedAt: 0 } } as unknown as DomainTileState;

  it("keeps naming the tile through a cooldown, and forgets it once nothing runs", () => {
    const fired = sync(flag, { inFlight: true, inFlightCount: 1, nextActionAt: undefined, fightX: 1, fightY: 2 });
    const cooling = sync(fired, { inFlight: true, inFlightCount: 1, nextActionAt: 3_000 });
    expect(cooling.muster).toMatchObject({ inFlight: true, nextActionAt: 3_000, fightX: 1, fightY: 2 });
    const idle = sync(cooling, { inFlight: false, nextActionAt: 5_000 });
    expect(idle.muster?.fightX).toBeUndefined();
    expect(idle.muster?.fightY).toBeUndefined();
  });
});
