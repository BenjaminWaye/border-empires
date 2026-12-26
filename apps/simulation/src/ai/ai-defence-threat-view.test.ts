import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";

import { defenceThreatFor } from "./ai-defence-threat.js";
import { hostileNeighboursForPlannerView } from "./ai-defence-threat-view.js";

const player = (id: string, manpower: number, allies: string[] = []) => ({ id, manpower, allies: new Set(allies), truces: new Set<string>() }) as unknown as DomainPlayer;

describe("hostileNeighboursForPlannerView", () => {
  it("lists bordering hostiles with their pool, skipping allies", () => {
    const tiles = new Map<string, DomainTileState>([
      ["5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "ai-1" } as DomainTileState],
      ["6,5", { x: 6, y: 5, terrain: "LAND", ownerId: "human-1" } as DomainTileState],
      ["4,5", { x: 4, y: 5, terrain: "LAND", ownerId: "ally-1" } as DomainTileState]
    ]);
    const ai = player("ai-1", 14, ["ally-1"]);
    const players = new Map([["ai-1", ai], ["human-1", player("human-1", 4_744)], ["ally-1", player("ally-1", 9_000)]]);
    expect(hostileNeighboursForPlannerView({ tiles, players, musterTilesByOwner: new Map() }, ai, { territoryTileKeys: ["5,5"] }, 0))
      .toEqual([{ playerId: "human-1", availableManpower: 4_744 }]);
  });

  it("adds a rival across a dock link, weighed as a target but not a border threat", () => {
    const land = (x: number, ownerId: string) => ({ x, y: 5, terrain: "LAND", ownerId }) as DomainTileState;
    const tiles = new Map([["5,5", land(5, "ai-1")], ["90,5", land(90, "human-1")], ["40,5", land(40, "human-2")], ["91,5", land(91, "human-3")]]);
    const ai = player("ai-1", 14);
    const players = new Map(["ai-1", "human-1", "human-2", "human-3"].map((id) => [id, id === "ai-1" ? ai : player(id, 900)] as const));
    const neighbours = hostileNeighboursForPlannerView(
      {
        tiles, players, musterTilesByOwner: new Map(),
        attackSideModifiers: () => ({ noWarIndustryDefenseVulnerabilityMult: 2 }),
        landingTileKeysByOriginDockKey: new Map([["5,5", ["90,5"]], ["40,5", ["91,5"]]])
      },
      ai, { territoryTileKeys: ["5,5"] }, 0
    );
    expect(neighbours).toEqual([{ playerId: "human-1", availableManpower: 900, overseas: true, attackModifiers: { noWarIndustryDefenseVulnerabilityMult: 2 } }]);
    expect(defenceThreatFor({ ownAvailableManpower: 14, hostileNeighbours: neighbours, recentAttackerIds: [] }).threatened).toBe(false);
  });
});
