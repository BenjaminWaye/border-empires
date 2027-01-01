import { describe, expect, it, vi } from "vitest";
import { playRivals } from "./ai.js";
import { PROJECTS, projectOf, RULES } from "./content.js";
import { act, check, costIn, costOf, endDay, landRivals, poursUntilFlood, reachOf, share, withdraw, perk } from "./engine.js";
import { neighbours } from "./hex.js";
import { MILESTONES, scoreOf } from "./score.js";
import type { Game, House, Meter } from "./types.js";
import { newGame } from "./worldgen.js";

// Whole contests are simulated here, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
const start = (seed = 11): Game => { const game = newGame(seed, undefined); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("missing House"); return house; };
const rich = (game: Game): void => { for (const house of game.houses) { Object.assign(house.resources, { coins: 500, plants: 100, heat: 100 }); } };
const dryHex = (game: Game, id: number): number => [...reachOf(game, id)].find((i) => { const at = game.hexes[i]; return at?.terrain === "land" && at.basin < 0 && at.owner < 0; }) ?? -1;

describe("projects", () => {
  it("offers a full hand of playable projects every morning until the end", () => {
    // Playtest bug: from day 5 the deck was empty, so offers froze and gifts of a project gave nothing.
    for (const seed of [3, 21, 77]) {
      const game = start(seed);
      while (game.phase === "day") {
        for (const house of game.houses) {
          expect(house.offer).toHaveLength(RULES.offerSize + perk(house, "offer"));
          for (const id of house.offer) {
            const { pours, before } = projectOf(id);
            if (pours) expect(share(game, "oceans")).toBeLessThan(1);
            for (const [meter, limit] of Object.entries(before ?? {})) expect(share(game, meter as Meter)).toBeLessThanOrEqual(limit);
          }
        }
        playRivals(game);
        endDay(game);
      }
    }
  });

  it("gives a project for a gift hex even when the deck is empty", () => {
    const game = start();
    game.deck = [];
    const hex = dryHex(game, 0);
    for (const other of game.houses) if (other.id > 0) other.afc = houseOf(game, 0).afc;
    const at = game.hexes[hex];
    if (!at) throw new Error("no hex");
    at.bonus = { kind: "project", amount: 1 };
    at.owner = -1;
    const held = houseOf(game, 0).hand.length;
    act(game, 0, { type: "claim", hex });
    endDay(game);
    const winner = game.houses.find((house) => house.id === game.hexes[hex]?.owner);
    expect(winner?.id).toBe(0);
    expect(houseOf(game, 0).hand).toHaveLength(held + 1);
  });

  it("prices everything in coins, except what plants or heat pay for", () => {
    expect(PROJECTS.filter((project) => project.coins <= 0)).toEqual([]);
    const house = houseOf(start(), 0);
    for (const action of [{ type: "claim", hex: 0 }, { type: "city", hex: 0 }, { type: "grow", hex: 0 }, { type: "wall", hex: 0 }, { type: "pour", basin: 0 }, { type: "clear", hex: 0 }] as const) expect(costOf(house, action).coins ?? 0).toBeGreaterThan(0);
    expect(costOf(house, { type: "forest", hex: 0, pay: "plants" })).toEqual({ plants: expect.any(Number) as number });
    expect(costOf(house, { type: "warm", pay: "heat" })).toEqual({ heat: expect.any(Number) as number });
  });
});

describe("holding and taking ground", () => {
  it("keeps a hex dry behind a levee", () => {
    const game = start();
    rich(game);
    const [hex = -1, next = -1] = game.basins[0]?.hexes ?? [];
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" } });
    expect(poursUntilFlood(game, hex)).toBe(1);
    act(game, 0, { type: "wall", hex });
    act(game, 1, { type: "pour", basin: 0 });
    endDay(game);
    expect(game.hexes[hex]).toMatchObject({ terrain: "land", owner: 0, piece: { kind: "forest" } });
    expect(game.hexes[next]?.terrain).toBe("ocean");
  });

  it("buys out an empty claim, pays its owner, and fails if they built on it", () => {
    for (const built of [false, true]) {
      const game = start();
      rich(game);
      const hex = dryHex(game, 0);
      Object.assign(game.hexes[hex] ?? {}, { owner: 3, bonus: undefined });
      act(game, 0, { type: "buyout", hex, bid: 2 });
      if (built) act(game, 3, { type: "forest", hex, pay: "plants" });
      const before = (houseOf(game, 0).resources.coins = RULES.carry);
      const events = endDay(game);
      expect(game.hexes[hex]?.owner).toBe(built ? 3 : 0);
      if (built) expect(houseOf(game, 0).resources.coins).toBeGreaterThanOrEqual(before + RULES.buyout.coins + 2);
      else expect(events).toContainEqual({ type: "bought", house: 0, from: 3, hex });
    }
  });

  it("returns everything when a sealed order is taken back", () => {
    const game = start();
    rich(game);
    const hex = dryHex(game, 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 3 });
    const before = structuredClone(houseOf(game, 0));
    act(game, 0, { type: "buyout", hex, bid: 5 });
    withdraw(game, 0, hex);
    expect(houseOf(game, 0)).toEqual(before);
    expect(game.pending.sealed).toEqual([]);
  });
});

describe("growing", () => {
  it("adds points to a forest once the air allows it, and only once", () => {
    const game = start();
    rich(game);
    const hex = dryHex(game, 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" } });
    expect(check(game, 0, { type: "grow", hex })).toMatchObject({ ok: false });
    game.meters.oxygen = game.goals.oxygen;
    const before = scoreOf(game, houseOf(game, 0)).forests;
    act(game, 0, { type: "grow", hex });
    expect(scoreOf(game, houseOf(game, 0)).forests).toBe(before + RULES.growForest.points);
    expect(check(game, 0, { type: "grow", hex })).toMatchObject({ ok: false });
  });

  it("charges the city price for a city, and needs forests beside it", () => {
    const game = start();
    rich(game);
    Object.assign(houseOf(game, 0), { traitId: "verdant" });
    game.meters.temperature = game.goals.temperature;
    const hex = dryHex(game, 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "city" } });
    expect(costIn(game, houseOf(game, 0), { type: "grow", hex })).toEqual({ coins: RULES.growCity.coins });
    for (const n of neighbours(game.grid, hex)) Object.assign(game.hexes[n] ?? {}, { terrain: "land", owner: 1, piece: undefined });
    expect(check(game, 0, { type: "grow", hex })).toMatchObject({ ok: false, reason: "Needs 2 forests beside it" });
    Object.assign(houseOf(game, 0), { traitId: "builders" });
    expect(check(game, 0, { type: "grow", hex }).ok).toBe(true);
  });
});

describe("the end", () => {
  it("gives everyone one last day after the planet is finished", () => {
    const game = start();
    game.day = RULES.earliestEnd.full - 1;
    for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter];
    endDay(game);
    expect(game).toMatchObject({ phase: "day", lastDay: true });
    const events = endDay(game);
    expect(game.phase).toBe("over");
    expect(events).toContainEqual({ type: "ended", reason: "habitable" });
  });

  it("shares a milestone between everyone who reaches it on the same night, for less than being first alone", () => {
    // Playtest: five Houses each took the full 5 for being "first".
    const game = start();
    Object.assign(game, { prizes: ["shaper"], day: RULES.milestonesFrom });
    houseOf(game, 2).rating = 33;
    houseOf(game, 4).rating = 31;
    endDay(game);
    expect(MILESTONES.some((milestone) => milestone.id === "shaper")).toBe(true);
    expect(game.milestones["shaper"]).toEqual([2, 4]);
    expect(scoreOf(game, houseOf(game, 2)).milestones).toBe(RULES.milestoneTie);
  });
});
