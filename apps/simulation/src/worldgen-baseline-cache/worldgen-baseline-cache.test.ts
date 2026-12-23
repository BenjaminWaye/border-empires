import { describe, expect, it } from "vitest";

import { parseStoredWorldgenBaseline } from "./worldgen-baseline-cache.js";

describe("parseStoredWorldgenBaseline", () => {
  // Regression (watchtower removal, 2026-12-23): a season generated while
  // world-generated Watchtower sites existed has them in its persisted
  // baseline row. Reading it back drops them, so the baseline handed to the
  // runtime and to every later snapshot expansion never carries the retired
  // field. (Hydration's field whitelist already kept them off live tiles; this
  // pins the stored baseline itself.)
  it("drops retired watchtower sites from a baseline persisted before their removal", () => {
    const logged: unknown[] = [];
    const stored = [
      { x: 0, y: 0, terrain: "LAND", watchtower: { activated: false } },
      { x: 1, y: 0, terrain: "LAND", waystation: { activated: false } }
    ];

    const tiles = parseStoredWorldgenBaseline(JSON.stringify(stored), "seasonal-default:42:continents", { info: (...args: unknown[]) => { logged.push(args); } });

    expect(tiles).toEqual([
      { x: 0, y: 0, terrain: "LAND" },
      { x: 1, y: 0, terrain: "LAND", waystation: { activated: false } }
    ]);
    expect(logged).toHaveLength(1);
  });
});
