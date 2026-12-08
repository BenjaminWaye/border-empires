import { describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

import { buildMusterTickContext, type MusterTickContextDeps } from "./runtime-muster-tick-context.js";

// Regression: an attack on any tile of an AFC site fights the centre, but
// muster flags priced the tile they aimed at. Once forts could stand on an AFC,
// a flag aimed at a footprint tile saw no fort, fired, and was refused.

const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", ...extra }) as DomainTileState;

describe("muster pricing on an AFC site", () => {
  it("prices a footprint tile at the AFC centre", () => {
    const centre = land(10, 10, { afc: { ownerId: "player-2" } } as Partial<DomainTileState>);
    const arm = land(11, 10);
    const tiles = new Map([["10,10", centre], ["11,10", arm]]);
    const requiredMusterForTarget = vi.fn(() => 7);
    const ctx = buildMusterTickContext({ state: { tiles, dockLanding: {} }, requiredMusterForTarget } as unknown as MusterTickContextDeps);
    ctx.requiredMusterForTarget(arm, "player-1");
    expect(requiredMusterForTarget).toHaveBeenCalledWith(centre, "player-1");
  });

  it("prices any other tile as itself", () => {
    const plain = land(30, 30);
    const tiles = new Map([["30,30", plain]]);
    const requiredMusterForTarget = vi.fn(() => 1);
    const ctx = buildMusterTickContext({ state: { tiles, dockLanding: {} }, requiredMusterForTarget } as unknown as MusterTickContextDeps);
    ctx.requiredMusterForTarget(plain, "player-1");
    expect(requiredMusterForTarget).toHaveBeenCalledWith(plain, "player-1");
  });
});
