import { describe, expect, it } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH, isPolarRow } from "@border-empires/shared";

import { generateSeasonWorld } from "./season-worldgen.js";
import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";

const countSignificantIslands = (tiles: RecoveredSimulationState["tiles"], minTiles: number): number => {
  const tileByKey = new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));
  const seen = new Set<string>();
  let significantIslands = 0;

  for (let y = 0; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      const startKey = `${x},${y}`;
      if (seen.has(startKey)) continue;
      if (tileByKey.get(startKey)?.terrain !== "LAND") continue;

      const queue: Array<{ x: number; y: number }> = [{ x, y }];
      seen.add(startKey);
      let size = 0;
      for (let index = 0; index < queue.length; index += 1) {
        const current = queue[index]!;
        size += 1;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = (current.x + dx + WORLD_WIDTH) % WORLD_WIDTH;
            const ny = (current.y + dy + WORLD_HEIGHT) % WORLD_HEIGHT;
            const nextKey = `${nx},${ny}`;
            if (seen.has(nextKey)) continue;
            if (tileByKey.get(nextKey)?.terrain !== "LAND") continue;
            seen.add(nextKey);
            queue.push({ x: nx, y: ny });
          }
        }
      }
      if (size >= minTiles) significantIslands += 1;
    }
  }

  return significantIslands;
};

describe("season worldgen", () => {
  it("builds a 20-ai seasonal world without pre-seeded human empires", async () => {
    const generated = await generateSeasonWorld("seasonal-default", 12345, { mapStyle: "islands" });

    const towns = generated.initialState.tiles.filter((tile) => tile.town);
    const aiOwnedTiles = generated.initialState.tiles.filter((tile) => tile.ownerId?.startsWith("ai-"));
    const humanOwnedTiles = generated.initialState.tiles.filter((tile) => tile.ownerId?.startsWith("player-"));
    const aiPlayers = generated.initialState.players.filter((player) => player.id.startsWith("ai-"));
    const aiNames = aiPlayers.map((player) => player.name);

    expect(generated.worldSeed).toBeGreaterThan(0);
    expect(generated.initialState.tiles.length).toBeGreaterThan(20_000);
    expect(towns.length).toBeGreaterThan(50);
    expect(aiPlayers).toHaveLength(20);
    expect(aiOwnedTiles.length).toBeGreaterThanOrEqual(20);
    expect(humanOwnedTiles).toHaveLength(0);
    expect(aiNames).toContain("House Emberwick");
    expect(aiNames).toContain("House Fennimore");
    expect(aiNames.every((name) => typeof name === "string" && !name.startsWith("ai-"))).toBe(true);
    // buildIslands() scatters a handful of large island seeds plus ~50 small
    // ones (worldgen.ts); some fragment into multiple disconnected landmasses
    // from the coastline wobble, some merge into each other now that islands
    // carry more land (lower sea/coastal thresholds for the "islands" style —
    // see baseTerrainCodeAt), and some fall below the 20-tile significance
    // floor. Sampled across several seeds the real generator lands in the
    // 15-35 range post-tuning (fewer, bigger landmasses than before, which is
    // the intended effect of leaving room for a big island).
    expect(countSignificantIslands(generated.initialState.tiles, 20)).toBeGreaterThanOrEqual(10);
    expect(countSignificantIslands(generated.initialState.tiles, 20)).toBeLessThanOrEqual(40);
    expect(generated.initialState.docks?.length ?? 0).toBeGreaterThan(10);
    expect(generated.initialState.players).toContainEqual(
      expect.objectContaining({
        id: "barbarian-1",
        name: "Insurgents"
      })
    );

    const barbarianTiles = generated.initialState.tiles.filter((tile) => tile.ownerId === "barbarian-1");
    // One patrol is posted ~20 tiles out from each of the 50 predetermined
    // start sites; those spend the 30-tile seed budget first, so a full
    // roster seeds no random tiles. Each becomes a one-tile Planetary Defense
    // camp at boot (camps are capped at MAX_PLANETARY_DEFENSE_CAMPS).
    const roster = generated.initialState.fairSpawnSites ?? [];
    expect(roster).toHaveLength(50);
    // No start on a polar snowfield (worldgen v14).
    expect(roster.filter((site) => isPolarRow(site.y, WORLD_HEIGHT))).toEqual([]);
    // Nor towns or deposits: the polar snowfield is as bare as the mountain band it replaced.
    expect(generated.initialState.tiles.filter((tile) => isPolarRow(tile.y, WORLD_HEIGHT) && (tile.town || tile.resource)).length).toBe(0);
    const ringDistance = (site: { x: number; y: number }, tile: { x: number; y: number }): number => {
      const dx = Math.abs(site.x - tile.x);
      const dy = Math.abs(site.y - tile.y);
      return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
    };
    // Every site gets a patrol, islands included: 50 patrols, so no random
    // tiles (patrols spend the 30-tile budget first). Each patrol is normally
    // 12+ from every site; crowded or remote-island sites fall back to 10+.
    // Never closer than 10: live spawning rejects a site with settled land
    // (barbarians included) within 10.
    // 50 on this seed; allow a remote-island miss or two from unrelated worldgen tweaks.
    expect(barbarianTiles.length).toBeGreaterThanOrEqual(48);
    expect(barbarianTiles.length).toBeLessThanOrEqual(50);
    for (const site of roster) {
      expect(barbarianTiles.every((tile) => ringDistance(site, tile) >= 10)).toBe(true);
    }
    const nearestPatrol = roster.map((site) => Math.min(...barbarianTiles.map((tile) => ringDistance(site, tile))));
    expect(nearestPatrol.every((distance) => distance <= 60)).toBe(true);
    expect(barbarianTiles.every((tile) => tile.ownershipState === "SETTLED")).toBe(true);
    expect(barbarianTiles.every((tile) => tile.terrain === "LAND")).toBe(true);
    expect(barbarianTiles.every((tile) => !tile.town && !tile.dockId)).toBe(true);
  });

  it("carries watchtower and waystation sites placed by the generator into the recovered tiles", async () => {
    const generated = await generateSeasonWorld("seasonal-default", 12345, { mapStyle: "islands" });

    const watchtowerTiles = generated.initialState.tiles.filter((tile) => tile.watchtower);
    const waystationTiles = generated.initialState.tiles.filter((tile) => tile.waystation);

    // toRecoveredTile() previously whitelisted fields without watchtower/waystation,
    // silently dropping every placed site before it reached initialState.tiles.
    expect(watchtowerTiles.length).toBeGreaterThan(0);
    expect(waystationTiles.length).toBeGreaterThan(0);
  });
});
