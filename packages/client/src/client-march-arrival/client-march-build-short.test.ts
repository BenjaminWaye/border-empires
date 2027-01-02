import { beforeEach, describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { buildPlaceHtml } from "../client-hud-v2/client-hud-v2-build-list.js";
import { marchShortAfterBuild, resetMarchBuildShortForTest } from "./client-march-build-short.js";

const world = (manpower: number, mode: "MARCH" | "HOLD" = "MARCH") => {
  const tiles = new Map<string, Tile>();
  for (let x = 1; x <= 20; x += 1) tiles.set(`${x},5`, { x, y: 5, terrain: "LAND" } as Tile);
  tiles.set("1,5", { x: 1, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 200, mode, targetX: 17, targetY: 5 } } as unknown as Tile);
  return { me: "me", tiles, manpower, dockPairs: [], activeAetherBridges: [] } as unknown as Parameters<typeof marchShortAfterBuild>[0];
};
const short = (manpower: number, cost: string | undefined, mode?: "MARCH" | "HOLD"): string => {
  resetMarchBuildShortForTest();
  return marchShortAfterBuild(world(manpower, mode), cost, 0);
};

// Six-player playtest round 18 (pt-warlord): a 600 manpower Manufactory stopped the march 16 tiles from its rival.
describe("a building bought while an army marches", () => {
  beforeEach(resetMarchBuildShortForTest);

  it("says how much manpower it leaves the march short of: 16 empty tiles at 10 each", () => {
    expect(short(700, "600 manpower • 10m build")).toBe("Leaves your march 60 MP short");
    expect(short(1_200, "1,200 manpower")).toBe("Leaves your march 160 MP short");
  });

  it("says nothing when the pool covers both, nothing marches, or no manpower is paid", () => {
    expect(short(760, "600 manpower")).toBe("");
    expect(short(700, "600 manpower", "HOLD")).toBe("");
    expect(short(10, "40 coin")).toBe("");
    expect(short(10, undefined)).toBe("");
  });

  it("stands at the Place button of the picked building", () => {
    const building = { id: "build_market", label: "Manufactory", cost: "600 manpower" } as unknown as Parameters<typeof buildPlaceHtml>[0]["buildings"][number];
    const html = (note: string): string => buildPlaceHtml({ buildings: [building], selection: building.id, targetKey: "1,5", placeLabel: "Place", marchShort: () => note });
    expect(html("Leaves your march 60 MP short")).toContain('<span class="v2t-place-march">Leaves your march 60 MP short</span>');
    expect(html("")).not.toContain("v2t-place-march");
  });
});
