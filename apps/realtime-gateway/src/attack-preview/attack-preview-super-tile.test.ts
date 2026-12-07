import { describe, expect, it } from "vitest";
import { attackPreviewResult } from "./attack-preview.js";

// Regression: the sim fights an attack on any tile of an AFC site at the AFC
// centre, but the preview read the tile aimed at. Once forts could stand on an
// AFC, attacking one of its footprint tiles previewed no fort.

const fortJson = JSON.stringify({ ownerId: "e", status: "active", variant: "FORT" });
const site = (centre: Record<string, unknown>) => [
  { x: 0, y: 0, terrain: "LAND", ownerId: "p", ownershipState: "SETTLED" },
  { x: 2, y: 0, terrain: "LAND", ownerId: "e", ownershipState: "SETTLED", ...centre },
  { x: 1, y: 0, terrain: "LAND", ownerId: "e", ownershipState: "SETTLED" }
];
const message = { fromX: 0, fromY: 0, toX: 1, toY: 0 };

describe("attack preview on an AFC site", () => {
  it("previews the fort on the AFC for an attack aimed at a footprint tile", async () => {
    const fortified = await attackPreviewResult("p", site({ afcJson: "{}", fortJson }), undefined, message, [], []);
    const bare = await attackPreviewResult("p", site({ afcJson: "{}" }), undefined, message, [], []);
    expect(fortified.valid).not.toBe(false);
    expect(fortified.requiredMuster as number).toBeGreaterThan(bare.requiredMuster as number);
    expect(fortified.winChance as number).toBeLessThan(bare.winChance as number);
  });

  it("ignores a fort two tiles away when there is no AFC between", async () => {
    const withFort = await attackPreviewResult("p", site({ fortJson }), undefined, message, [], []);
    const without = await attackPreviewResult("p", site({}), undefined, message, [], []);
    expect(withFort.requiredMuster).toBe(without.requiredMuster);
  });
});
