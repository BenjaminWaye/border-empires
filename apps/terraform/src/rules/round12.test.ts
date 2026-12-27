import { describe, expect, it } from "vitest";
import { tauntOf } from "../ui/faces.js";
import { playRivals } from "./ai.js";
import { projectOf, RULES, TRAITS } from "./content.js";
import { act, check, costIn, endDay, landRivals, reachOf } from "./engine.js";
import { neighbours } from "./hex.js";
import type { Game, House } from "./types.js";
import { postWatch, restWatches } from "./rivalry.js";
import { takeBreakthrough } from "./visions.js";
import { newGame } from "./worldgen.js";

const SUITS: Readonly<Record<string, string>> = { verdant: "reserve", tidal: "blue-world", forge: "guild", engineers: "archive", builders: "metropolis" };

describe("what the twelfth round of playtests asked for", () => {
  it("always offers a legacy the player's House is made for", () => {
    for (const [trait, legacy] of Object.entries(SUITS)) for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { legacies } = newGame(seed, trait);
      expect(legacies).toContain(legacy);
      expect(new Set(legacies).size).toBe(3);
    }
  });
  it("puts a building on offer to whoever chooses the breakthrough that pays for buildings", () => {
    const game = newGame(7, "verdant");
    landRivals(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    const other = game.deck.filter((id) => projectOf(id).kind !== "building");
    me.hand = [];
    me.offer = other.slice(0, 4);
    const cards = game.deck.length + me.offer.length;
    takeBreakthrough(game, me, "company-towns");
    expect(me.offer).toHaveLength(4);
    expect(me.offer.some((id) => projectOf(id).kind === "building")).toBe(true);
    expect(game.deck.length + me.offer.length).toBe(cards);
  });
  it("sends a night watch home after two nights, so it is not a wall for the whole contest", () => {
    const game = newGame(7, "verdant");
    landRivals(game);
    while (game.day < 3) endDay(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    postWatch(game, me);
    restWatches(game);
    expect(me.guarded).toBe(true);
    game.day += RULES.watchNights - 1;
    restWatches(game);
    expect(me.guarded).toBe(false);
  });
  it("does not hear the same boast from different leaders four mornings running", () => {
    for (let day = 4; day <= 8; day += 1) {
      const said = [0, 1, 2, 3].map((later) => tauntOf("leading", day + later, TRAITS[later]?.id ?? "", later + 1));
      expect(new Set(said).size).toBe(4);
    }
  });
});

describe("colonies", () => {
  const started = (): { game: Game; me: House } => {
    const game = newGame(7, "verdant");
    landRivals(game);
    while (game.day < RULES.colony.from) endDay(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    me.resources.coins = 200;
    return { game, me };
  };
  it("let a House found a city beyond its reach for more coins, but never beside a rival's", () => {
    const { game, me } = started();
    const far = game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.terrain === "land" && (game.hexes[i]?.owner ?? 0) < 0 && !reachOf(game, 0).has(i));
    const open = far.filter((hex) => check(game, 0, { type: "city", hex }).ok);
    expect(open.length).toBeGreaterThan(0);
    for (const hex of open) expect(neighbours(game.grid, hex).some((n) => ["city", "afc"].includes(game.hexes[n]?.piece?.kind ?? ""))).toBe(false);
    const near = game.hexes.findIndex((at, i) => at.terrain === "land" && at.owner < 0 && reachOf(game, 0).has(i));
    const [hex] = open;
    if (hex === undefined) throw new Error("nowhere");
    expect((costIn(game, me, { type: "city", hex }).coins ?? 0) - (costIn(game, me, { type: "city", hex: near }).coins ?? 0)).toBe(RULES.colony.coins);
    expect(check(game, 0, { type: "forest", hex, pay: "coins" }).ok).toBe(false);
    act(game, 0, { type: "city", hex });
    endDay(game);
    expect(neighbours(game.grid, hex).some((n) => reachOf(game, 0).has(n))).toBe(true);
  });
  it("cost a House less to strike a rival far ahead of it", () => {
    const { game, me } = started();
    const [mine, theirs] = [game.dawn[0], game.dawn[1]];
    if (!mine || !theirs) throw new Error("no dawn");
    game.dawn[1] = { ...theirs, total: mine.total };
    const level = costIn(game, me, { type: "sabotage", target: 1 }).coins ?? 0;
    game.dawn[1] = { ...theirs, total: mine.total + RULES.chase.behind };
    expect(costIn(game, me, { type: "sabotage", target: 1 }).coins).toBe(level - RULES.chase.coins);
  });
});

describe("gentle rivals", () => {
  it("never flood anything the player holds, an empty claim included, as the start screen promises", () => {
    for (const seed of [2, 5, 9]) {
      const game = newGame(seed, "verdant", { short: true, gentle: true });
      landRivals(game);
      while (!game.lastDay) {
        for (const basin of game.basins) for (const hex of basin.hexes.slice(basin.filled, basin.filled + 3)) if (check(game, 0, { type: "claim", hex }).ok) act(game, 0, { type: "claim", hex });
        const events = [...playRivals(game), ...endDay(game)];
        expect(events.filter((event) => event.type === "flooded" && event.owner === 0 && event.by > 0)).toEqual([]);
      }
    }
  });
});

describe("round 13", () => {
  it("never offers a House three breakthroughs that all need a shore", () => {
    // Playtest: "Two of the three choices said No room for it near you, so there was no choice."
    const shore = ["coral-gardens", "living-shores", "harbour-cities"];
    for (let seed = 1; seed <= 60; seed += 1) {
      const { breakthroughs } = newGame(seed, undefined, { short: true });
      expect(new Set(breakthroughs).size).toBe(6);
      for (const turn of [0, 3]) expect(breakthroughs.slice(turn, turn + 3).filter((id) => shore.includes(id))).toHaveLength(1);
    }
  });
});
