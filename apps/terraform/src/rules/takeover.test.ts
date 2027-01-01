import { describe, expect, it } from "vitest";
import { projectOf, RULES } from "./content.js";
import { act, check, endDay } from "./engine.js";
import { neighbours } from "./hex.js";
import { contenders, reachChanged, reachOf } from "./reach.js";
import type { Game, Piece } from "./types.js";
import { takeoverLoss } from "./risk.js";
import { scoreOf } from "./score.js";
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
  it("is counted among what the player stands to lose, until a watch guards the land", () => {
    // Playtest: "3 at risk was shown, but I lost about 7." The forest that was taken over had been left out.
    const { game, hex } = setup({ kind: "forest" });
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    Object.assign(game.hexes[hex] ?? {}, { owner: 0 });
    neighbours(game.grid, hex).filter((near) => near !== me.afc).slice(0, 4).forEach((near) => Object.assign(game.hexes[near] ?? {}, { owner: 2, piece: { kind: "forest" } }));
    reachChanged(game);
    for (const house of game.houses) house.resources.coins = 90;
    const loss = takeoverLoss(game);
    const before = scoreOf(game, me).total;
    Object.assign(game.hexes[hex] ?? {}, { owner: 2 });
    expect(loss).toBeGreaterThanOrEqual(before - scoreOf(game, me).total);
    expect(loss).toBeGreaterThan(0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0 });
    act(game, 0, { type: "guard", what: "land" });
    expect(takeoverLoss(game)).toBe(0);
  });
  it("fails against a watch on the land, right through to the end of the night", () => {
    // Playtest: "I paid 14 for 'Guard your land: takeovers fail'. Cindral then took over my forest." Watches used to go home before takeovers were settled.
    const night = (guarded: boolean): number | undefined => {
      const { game, hex } = setup({ kind: "forest" });
      Object.assign(game.hexes[hex] ?? {}, { owner: 0 });
      neighbours(game.grid, hex).filter((near) => near !== game.houses[0]?.afc).slice(0, 4).forEach((near) => Object.assign(game.hexes[near] ?? {}, { owner: 2, piece: { kind: "forest" } }));
      reachChanged(game);
      for (const house of game.houses) house.resources.coins = 90;
      act(game, 2, { type: "buyout", hex });
      if (guarded) act(game, 0, { type: "guard", what: "land" });
      endDay(game);
      return game.hexes[hex]?.owner;
    };
    expect(night(false)).toBe(2);
    expect(night(true)).toBe(0);
  });
  it("leaves a great place and its ring alone", () => {
    // Playtest: "Rivals took a finished forest of mine two mornings running. It felt like someone digging up my garden."
    const { game } = setup({ kind: "forest" });
    const middle = 5 * game.grid.width + 10;
    const ring = neighbours(game.grid, middle);
    const plant = (hex: number, owner: number, piece: Piece): void => { Object.assign(game.hexes[hex] ?? {}, { terrain: "land", basin: -1, owner, piece }); };
    plant(middle, 0, { kind: "city" });
    for (const hex of ring) plant(hex, 0, { kind: "forest" });
    const edge = ring[0] ?? 0;
    for (const hex of neighbours(game.grid, edge)) if (hex !== middle && !ring.includes(hex)) plant(hex, 2, { kind: "forest" });
    reachChanged(game);
    for (const house of game.houses) house.resources.coins = 90;
    expect(check(game, 2, { type: "buyout", hex: edge })).toMatchObject({ ok: false, reason: expect.stringContaining("great place") });
    expect(check(game, 2, { type: "raid", hex: edge })).toMatchObject({ ok: false, reason: expect.stringContaining("great place") });
    Object.assign(game.hexes[ring[3] ?? 0] ?? {}, { owner: -1, piece: undefined });
    reachChanged(game);
    expect(check(game, 2, { type: "buyout", hex: edge }).ok).toBe(true);
  });
  it("keeps a gap in somebody's garden for whoever planted it, without a bid", () => {
    // Playtest: "Planting my dream mangrove became a secret bid. This was the one spreadsheet moment, right when I was happiest."
    const { game } = setup({ kind: "forest" });
    const gap = 5 * game.grid.width + 10;
    const around = neighbours(game.grid, gap);
    const own = (count: number): void => { around.forEach((hex, i) => Object.assign(game.hexes[hex] ?? {}, { terrain: "land", basin: -1, owner: i < count ? 0 : 2, piece: { kind: "forest" } })); };
    Object.assign(game.hexes[gap] ?? {}, { terrain: "land", basin: -1, owner: -1, piece: undefined });
    for (const house of game.houses) Object.assign(house.resources, { coins: 90, plants: 20 });
    Object.assign(game.hexes[gap + 2] ?? {}, { terrain: "land", basin: -1, owner: 2, piece: { kind: "city" } });
    own(RULES.enclosedBy - 1);
    reachChanged(game);
    expect(check(game, 2, { type: "forest", hex: gap, pay: "plants" }).ok).toBe(true);
    own(RULES.enclosedBy);
    reachChanged(game);
    expect(check(game, 2, { type: "forest", hex: gap, pay: "plants" })).toMatchObject({ ok: false, reason: expect.stringContaining("built all around") });
    expect(contenders(game, 0, gap)).toEqual([]);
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
    expect(game.houses[0]?.production.coins).toBe((mine ?? 0) + (projectOf("ore-works").production?.coins ?? 0));
    expect(game.houses[3]?.production.coins).toBe((theirs ?? 0) - (projectOf("ore-works").production?.coins ?? 0));
  });
  it("fails, with the coins back, when the forest grows wild first", () => {
    const { game, hex } = setup({ kind: "forest" });
    act(game, 0, { type: "buyout", hex });
    Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "forest", grown: true } });
    expect(endDay(game)).toContainEqual(expect.objectContaining({ type: "outbid", house: 0, hex }));
    expect(game.hexes[hex]?.owner).toBe(3);
  });
});
