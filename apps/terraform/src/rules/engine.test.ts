import { beforeEach, describe, expect, it, vi } from "vitest";
import { RULES } from "./content.js";
import { act, check, costOf, endDay, incomeOf, land, landRivals, optionsLeft, reachOf } from "./engine.js";
import { distance, neighbourSlots, within } from "./hex.js";
import type { Game, House } from "./types.js";
import { canLand, newGame } from "./worldgen.js";

// Whole contests are simulated here, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
const start = (): Game => {
  const game = newGame(11, "builders");
  const site = game.hexes.findIndex((_, i) => canLand(game, i));
  land(game, 0, site);
  landRivals(game);
  return game;
};
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("missing House"); return house; };
const rich = (game: Game): void => { for (const house of game.houses) { Object.assign(house.resources, { coins: 500, plants: 100, heat: 100 }); } };
/** Open dry ground that only the given Houses can reach. */
const openHex = (game: Game, ids: readonly number[]): number => game.hexes.findIndex((hex, i) => hex.terrain === "land" && hex.basin < 0 && hex.owner < 0 && !hex.piece && game.houses.every((house) => reachOf(game, house.id).has(i) === ids.includes(house.id)));
/** Gives a rival a city close enough that both Houses reach the same ground. */
const withRivalCity = (game: Game): Game => {
  const afc = houseOf(game, 0).afc;
  const next = game.hexes.findIndex((hex, i) => hex.terrain === "land" && hex.owner < 0 && hex.basin < 0 && distance(game.grid, afc, i) === 2);
  const at = game.hexes[next];
  if (!at) throw new Error("no site");
  Object.assign(at, { owner: 1, piece: { kind: "city" } });
  return structuredClone(game);
};

describe("hex map", () => {
  const grid = { width: 18, height: 12 };
  it("gives neighbours in facing pairs, and wraps east to west only", () => {
    for (let hex = 0; hex < grid.width * grid.height; hex += 1) neighbourSlots(grid, hex).forEach((n, slot) => { if (n >= 0) expect(neighbourSlots(grid, n)[(slot + 3) % 6]).toBe(hex); });
    expect(distance(grid, 5 * 18, 5 * 18 + 17)).toBe(1);
    expect(neighbourSlots(grid, 0).filter((n) => n < 0)).toHaveLength(2);
    expect(within(grid, 5 * 18 + 9, 2)).toHaveLength(19);
  });
});

describe("a day", () => {
  let game: Game;
  beforeEach(() => { game = start(); });

  it("limits a day by coins alone, and keeps only so many overnight", () => {
    const house = houseOf(game, 0);
    house.resources.coins = 100;
    let orders = 0;
    while (check(game, 0, { type: "warm", pay: "coins" }).ok) { act(game, 0, { type: "warm", pay: "coins" }); orders += 1; }
    expect(orders).toBe(Math.floor(100 / (costOf(house, { type: "warm", pay: "coins" }).coins ?? 0)));
    house.resources.coins = 10_000;
    endDay(game);
    expect(house.resources.coins).toBe(RULES.carry + incomeOf(game, house).coins + house.relief);
  });

  it("says when nothing is left to do", () => {
    expect(optionsLeft(game, 0)).toBe(true);
    Object.assign(houseOf(game, 0).resources, { coins: 0, plants: 0, heat: 0 });
    houseOf(game, 0).hand = [];
    expect(optionsLeft(game, 0)).toBe(false);
  });

  it("builds at once where only you can reach, and refuses ground out of reach", () => {
    rich(game);
    const mine = openHex(game, [0]);
    act(game, 0, { type: "forest", hex: mine, pay: "plants" });
    expect(game.hexes[mine]).toMatchObject({ owner: 0, piece: { kind: "forest" } });
    expect(check(game, 0, { type: "claim", hex: openHex(game, []) })).toMatchObject({ ok: false });
  });

  it("keeps cities apart and out of basins", () => {
    rich(game);
    const site = openHex(game, [0]);
    act(game, 0, { type: "city", hex: site });
    const beside = within(game.grid, site, 1).find((i) => game.hexes[i]?.terrain === "land" && !game.hexes[i]?.piece && (game.hexes[i]?.basin ?? 0) < 0 && (game.hexes[i]?.owner ?? 0) < 0);
    if (beside === undefined) throw new Error("no open hex beside the city");
    expect(check(game, 0, { type: "city", hex: beside })).toEqual({ ok: false, reason: "Too close to another city" });
  });
});

describe("contested ground", () => {
  const contest = (): { game: Game; hex: number } => {
    const game = withRivalCity(start());
    rich(game);
    game.day = RULES.auctionsFrom;
    const hex = game.hexes.findIndex((at, i) => at.terrain === "land" && at.basin < 0 && at.owner < 0 && reachOf(game, 0).has(i) && reachOf(game, 1).has(i));
    return { game, hex };
  };

  it("goes to whoever builds first before auctions begin", () => {
    const { game, hex } = contest();
    game.day = RULES.auctionsFrom - 1;
    act(game, 0, { type: "forest", hex, pay: "coins" });
    expect(game.hexes[hex]?.owner).toBe(0);
    expect(check(game, 1, { type: "forest", hex, pay: "coins" }).ok).toBe(false);
  });

  it("goes to the higher bid, and hands the loser every coin back", () => {
    const { game, hex } = contest();
    act(game, 0, { type: "forest", hex, pay: "coins", bid: 4 });
    act(game, 1, { type: "forest", hex, pay: "coins", bid: 9 });
    expect(game.hexes[hex]?.owner).toBe(-1);
    // Holding the most that can be kept, so the refund has to come on top of the limit.
    const before = (houseOf(game, 0).resources.coins = RULES.carry);
    const events = endDay(game);
    expect(game.hexes[hex]?.owner).toBe(1);
    expect(events).toContainEqual({ type: "outbid", house: 0, winner: 1, hex, placement: "forest", bid: 9, own: 4 });
    const income = houseOf(game, 0).rating;
    expect(houseOf(game, 0).resources.coins).toBeGreaterThanOrEqual(before + RULES.forestCoins + 4 + income);
  });

  it("goes to the lower planet score on a tie", () => {
    const { game, hex } = contest();
    houseOf(game, 0).rating = 25;
    act(game, 0, { type: "claim", hex, bid: 3 });
    act(game, 1, { type: "claim", hex, bid: 3 });
    endDay(game);
    expect(game.hexes[hex]?.owner).toBe(1);
  });
});

describe("the planet", () => {
  it("floods the next hexes, takes what stood there and refunds half its coins", () => {
    const game = start();
    rich(game);
    const hex = game.basins[0]?.hexes[0] ?? -1;
    Object.assign(game.hexes[hex] ?? {}, { owner: 2, piece: { kind: "forest" }, paid: 23 });
    act(game, 0, { type: "pour", basin: 0 });
    const events = endDay(game);
    expect(game.hexes[hex]).toMatchObject({ terrain: "ocean", owner: -1, piece: undefined });
    expect(events).toContainEqual(expect.objectContaining({ type: "flooded", hex, owner: 2, by: 0, refund: 11 }));
    expect(houseOf(game, 0).rating).toBe(RULES.startRating + 1);
    expect(game.meters.oceans).toBe(1);
  });

  it("rewards everyone who ordered the last step, without passing the goal", () => {
    const game = start();
    rich(game);
    game.meters.temperature = game.goals.temperature - 1;
    for (const id of [0, 1, 2]) act(game, id, { type: "warm", pay: "heat" });
    endDay(game);
    expect(game.meters.temperature).toBe(game.goals.temperature);
    expect([0, 1, 2].map((id) => houseOf(game, id).rating)).toEqual([21, 21, 21]);
    Object.assign(houseOf(game, 0), { resources: { coins: 100, plants: 0, heat: 100 } });
    expect(check(game, 0, { type: "warm", pay: "coins" })).toMatchObject({ ok: false });
    expect(check(game, 0, { type: "warm", pay: "heat" }).ok).toBe(true);
  });
});
