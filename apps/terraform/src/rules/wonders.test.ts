import { describe, expect, it } from "vitest";
import { paintHex } from "../garden.js";
import { playRivals } from "./ai.js";
import { isWonder } from "./content.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { neighbours } from "./hex.js";
import { scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { playable, wonderPoints, wondersFor } from "./wonders.js";
import { newGame } from "./worldgen.js";

const start = (): { game: Game; me: House; hex: number } => {
  const game = newGame(3, "verdant", { short: true, gentle: true });
  landRivals(game);
  while (game.day < 5) endDay(game);
  const [me] = game.houses;
  if (!me) throw new Error("no House");
  me.resources.coins = 90;
  const hex = game.hexes.findIndex((at, i) => at.owner < 0 && at.terrain === "land" && at.basin < 0 && neighbours(game.grid, i).length === 6 && neighbours(game.grid, i).every((n) => game.hexes[n]?.owner === -1 && game.hexes[n]?.terrain === "land"));
  Object.assign(game.hexes[hex] ?? {}, { owner: 0 });
  return { game, me, hex };
};

describe("wonders", () => {
  it("score what touches them, also when it is built later", () => {
    const { game, me, hex } = start();
    act(game, 0, { type: "play", project: "world-tree", hex });
    expect(wonderPoints(game, me)).toBe(0);
    const before = scoreOf(game, me).places;
    for (const n of neighbours(game.grid, hex).slice(0, 3)) Object.assign(game.hexes[n] ?? {}, { owner: 0, piece: { kind: "forest" } });
    expect(wonderPoints(game, me)).toBe(6);
    expect(scoreOf(game, me).places).toBeGreaterThanOrEqual(before + 6);
  });
  it("count different neighbours for the arch and sea hexes for the crown", () => {
    const { game, me, hex } = start();
    const [a, b, c, d] = neighbours(game.grid, hex);
    Object.assign(game.hexes[a ?? 0] ?? {}, { owner: 2, piece: { kind: "forest" } });
    Object.assign(game.hexes[b ?? 0] ?? {}, { owner: 2, piece: { kind: "city" } });
    for (const n of [c, d]) Object.assign(game.hexes[n ?? 0] ?? {}, { terrain: "ocean" });
    for (const [project, points] of [["meeting-arch", 6], ["sea-crown", 4]] as const) {
      Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "building", project, grown: true } });
      expect(wonderPoints(game, me)).toBe(points);
    }
  });
  it("pay the arch 10 at most, for touching all four", () => {
    // Playtest: "The Meeting arch gave 18 points for 28 coins when most things cost 4 to 6 coins a point."
    const { game, me, hex } = start();
    const [a, b, c, d] = neighbours(game.grid, hex);
    Object.assign(game.hexes[a ?? 0] ?? {}, { owner: 2, piece: { kind: "forest" } });
    Object.assign(game.hexes[b ?? 0] ?? {}, { owner: 2, piece: { kind: "city" } });
    Object.assign(game.hexes[c ?? 0] ?? {}, { owner: 2, piece: { kind: "building", project: "works" } });
    Object.assign(game.hexes[d ?? 0] ?? {}, { terrain: "ocean" });
    Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "building", project: "meeting-arch", grown: true } });
    expect(wonderPoints(game, me)).toBe(10);
  });
  it("can be raised once, only late, and can't be taken over", () => {
    const early = newGame(3, "verdant", { short: true });
    landRivals(early);
    expect(wondersFor(early, early.houses[0] as House)).toEqual([]);
    const { game, me, hex } = start();
    expect(playable(game, me)).toContain("sea-crown");
    act(game, 0, { type: "play", project: "meeting-arch", hex });
    expect(wondersFor(game, me)).toEqual([]);
    expect(check(game, 0, { type: "play", project: "sea-crown", hex: hex + 1 })).toMatchObject({ ok: false, reason: "You can raise only one wonder" });
    expect(check(game, 1, { type: "buyout", hex }).ok).toBe(false);
  });
  it("are raised by rivals too, never twice, and never end up in anyone's hand", () => {
    const game = newGame(5, "verdant", { short: true });
    landRivals(game);
    while (game.phase === "day") { playRivals(game); endDay(game); expect(game.houses.flatMap(({ hand }) => hand).filter(isWonder)).toEqual([]); }
    const each = game.houses.map((house) => house.played.filter(({ id }) => isWonder(id)).length);
    expect(Math.max(...each)).toBe(1);
    expect(each.filter(Boolean).length).toBeGreaterThan(3);
  });
});

it("never paints young trees over old ones in the free garden", () => {
  const hex = { terrain: "land" as const, basin: -1, owner: 0, paid: 0, piece: { kind: "forest" as const, grown: true } };
  expect(paintHex(hex as unknown as Parameters<typeof paintHex>[0], "forest")).toBeDefined();
  expect(hex.piece.grown).toBe(true);
});
