import { describe, expect, it } from "vitest";
import { SIPHON_UNTIL_CANCELLED_ENDS_AT } from "@border-empires/shared";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { siphonDrainTowerTile, siphonTethersFor, tileIsSiphonDrained, type SiphonDrainPoint } from "./client-siphon-drain.js";

const parse = (key: string) => { const [x, y] = key.split(",").map(Number); return { x: x!, y: y! }; };
const world = { width: 100, height: 100 };

describe("Siphon drain rules", () => {
  it("treats a live stamp as drained and reads its caster tower", () => {
    const tile = { sabotage: { ownerId: "caster", endsAt: SIPHON_UNTIL_CANCELLED_ENDS_AT, outputMultiplier: 0, observatoryTileKey: "12,7" } };
    expect(tileIsSiphonDrained(tile, 1_000)).toBe(true);
    expect(siphonDrainTowerTile(tile)).toEqual({ x: 12, y: 7 });
    expect(tileIsSiphonDrained({ sabotage: { ownerId: "c", endsAt: 500, outputMultiplier: 0 } }, 1_000)).toBe(false);
    expect(siphonDrainTowerTile({ sabotage: { ownerId: "c", endsAt: 5_000, outputMultiplier: 0 } })).toBeUndefined();
  });

  it("draws ONE tether per siphon, from the drained tiles' centre to the tower", () => {
    const points: SiphonDrainPoint[] = [];
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) points.push({ towerKey: "20,10", wx: 10 + dx, wy: 10 + dy, sx: dx, sz: dy });
    points.push({ towerKey: "50,50", wx: 40, wy: 40, sx: 30, sz: 30 });
    const tethers = siphonTethersFor(points, parse, toroidDelta, world);
    expect(tethers).toHaveLength(2);
    expect(tethers[0]).toEqual({ towerKey: "20,10", fromX: 0, fromZ: 0, toX: 10, toZ: 0 });
    expect(tethers[1]).toEqual({ towerKey: "50,50", fromX: 30, fromZ: 30, toX: 40, toZ: 40 });
  });

  it("reaches a tower across the world's wrap seam and scales to 2D tile pixels", () => {
    const tethers = siphonTethersFor([{ towerKey: "1,50", wx: 98, wy: 50, sx: 100, sz: 200 }], parse, toroidDelta, world, 16);
    expect(tethers[0]).toMatchObject({ toX: 100 + 3 * 16, toZ: 200 });
  });
});
