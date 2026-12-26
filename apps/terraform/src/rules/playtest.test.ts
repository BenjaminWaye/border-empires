// One test for each fault that playtesters found.
import { describe, expect, it } from "vitest";
import { likelyEnd, playRivals } from "./ai.js";
import { PROJECTS, projectOf, RULES } from "./content.js";
import { act, endDay, landRivals, reachOf } from "./engine.js";
import { pointsNow, scoreOf, standings } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame, type Setup } from "./worldgen.js";

const start = (seed = 11, setup: Setup = {}): Game => { const game = newGame(seed, undefined, setup); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("missing House"); return house; };
const finish = (game: Game): void => { for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter]; };

describe("faults found in playtests", () => {
  it("does not turn leftover plants into free forests on the final night", () => {
    const game = start();
    finish(game);
    endDay(game);
    for (const house of game.houses) house.resources.plants = 200;
    const before = game.hexes.filter((hex) => hex.piece?.kind === "forest").length;
    endDay(game);
    expect(game.phase).toBe("over");
    expect(game.hexes.filter((hex) => hex.piece?.kind === "forest")).toHaveLength(before);
  });

  it("counts steps from a project towards the daily goal", () => {
    const game = start();
    const card = PROJECTS.find((project) => project.warm && project.kind === "event" && !project.before);
    if (!card) throw new Error("no warming event");
    const house = houseOf(game, 0);
    Object.assign(house, { offer: [card.id], manpower: 500 });
    house.resources.coins = 500;
    act(game, 0, { type: "play", project: card.id });
    expect(house.today.steps).toBe(card.warm);
    expect(house.played).toContainEqual({ id: card.id, points: 0 });
  });

  it("adds awards only on the last day, so nobody loses them overnight before then", () => {
    const game = start();
    for (const hex of [...reachOf(game, 0)].slice(0, 9)) Object.assign(game.hexes[hex] ?? {}, { terrain: "land", owner: 0 });
    const early = scoreOf(game, houseOf(game, 0));
    expect(early.awards).toBeGreaterThan(0);
    game.lastDay = true;
    expect(scoreOf(game, houseOf(game, 0)).total).toBe(early.total + early.awards);
  });

  it("offers only projects that can still score on the last day", () => {
    for (const seed of [4, 9, 30]) {
      const game = start(seed);
      finish(game);
      endDay(game);
      for (const house of game.houses) for (const id of house.offer) {
        const { gain } = projectOf(id);
        expect(Boolean(pointsNow(game, house, projectOf(id)) || gain?.coins || gain?.plants), id).toBe(true);
      }
    }
  });

  it("forecasts the last day closely once it is near", () => {
    const misses: number[] = [];
    for (const seed of [2, 40, 88, 130, 171, 215, 260, 301]) {
      const game = start(seed);
      const guesses: { readonly made: number; readonly guess: number }[] = [];
      while (game.phase === "day") { guesses.push({ made: game.day, guess: likelyEnd(game) }); playRivals(game); endDay(game); }
      for (const { made, guess } of guesses) {
        const left = game.day - made;
        if (left <= 5) misses.push(Math.abs(guess - game.day));
        if (left <= 2) expect(Math.abs(guess - game.day), `seed ${seed}, ${left} days left`).toBeLessThanOrEqual(2);
      }
    }
    expect(misses.reduce((sum, miss) => sum + miss, 0) / misses.length).toBeLessThan(1);
  });

  it("scores built-up projects by what the House owns, once each", () => {
    const game = start();
    const house = houseOf(game, 0);
    Object.assign(house, { offer: ["guild-charter"], manpower: 500 });
    house.resources.coins = 500;
    const ground = [...reachOf(game, 0)].filter((hex) => game.hexes[hex]?.terrain === "land").slice(0, 3);
    for (const hex of ground) Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "building", project: "sun-field" } });
    act(game, 0, { type: "play", project: "guild-charter" });
    expect(house.projectPoints).toBe(3);
    for (let day = 0; day < 6; day += 1) { endDay(game); expect(house.offer).not.toContain("guild-charter"); }
  });

  it("aims a scheme at a chosen rival, and a night watch sends it back", () => {
    const game = start();
    const house = houseOf(game, 0);
    const ready = (): void => { Object.assign(house, { hand: ["embargo", "crew-poaching"], manpower: 500 }); house.resources.coins = 500; };
    ready();
    act(game, 0, { type: "play", project: "embargo", target: 5 });
    expect(houseOf(game, 5).struck.coins).toBe(14);
    houseOf(game, 6).guarded = true;
    act(game, 0, { type: "play", project: "crew-poaching", target: 6 });
    expect(houseOf(game, 6)).toMatchObject({ guarded: false, struck: { manpower: 0 } });
    expect(house.struck.manpower).toBe(20);
  });

  it("plays a short contest to a finished planet, oceans included", () => {
    const short = start(7, { short: true });
    while (short.phase === "day") { playRivals(short); endDay(short); }
    expect(short.meters).toMatchObject(RULES.shortGoals);
    expect(short.day).toBeLessThanOrEqual(11);
  });

  it("gives only the rivals a head start when they are ruthless", () => {
    const fair = newGame(5, "verdant");
    const hard = newGame(5, "verdant", { ruthless: true });
    expect(hard.houses[0]).toEqual(fair.houses[0]);
    expect(hard.houses[1]?.production.coins).toBe((fair.houses[1]?.production.coins ?? 0) + RULES.ruthless.daily);
    expect(standings(hard)).toHaveLength(8);
  });
});
