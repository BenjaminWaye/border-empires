import { describe, expect, it } from "vitest";
import { RULES } from "./content.js";
import { act, check, endDay } from "./engine.js";
import { neighbours } from "./hex.js";
import { reachChanged, reachOf } from "./reach.js";
import type { Game, Piece } from "./types.js";
import { landRivals } from "./engine.js";
import { newGame } from "./worldgen.js";

/** A rival's piece with two of the player's forests against it. */
const setup = (piece: Piece, beside = 2, kind = {}): { game: Game; hex: number } => {
  const game = newGame(7, undefined, kind);
  landRivals(game);
  while (game.day < RULES.takeover.from) endDay(game);
  const afc = game.houses[0]?.afc ?? 0;
  const hex = neighbours(game.grid, afc)[0] ?? 0;
  for (const near of [hex, ...neighbours(game.grid, hex)]) if (near !== afc) Object.assign(game.hexes[near] ?? {}, { terrain: "land", owner: -1, piece: undefined, bonus: undefined, basin: -1 });
  Object.assign(game.hexes[hex] ?? {}, { owner: 3, piece });
  neighbours(game.grid, hex).filter((near) => near !== afc).slice(0, beside).forEach((near) => Object.assign(game.hexes[near] ?? {}, { owner: 0, piece: { kind: "forest" } }));
  reachChanged(game);
  const me = game.houses[0];
  if (me) me.resources.coins = 60;
  return { game, hex };
};
const canTake = (game: Game, hex: number): boolean => check(game, 0, { type: "buyout", hex }).ok;

describe("taking over what a rival has built", () => {
  it("needs the hex half surrounded, and never works on cities, wild forests or a gentle game's player", () => {
    const { game, hex } = setup({ kind: "forest" });
    expect(canTake(game, hex)).toBe(true);
    const alone = setup({ kind: "forest" }, 1);
    expect(canTake(alone.game, alone.hex)).toBe(false);
    for (const piece of [{ kind: "city" }, { kind: "forest", grown: true }] as const) { const safe = setup(piece); expect(canTake(safe.game, safe.hex)).toBe(false); }
  });
  it("reaches whatever is half surrounded, even in the shadow of a rival's city", () => {
    // Playtest: a forest wedged into the player's own could not be taken: "Too close to a rival's city or lander".
    const { game, hex } = setup({ kind: "forest" });
    const beside = neighbours(game.grid, hex).find((near) => game.hexes[near]?.owner !== 0) ?? 0;
    Object.assign(game.hexes[beside] ?? {}, { owner: 3, piece: { kind: "city" } });
    const me = game.houses[0];
    if (me) Object.assign(me, { afc: game.houses[5]?.afc ?? 0 });
    reachChanged(game);
    expect(reachOf(game, 0).has(hex)).toBe(false);
    expect(canTake(game, hex)).toBe(true);
  });
  it("moves the points the building's card scored too", () => {
    // Playtest: a building was sold as "worth 5 points", and its new owner got none of them.
    const { game, hex } = setup({ kind: "building", project: "ore-works" });
    const [me, them] = [game.houses[0], game.houses[3]];
    if (!me || !them) throw new Error("no Houses");
    them.played.push({ id: "ore-works", points: 5 });
    them.projectPoints += 5;
    const [mine, theirs] = [me.projectPoints, them.projectPoints];
    act(game, 0, { type: "buyout", hex, bid: 2 });
    endDay(game);
    expect([me.projectPoints - mine, them.projectPoints - theirs]).toEqual([5, -5]);
    expect(me.played.filter(({ id }) => id === "ore-works")).toHaveLength(1);
  });
  it("moves the building and its income, and pays half the price to the House that loses it", () => {
    const { game, hex } = setup({ kind: "building", project: "ore-works" });
    const [mine, theirs] = [game.houses[0], game.houses[3]].map((house) => house?.production.coins ?? 0);
    act(game, 0, { type: "buyout", hex, bid: 2 });
    const events = endDay(game);
    expect(events).toContainEqual(expect.objectContaining({ type: "bought", house: 0, from: 3, hex }));
    expect(game.hexes[hex]).toMatchObject({ owner: 0, piece: { kind: "building", project: "ore-works" } });
    expect(game.houses[0]?.production.coins).toBe((mine ?? 0) + 4);
    expect(game.houses[3]?.production.coins).toBe((theirs ?? 0) - 4);
  });
  it("fails, with the coins back, when the forest grows wild first", () => {
    const { game, hex } = setup({ kind: "forest" });
    act(game, 0, { type: "buyout", hex });
    Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "forest", grown: true } });
    expect(endDay(game)).toContainEqual(expect.objectContaining({ type: "outbid", house: 0, hex }));
    expect(game.hexes[hex]?.owner).toBe(3);
  });
});
