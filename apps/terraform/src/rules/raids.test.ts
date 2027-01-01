import { describe, expect, it } from "vitest";
import { act, check, costOf, endDay, landRivals } from "./engine.js";
import { projectOf, RULES } from "./content.js";
import { neighbours } from "./hex.js";
import { placesOf } from "./places.js";
import { raidLoss, softSpots } from "./raids.js";
import { houseAt } from "./reach.js";
import { scoreOf } from "./score.js";
import type { Game } from "./types.js";
import { wondersFor } from "./wonders.js";
import { newGame } from "./worldgen.js";

/** Day 5, with House 1 owning a city ringed by exactly the four forests a garden city needs. */
const start = (): { game: Game; city: number; ring: readonly number[] } => {
  const game = newGame(8, undefined, { short: true });
  landRivals(game);
  while (game.day < 5) endDay(game);
  const clear = (hex: number): boolean => { const at = game.hexes[hex]; return at?.terrain === "land" && at.owner < 0 && at.basin < 0; };
  const city = game.hexes.findIndex((_, hex) => clear(hex) && neighbours(game.grid, hex).filter(clear).length >= 5);
  const ring = neighbours(game.grid, city).filter(clear).slice(0, 4);
  Object.assign(game.hexes[city] ?? {}, { owner: 1, piece: { kind: "city" } });
  for (const hex of ring) Object.assign(game.hexes[hex] ?? {}, { owner: 1, piece: { kind: "forest" } });
  for (const house of game.houses) Object.assign(house, { guarded: false, alertUntil: 0 });
  houseAt(game, 0).resources.coins = 200;
  return { game, city, ring };
};

describe("raids", () => {
  it("burn a young forest down, and take the garden city it made with it", () => {
    // Playtest: "Add at least one attack that changes the board, such as cutting a rival's named place."
    const { game, ring } = start();
    const them = houseAt(game, 1);
    expect(placesOf(game, them).map(({ kind }) => kind.id)).toContain("garden");
    const hex = ring[0] ?? -1;
    const [said, before] = [raidLoss(game, hex), scoreOf(game, them).total];
    expect(said).toBeGreaterThanOrEqual(2 + RULES.placePoints);
    expect(act(game, 0, { type: "raid", hex })).toContainEqual(expect.objectContaining({ type: "raided", points: said, burnt: true }));
    expect(before - scoreOf(game, them).total).toBe(said);
    expect(placesOf(game, them).map(({ kind }) => kind.id)).not.toContain("garden");
    expect(game.hexes[hex]).toMatchObject({ owner: 1, piece: undefined });
  });

  it("take the second storey off a building, and what it paid", () => {
    const { game, city } = start();
    const them = houseAt(game, 1);
    const shop = projectOf("trade-hall").id;
    const pays = projectOf(shop).production?.coins ?? 0;
    Object.assign(game.hexes[city] ?? {}, { piece: { kind: "building", project: shop, grown: true } });
    const income = them.production.coins;
    act(game, 0, { type: "raid", hex: city });
    expect(game.hexes[city]?.piece).toMatchObject({ kind: "building", grown: false });
    expect(them.production.coins).toBe(income - pays);
  });

  it("leave plain cities and wonders standing, and point at what would hurt most", () => {
    const { game, city, ring } = start();
    expect(check(game, 0, { type: "raid", hex: city }).ok).toBe(false);
    Object.assign(game.hexes[city] ?? {}, { piece: { kind: "building", project: "meeting-arch", grown: true } });
    expect(check(game, 0, { type: "raid", hex: city }).ok).toBe(false);
    Object.assign(game.hexes[city] ?? {}, { piece: { kind: "city", grown: true } });
    const spots = softSpots(game, 1);
    expect(spots.map(({ hex }) => hex)).toEqual(expect.arrayContaining([city, ...ring]));
    expect(spots[0]?.points).toBe(Math.max(...spots.map(({ points }) => points)));
  });
});

describe("a planet with limits", () => {
  it("has room for only so many of each wonder", () => {
    const { game, ring } = start();
    expect(wondersFor(game, houseAt(game, 0))).toContain("meeting-arch");
    ring.slice(0, RULES.wondersEach).forEach((hex) => Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "building", project: "meeting-arch", grown: true } }));
    expect(wondersFor(game, houseAt(game, 0))).not.toContain("meeting-arch");
  });

  it("never gives buildings away, however many discounts a House has", () => {
    // Playtest: "After the World loom my buildings cost 0-2 coins. That was click everything, not a decision."
    const { game } = start();
    const me = houseAt(game, 0);
    me.modules.push("world-loom");
    expect(costOf(me, { type: "play", project: "trade-hall" }).coins).toBeGreaterThanOrEqual(RULES.leastCoins);
  });
});
