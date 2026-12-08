import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";

import { createRuntimeVisibilityCoverage } from "./runtime-visibility-coverage-factory.js";

describe("createRuntimeVisibilityCoverage", () => {
  it("wires landmark peek when the runtime passes its tiles", () => {
    const townTile = { x: 10, y: 10, town: { type: "MARKET" } } as unknown as DomainTileState;
    const tiles = new Map<string, DomainTileState>([["10,10", townTile]]);
    const players = new Map([["p1", { id: "p1", allies: new Set<string>() } as unknown as DomainPlayer]]);
    const coverage = createRuntimeVisibilityCoverage({
      players: () => players,
      summaryForPlayer: () => ({ territoryTileKeys: new Set(), frontierTileKeys: new Set() }),
      footprintTable: undefined,
      onFirstSeen: () => {},
      tiles: () => tiles
    });
    coverage.addTileVisionBonus("p1", 10, 11, 0);
    expect(coverage.isVisible("p1", "10,10")).toBe(true);
    expect(coverage.landmarkPeekStats()?.activePeeks).toBe(1);
  });
});
