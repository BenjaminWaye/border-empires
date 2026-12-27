import { describe, expect, it } from "vitest";
import { tauntOf } from "../ui/faces.js";
import { projectOf, RULES, TRAITS } from "./content.js";
import { endDay, landRivals } from "./engine.js";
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
