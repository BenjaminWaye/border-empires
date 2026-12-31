import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH, groundSuits, setWorldSeed, terrainAt, visualLandBiomeAt } from "@border-empires/shared";
import { buildWorldLayers } from "./world-layers.js";

describe("world layers", () => {
  it("encodes the seed's terrain and biomes one byte per tile, bright plains from v9", () => {
    const payload = buildWorldLayers({ seed: 22, mapStyle: "continents", worldgenVersion: 14 });
    const raw = gunzipSync(Buffer.from(payload.data, "base64"));
    const size = WORLD_WIDTH * WORLD_HEIGHT;
    expect(raw.length).toBe(size * 5);
    setWorldSeed(22, "continents", 14);
    const codes = { SEA: 0, LAND: 1, MOUNTAIN: 2, COASTAL_SEA: 3 } as const;
    let plains = 0;
    const site = gunzipSync(Buffer.from(payload.siteGround, "base64"));
    expect(site.length).toBe(size);
    for (let index = 0; index < size; index += 997) {
      const x = index % WORLD_WIDTH;
      const y = Math.floor(index / WORLD_WIDTH);
      const kind = terrainAt(x, y);
      expect(raw[index]).toBe(codes[kind]);
      const suits = (ground: "ore" | "shore" | "green"): boolean => kind === "LAND" && groundSuits(ground, x, y, () => undefined);
      expect(site[index]).toBe((suits("ore") ? 1 : 0) + (suits("shore") ? 2 : 0) + (suits("green") ? 4 : 0));
      if (kind !== "LAND") expect(raw[size + index]).toBe(255);
      else if (visualLandBiomeAt(x, y) === "PLAINS") {
        plains += 1;
        expect(raw[size + index]).toBe(9);
      }
    }
    expect(plains).toBeGreaterThan(0);
    expect(payload.rivers.length).toBeGreaterThan(0);
  }, 30_000);
});
