// One test for each fault that playtesters found.
import { describe, expect, it, vi } from "vitest";
import { likelyEnd, playRivals } from "./ai.js";
import { PROJECTS, projectOf, RULES } from "./content.js";
import { distance } from "./hex.js";
import { act, check, endDay, incomeOf, landRivals, reachOf, rivalsReaching } from "./engine.js";
import { awardsOf, milestonesOf, pointsNow, scoreOf, standings } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame, type Setup } from "./worldgen.js";

// Whole contests are simulated here, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
const start = (seed = 11, setup: Setup = {}): Game => { const game = newGame(seed, undefined, setup); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("missing House"); return house; };
const finish = (game: Game): void => {
  game.day = Math.max(game.day, RULES.earliestEnd.full - 1);
  for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter]; };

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

  it("counts awards all game, so nobody leaps past you on the last morning", () => {
    const game = start();
    Object.assign(game, { prizes: ["landlord"] });
    const before = scoreOf(game, houseOf(game, 0)).total;
    for (const hex of [...reachOf(game, 0)].slice(0, 9)) Object.assign(game.hexes[hex] ?? {}, { terrain: "land", owner: 0, piece: { kind: "afc" } });
    expect(scoreOf(game, houseOf(game, 0)).total).toBe(before + RULES.awardPoints[0]);
    game.lastDay = true;
    expect(scoreOf(game, houseOf(game, 0)).total).toBe(before + RULES.awardPoints[0]);
  });

  it("never lets one basin rise by more than the promised pours in a night", () => {
    const game = start();
    for (const house of game.houses) house.resources.coins = 200;
    let ordered = 0;
    for (const house of game.houses) if (check(game, house.id, { type: "pour", basin: 0 }).ok) { act(game, house.id, { type: "pour", basin: 0 }); ordered += 1; }
    expect(ordered).toBe(RULES.poursPerNight);
    const basin = game.basins[0];
    const before = basin?.filled ?? 0;
    endDay(game);
    expect((basin?.filled ?? 0) - before).toBe(RULES.poursPerNight * RULES.hexesPerPour);
  });

  it("pays for crews left idle by itself overnight, so nobody has to hire them out", () => {
    const game = start();
    const house = houseOf(game, 0);
    house.manpower = 47;
    const before = house.resources.coins;
    endDay(game);
    const goal = game.houses[0]?.relief ?? 0;
    expect(house.resources.coins).toBe(before + incomeOf(game, house).coins + RULES.idle.coins * 4 + goal);
  });

  it("plays no schemes in the first days", () => {
    const game = start();
    while (game.day < RULES.schemesFrom) {
      for (const house of game.houses) for (const id of house.offer) expect(projectOf(id).strike).toBeUndefined();
      endDay(game);
    }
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
    for (const seed of [2, 40, 88, 130, 171]) {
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

  it("turns a flooded forest into a reef that still scores", () => {
    const game = start();
    const hex = game.basins[0]?.hexes[0] ?? -1;
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" }, paid: 0 });
    const before = scoreOf(game, houseOf(game, 0)).forests;
    const plants = houseOf(game, 0).resources.plants + houseOf(game, 0).production.plants;
    houseOf(game, 1).resources.coins = 100;
    act(game, 1, { type: "pour", basin: 0 });
    endDay(game);
    expect(game.hexes[hex]).toMatchObject({ terrain: "ocean", reef: 0, owner: -1 });
    expect(scoreOf(game, houseOf(game, 0)).forests).toBe(before);
    expect(houseOf(game, 0).resources.plants).toBe(plants + RULES.reefPlants);
  });

  it("keeps the ground around a lander for its own House", () => {
    const game = start();
    for (const house of game.houses) for (const hex of reachOf(game, house.id)) for (const other of game.houses) {
      if (other.id !== house.id && distance(game.grid, other.afc, hex) === 1) expect(distance(game.grid, house.afc, hex)).toBeLessThanOrEqual(1);
    }
  });

  it("spares what the player built, and plays no schemes on them, when rivals are gentle", () => {
    for (const seed of [6, 23]) {
      const game = start(seed, { gentle: true });
      while (game.phase === "day") {
        for (const basin of game.basins) for (const hex of basin.hexes.slice(basin.filled)) { const at = game.hexes[hex]; if (at && at.owner < 0) Object.assign(at, { owner: 0, piece: { kind: "forest" } }); }
        const events = [...playRivals(game), ...endDay(game)];
        expect(events.filter((event) => event.type === "struck")).toEqual([]);
        expect(events.filter((event) => event.type === "flooded" && event.owner === 0)).toEqual([]);
        if (game.day > 7) break;
      }
    }
  });

  it("leaves a House alone for a while after a scheme hits it", () => {
    const game = start();
    const house = houseOf(game, 0);
    const poach = { type: "play", project: "crew-poaching", target: 5 } as const;
    const ready = (): void => { Object.assign(house, { hand: ["crew-poaching"], manpower: 500 }); house.resources.coins = 500; };
    ready();
    act(game, 0, poach);
    ready();
    expect(check(game, 0, poach)).toEqual({ ok: false, reason: "That House is on alert" });
    for (let day = 0; day < RULES.alertDays; day += 1) endDay(game);
    ready();
    expect(check(game, 0, poach)).toMatchObject({ ok: true });
  });

  it("offers different prizes on different planets, always four milestones and four awards", () => {
    const sets = [1, 2, 3, 4, 5, 6].map((seed) => { const game = newGame(seed, undefined); expect(milestonesOf(game)).toHaveLength(4); expect(awardsOf(game)).toHaveLength(4); return [...game.prizes].sort().join(); });
    expect(new Set(sets).size).toBeGreaterThan(3);
    expect([...newGame(1, undefined).prizes].sort().join()).toBe(sets[0]);
  });

  it("pays combos: a nursery turns every forest into coins", () => {
    const game = start();
    const house = houseOf(game, 0);
    house.modules.push("nursery");
    house.resources.plants = 50;
    const hex = [...reachOf(game, 0)].find((i) => { const at = game.hexes[i]; return at?.terrain === "land" && at.owner < 0 && !at.bonus && rivalsReaching(game, 0, i).length === 0; }) ?? -1;
    const before = house.resources.coins;
    act(game, 0, { type: "forest", hex, pay: "plants" });
    expect(house.resources.coins).toBe(before + 4);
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
