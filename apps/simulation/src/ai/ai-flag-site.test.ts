import { WORLD_WIDTH } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { countAiFlagSite, renderAiRegimentsPrometheusLines, resetAiRegimentsMetricsForTest } from "../metrics/metrics-ai-regiments.js";
import { aiFlagServesFront, chooseAiFlagSite } from "./ai-flag-site.js";
import { parsePlannerMuster } from "./ai-tactical-tile.js";

type Tile = { x: number; y: number; terrain: string; ownerId?: string; ownershipState?: string; muster?: { mode?: string } };

/** One character a tile: S garrisoned, F frontier, E enemy, "." unclaimed, "#" mountain. The top left is (x0, 0). */
const board = (rows: string[], x0 = 100): Map<string, Tile> => {
  const tiles = new Map<string, Tile>();
  rows.forEach((row, y) => [...row].forEach((c, i) => {
    const x = (x0 + i) % WORLD_WIDTH;
    const owned = c === "S" || c === "F" ? { ownerId: "ai-1", ownershipState: c === "S" ? "SETTLED" : "FRONTIER" } : c === "E" ? { ownerId: "human-1", ownershipState: "SETTLED" } : {};
    tiles.set(`${x},${y}`, { x, y, terrain: c === "#" ? "MOUNTAIN" : "LAND", ...owned });
  }));
  return tiles;
};
const site = (tiles: Map<string, Tile>, from: string, flagKeys?: ReadonlySet<string>) => chooseAiFlagSite({ playerId: "ai-1", from: tiles.get(from)!, tiles, flagKeys });

afterEach(() => resetAiRegimentsMetricsForTest());

describe("chooseAiFlagSite", () => {
  it("stands 3 tiles from the enemy, no further back than it must", () => {
    expect(site(board(["SSSSSE"]), "104,0")).toEqual({ x: 102, y: 0, site: "behind" });
  });

  it("prefers garrisoned land, even a step nearer the enemy", () => {
    expect(site(board(["FFFSFE"]), "104,0")).toEqual({ x: 103, y: 0, site: "behind" });
  });

  it("stands on frontier land behind the border when no garrisoned land is", () => {
    expect(site(board(["FFFFSE"]), "104,0")).toEqual({ x: 102, y: 0, site: "behind" });
  });

  it("falls back to the launch tile when everything behind it touches the enemy or is cut off", () => {
    expect(site(board(["ESE"]), "101,0")).toEqual({ x: 101, y: 0, site: "border" });
    expect(site(board(["SSS#SE"]), "104,0")).toEqual({ x: 104, y: 0, site: "border" });
  });

  it("measures from every enemy tile, not only the one it attacks", () => {
    // Straight back (100,0) touches another enemy tile.
    expect(site(board(["SSSE", "ES..", "SS.."]), "102,0").site).toBe("border");
  });

  it("works across the map's edge", () => {
    expect(site(board(["SSSSSE"], WORLD_WIDTH - 3), "1,0")).toEqual({ x: WORLD_WIDTH - 1, y: 0, site: "behind" });
  });

  it("skips a tile that already holds a flag of its own", () => {
    expect(site(board(["SSSSSE"]), "104,0", new Set(["102,0"]))).toEqual({ x: 101, y: 0, site: "behind" });
  });
});

describe("aiFlagServesFront", () => {
  const serves = (key: string, mode: string | undefined, rows = ["SSSSSSE"]) => {
    const tiles = board(rows);
    if (mode) tiles.get(key)!.muster = { mode };
    return aiFlagServesFront({ playerId: "ai-1", from: tiles.get("105,0")!, tiles, flagKeys: new Set([key]) });
  };

  it("counts an attacking flag within 3 connected steps, and none farther or cut off", () => {
    expect(serves("102,0", "ADVANCE")).toBe(true);
    expect(serves("101,0", "ADVANCE")).toBe(false);
    expect(serves("103,0", "ADVANCE", ["SSSS#SE"])).toBe(false);
  });

  it("ignores a HOLD flag, which never attacks a rival", () => {
    expect(serves("103,0", "HOLD")).toBe(false);
  });
});

it("carries a flag's mode in the planner's tile view", () => {
  expect(parsePlannerMuster(JSON.stringify({ ownerId: "ai-1", amount: 5, mode: "HOLD" }))).toEqual({ ownerId: "ai-1", amount: 5, mode: "HOLD" });
});

it("counts where flags went", () => {
  countAiFlagSite("behind");
  expect(renderAiRegimentsPrometheusLines()).toContain('sim_ai_flag_site_total{site="behind"} 1');
  expect(renderAiRegimentsPrometheusLines()).toContain('sim_ai_flag_site_total{site="border"} 0');
});
