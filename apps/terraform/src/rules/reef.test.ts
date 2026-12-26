import { bidAfter, nextFlood } from "./ground.js";
import { describe, expect, it } from "vitest";
import { RULES } from "./content.js";
import { act, check, contenders, costIn, endDay, land, landRivals, nightsLeft, reachOf } from "./engine.js";
import { neighbours } from "./hex.js";
import { reachChanged } from "./reach.js";
import { pointsIf, scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { canLand, newGame } from "./worldgen.js";

const start = (): Game => { const game = newGame(7, undefined); landRivals(game); return game; };
const me = (game: Game): House => { const house = game.houses[0]; if (!house) throw new Error("no House"); return house; };
/** Two touching hexes in reach, turned to open sea. */
const openSea = (game: Game): readonly [number, number] => {
  const reach = reachOf(game, 0);
  for (const a of reach) for (const b of neighbours(game.grid, a)) {
    if (!reach.has(b) || [a, b].some((hex) => game.hexes[hex]?.owner !== -1)) continue;
    for (const hex of [a, b]) Object.assign(game.hexes[hex] ?? {}, { terrain: "ocean", piece: undefined, bonus: undefined });
    return [a, b];
  }
  throw new Error("no sea");
};

describe("reefs", () => {
  it("grow at once on open sea in reach, one to a hex, and score more side by side", () => {
    const game = start();
    const [a, b] = openSea(game);
    const house = me(game);
    house.resources.plants = 50;
    expect(check(game, 0, { type: "reef", hex: house.afc, pay: "plants" }).ok).toBe(false);
    const before = scoreOf(game, house).forests;
    act(game, 0, { type: "reef", hex: a, pay: "plants" });
    expect(scoreOf(game, house).forests).toBe(before + 1);
    expect(check(game, 0, { type: "reef", hex: a, pay: "plants" }).ok).toBe(false);
    expect(pointsIf(game, 0, b, "reef")).toBe(3);
    act(game, 0, { type: "reef", hex: b, pay: "plants" });
    expect(scoreOf(game, house).forests).toBe(before + 4);
  });

  it("score 1 more beside your own city, not a rival's", () => {
    const game = start();
    const [a, b] = openSea(game);
    Object.assign(game.hexes[b] ?? {}, { terrain: "land", owner: 1, piece: { kind: "city" } });
    reachChanged(game);
    expect(pointsIf(game, 0, a, "reef")).toBe(1);
    Object.assign(game.hexes[b] ?? {}, { owner: 0 });
    expect(pointsIf(game, 0, a, "reef")).toBe(2);
  });
});

describe("relief", () => {
  it("sends coins to Houses well behind the leader, and none to the leader or on the first days", () => {
    const game = start();
    const [leader, trailing] = [game.houses[3], game.houses[5]];
    if (!leader || !trailing) throw new Error("no House");
    leader.projectPoints += 30;
    endDay(game);
    expect(trailing.relief).toBe(0);
    while (game.day < RULES.relief.from) endDay(game);
    expect(leader.relief).toBe(0);
    expect(trailing.relief).toBeGreaterThan(10);
  });
});

describe("claims and pacing", () => {
  it("opens an empty claim to everyone after its nights are up, and keeps what is built on", () => {
    const game = start();
    const [bare, built] = [...reachOf(game, 0)].filter((hex) => game.hexes[hex]?.owner === -1 && game.hexes[hex]?.terrain === "land" && (game.hexes[hex]?.basin ?? 0) < 0);
    if (bare === undefined || built === undefined) throw new Error("no land");
    Object.assign(game.hexes[bare] ?? {}, { owner: 0, claimedOn: game.day });
    Object.assign(game.hexes[built] ?? {}, { owner: 0, claimedOn: game.day, piece: { kind: "forest" } });
    expect(nightsLeft(game, bare)).toBe(RULES.claimNights);
    for (let night = 1; night < RULES.claimNights; night += 1) endDay(game);
    expect(game.hexes[bare]?.owner).toBe(0);
    expect(nightsLeft(game, bare)).toBe(1);
    expect(endDay(game)).toContainEqual({ type: "lapsed", house: 0, hex: bare });
    expect(game.hexes[bare]?.owner).toBe(-1);
    expect(game.hexes[built]?.owner).toBe(0);
  });

  it("can be held longer for the price of a new claim, without counting towards the daily goal", () => {
    const game = start();
    const hex = [...reachOf(game, 0)].find((at) => game.hexes[at]?.owner === -1 && game.hexes[at]?.terrain === "land");
    if (hex === undefined) throw new Error("no land");
    act(game, 0, { type: "claim", hex });
    expect(check(game, 0, { type: "claim", hex }).ok).toBe(false);
    endDay(game);
    const { claims } = me(game).today;
    act(game, 0, { type: "claim", hex });
    expect(nightsLeft(game, hex)).toBe(RULES.claimNights);
    expect(me(game).today.claims).toBe(claims);
  });

  it("never sets the same daily goal two days running", () => {
    const game = start();
    for (let day = 0; day < 6; day += 1) {
      const before = game.houses.map(({ charge }) => charge);
      endDay(game);
      for (const house of game.houses) expect(house.charge).not.toBe(before[house.id]);
    }
  });

  it("has no last day before the earliest one, however fast the planet is finished", () => {
    const game = newGame(7, undefined, { short: true });
    landRivals(game);
    for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter];
    while (!game.lastDay) endDay(game);
    expect(game.day).toBe(RULES.earliestEnd.short);
  });
});

describe("limits that give plans time to pay off", () => {
  it("lets each meter rise only so far a night, while every order still scores", () => {
    const game = newGame(7, undefined, { short: true });
    landRivals(game);
    const house = me(game);
    house.resources.coins = 500;
    house.manpower = 500;
    const before = house.rating;
    for (let i = 0; i < 6; i += 1) act(game, 0, { type: "warm", pay: "coins" });
    endDay(game);
    expect(game.meters.temperature).toBe(RULES.stepsPerNight.short.temperature);
    expect(house.rating).toBe(before + 6);
  });

  it("makes a forest wait a night before it can grow wild", () => {
    const game = start();
    const house = me(game);
    game.meters.oxygen = game.goals.oxygen - 1;
    Object.assign(house.resources, { coins: 200, plants: 50 });
    const hex = [...reachOf(game, 0)].find((at) => { const verdict = check(game, 0, { type: "forest", hex: at, pay: "plants" }); return verdict.ok && !verdict.sealed; });
    if (hex === undefined) throw new Error("no land");
    act(game, 0, { type: "forest", hex, pay: "plants" });
    expect(check(game, 0, { type: "grow", hex })).toMatchObject({ ok: false });
    endDay(game);
    Object.assign(house.resources, { coins: 200 });
    expect(check(game, 0, { type: "grow", hex }).ok).toBe(true);
  });

  it("prices each reef above the last", () => {
    const game = start();
    const [a, b] = openSea(game);
    const house = me(game);
    house.resources.plants = 50;
    const first = costIn(game, house, { type: "reef", hex: a, pay: "plants" }).plants ?? 0;
    act(game, 0, { type: "reef", hex: a, pay: "plants" });
    expect(costIn(game, house, { type: "reef", hex: b, pay: "plants" }).plants).toBe(first + RULES.reef.rise.plants);
  });
});

describe("prices and rivals that feel fair", () => {
  it("lets coins cover only the plants a House is short of", () => {
    const game = start();
    const house = me(game);
    const need = costIn(game, house, { type: "forest", hex: 0, pay: "plants" }).plants ?? 0;
    house.resources.plants = need - 1;
    const { plants, coins } = costIn(game, house, { type: "forest", hex: 0, pay: "coins" });
    expect(plants).toBe(need - 1);
    expect(coins).toBe(Math.ceil(RULES.forestCoins / need));
    house.resources.plants = 0;
    expect(costIn(game, house, { type: "forest", hex: 0, pay: "coins" }).coins).toBe(RULES.forestCoins);
  });

  it("has no auctions among gentle rivals", () => {
    for (const gentle of [true, false]) {
      const game = newGame(7, "verdant", { gentle });
      const site = game.hexes.findIndex((_, i) => canLand(game, i));
      land(game, 0, site);
      landRivals(game);
      game.day = RULES.auctionsFrom;
      const rival = game.houses[1];
      const mine = [...reachOf(game, 0)].find((i) => game.hexes[i]?.owner === -1 && neighbours(game.grid, i).every((n) => n !== site));
      if (!rival || mine === undefined) throw new Error("no ground");
      const beside = neighbours(game.grid, mine).flatMap((n) => neighbours(game.grid, n)).find((i) => i !== mine && game.hexes[i]?.owner === -1 && !neighbours(game.grid, i).includes(mine));
      if (beside === undefined) throw new Error("no ground");
      Object.assign(game.hexes[beside] ?? {}, { terrain: "land", owner: rival.id, piece: { kind: "city" } });
      reachChanged(game);
      expect(contenders(game, 0, mine).length > 0).toBe(!gentle);
    }
  });
});

describe("a race that stays open", () => {
  it("pays a smaller prize to a House that reaches a milestone late, once", () => {
    const game = start();
    Object.assign(game, { prizes: ["shaper"] });
    const [first, second] = [game.houses[2], game.houses[4]];
    if (!first || !second) throw new Error("no House");
    first.rating = 30;
    endDay(game);
    second.rating = 30;
    expect(endDay(game)).toContainEqual({ type: "milestone", house: 4, milestone: "shaper", late: true });
    expect(scoreOf(game, first).milestones).toBe(RULES.milestonePoints);
    expect(scoreOf(game, second).milestones).toBe(RULES.followerPoints);
    expect(endDay(game).filter(({ type }) => type === "milestone")).toEqual([]);
  });

  it("keeps the planet moving when nobody orders a step", () => {
    const game = start();
    while (game.day < RULES.driftFrom) endDay(game);
    const { temperature, oceans } = game.meters;
    endDay(game);
    expect(game.meters).toMatchObject({ temperature: temperature + 1, oceans: oceans + 1 });
  });
});

describe("pointing at the next flood", () => {
  it("names the hexes the next pour takes, past any pour already ordered", () => {
    const game = start();
    const basin = game.basins[0];
    if (!basin) throw new Error("no basin");
    const from = (at: number): readonly number[] => basin.hexes.slice(at, at + RULES.hexesPerPour);
    expect(nextFlood(game, 0)).toEqual(from(basin.filled));
    game.pending.pours.push({ basin: 0, house: 0 });
    expect(nextFlood(game, 0)).toEqual(from(basin.filled + RULES.hexesPerPour));
    basin.filled = basin.hexes.length;
    expect(nextFlood(game, 0)).toEqual([]);
  });
});

describe("bidding with little left", () => {
  it("never bids coins the order itself needs", () => {
    const house = me(start());
    house.resources.coins = 12;
    expect(bidAfter(house, { manpower: 10, coins: 10 }, 8)).toBe(2);
    expect(bidAfter(house, { manpower: 10 }, 8)).toBe(8);
    expect(bidAfter(house, { manpower: 10, coins: 20 }, 8)).toBe(0);
  });
});
