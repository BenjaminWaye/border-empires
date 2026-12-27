import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { RULES, SABOTAGE } from "./content.js";
import { act, check, costOf, endDay, incomeOf, landRivals, poursUntilFlood } from "./engine.js";
import { schemeDay, strikeLoss, ON_ALERT } from "./rivalry.js";
import { neighbours } from "./hex.js";
import { reachChanged, reachOf, rivalsReaching } from "./reach.js";
import { forecast, stillToCome } from "./threat.js";
import { awardsOf, firmOf, gainIf, pointsIf, scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame } from "./worldgen.js";

const start = (setup = {}): Game => { const game = newGame(7, undefined, setup); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("no House"); return house; };

describe("rivalry", () => {
  it("sells sabotage any day after the opening, for a price that rises", () => {
    const game = start();
    const me = houseOf(game, 0);
    expect(check(game, 0, { type: "sabotage", target: 3 }).ok).toBe(false);
    while (game.day < schemeDay(game)) endDay(game);
    me.resources.coins = 200;
    const first = costOf(me, { type: "sabotage", target: 3 }).coins ?? 0;
    act(game, 0, { type: "sabotage", target: 3 });
    expect(houseOf(game, 3).struck.coins).toBe(RULES.sabotage.takes);
    expect(costOf(me, { type: "sabotage", target: 4 }).coins).toBe(first + RULES.sabotage.rise);
    expect(check(game, 0, { type: "sabotage", target: 3 })).toEqual({ ok: false, reason: ON_ALERT });
    expect(check(game, 0, { type: "sabotage", target: 0 }).ok).toBe(false);
  });

  it("gives the World fair to the biggest bid, and only on the last day", () => {
    const game = start();
    expect(check(game, 0, { type: "fair", bid: 5 }).ok).toBe(false);
    game.lastDay = true;
    const me = houseOf(game, 0);
    me.resources.coins = 30;
    houseOf(game, 2).resources.coins = 25;
    act(game, 0, { type: "fair", bid: 10 });
    act(game, 0, { type: "fair", bid: 26 });
    expect(me.resources.coins).toBe(4);
    expect(check(game, 0, { type: "fair", bid: 31 }).ok).toBe(false);
    act(game, 2, { type: "fair", bid: 25 });
    const before = scoreOf(game, me).projects;
    const runnerUp = houseOf(game, 2).projectPoints;
    expect(endDay(game)).toContainEqual({ type: "fair", house: 0, bid: 26 });
    expect(scoreOf(game, me).projects).toBe(before + RULES.fairPoints);
    expect(game.fair.winner).toBe(0);
    expect(houseOf(game, 2).projectPoints).toBeGreaterThanOrEqual(runnerUp + RULES.fairSecond);
  });

  it("clears a building and what it paid, and nothing else", () => {
    const game = start();
    const me = houseOf(game, 0);
    const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "building", project: "sun-field" } });
    const before = me.production.coins + me.production.heat + me.production.plants;
    act(game, 0, { type: "clear", hex });
    expect(game.hexes[hex]?.piece).toBeUndefined();
    expect(game.hexes[hex]?.owner).toBe(0);
    expect(me.production.coins + me.production.heat + me.production.plants).toBeLessThan(before);
    expect(check(game, 0, { type: "clear", hex: me.afc }).ok).toBe(false);
  });

  it("keeps rivals off the hexes touching your cities", () => {
    const game = start();
    const city = [...reachOf(game, 1)].find((hex) => { const at = game.hexes[hex]; return at?.terrain === "land" && at.owner < 0 && neighbours(game.grid, hex).some((n) => reachOf(game, 1).has(n) && game.hexes[n]?.owner === -1 && game.hexes[n]?.terrain === "land"); }) ?? -1;
    Object.assign(game.hexes[city] ?? {}, { owner: 0, piece: { kind: "city" } });
    reachChanged(game);
    const theirs = game.houses.slice(1).map((house) => house.afc);
    for (const hex of neighbours(game.grid, city)) if (!theirs.some((afc) => neighbours(game.grid, afc).includes(hex))) expect(rivalsReaching(game, 0, hex)).toEqual([]);
  });

  it("previews exactly what a placement will add to the score, and changes nothing", () => {
    const game = start();
    const me = houseOf(game, 0);
    me.resources.plants = 60;
    const hex = [...reachOf(game, 0)].find((i) => check(game, 0, { type: "forest", hex: i, pay: "plants" }).ok && rivalsReaching(game, 0, i).length === 0) ?? -1;
    const before = scoreOf(game, me).total;
    const promised = pointsIf(game, 0, hex, "forest");
    expect(scoreOf(game, me).total).toBe(before);
    act(game, 0, { type: "forest", hex, pay: "plants" });
    expect(scoreOf(game, me).total - before).toBe(promised);
  });

  it("raids a grown forest back to a plain one, unless its House is on watch", () => {
    const game = start();
    while (game.day < schemeDay(game)) endDay(game);
    const me = houseOf(game, 0);
    const spots = game.hexes.flatMap((at, i) => (at.terrain === "land" && at.owner < 0 ? [i] : [])).slice(0, 2);
    spots.forEach((hex, i) => Object.assign(game.hexes[hex] ?? {}, { owner: i + 1, piece: { kind: "forest", grown: true } }));
    houseOf(game, 2).guarded = true;
    const [open = -1, watched = -1] = spots;
    for (const hex of spots) { me.resources.coins = 200; act(game, 0, { type: "raid", hex }); }
    expect(game.hexes[open]?.piece?.grown).toBe(false);
    expect(game.hexes[watched]?.piece?.grown).toBe(true);
    expect(check(game, 0, { type: "raid", hex: watched })).toEqual({ ok: false, reason: ON_ALERT });
  });

  it("stops warning about floods once the oceans are full", () => {
    const game = start();
    const hex = game.basins[0]?.hexes.find((i) => game.hexes[i]?.terrain === "land") ?? -1;
    expect(poursUntilFlood(game, hex)).toBeGreaterThan(0);
    game.meters.oceans = game.goals.oceans;
    expect(poursUntilFlood(game, hex)).toBe(0);
  });

  it("counts a buyout towards the goal to claim hexes", () => {
    const game = start();
    const me = houseOf(game, 0);
    me.resources.coins = 200;
    const hex = [...reachOf(game, 0)].find((i) => game.hexes[i]?.terrain === "land" && game.hexes[i]?.owner === -1) ?? -1;
    Object.assign(game.hexes[hex] ?? {}, { owner: 1 });
    Object.assign(me, { charge: "claims" });
    me.today.claims = 1;
    act(game, 0, { type: "buyout", hex, bid: 5 });
    expect(endDay(game)).toContainEqual({ type: "charge", house: 0, charge: "claims" });
  });

  it("swaps the offered projects once a day, for a price", () => {
    const game = start();
    const me = houseOf(game, 0);
    me.resources.coins = 50;
    const before = [...me.offer];
    act(game, 0, { type: "redraw" });
    expect(me.offer).toHaveLength(before.length);
    expect(me.offer).not.toEqual(before);
    expect(me.resources.coins).toBe(50 - RULES.redrawCoins);
    expect(check(game, 0, { type: "redraw" })).toEqual({ ok: false, reason: "Once a day" });
    endDay(game);
    me.resources.coins = 50;
    expect(check(game, 0, { type: "redraw" }).ok).toBe(true);
  });

  it("has fair rivals sabotage only a House that is running away with it", () => {
    let seen = 0;
    for (const setup of [{}, { ruthless: true }]) {
      const game = start(setup);
      while (game.phase === "day") {
        const [first, second] = game.dawn.map((score, id) => ({ id, total: score.total })).sort((a, b) => b.total - a.total);
        const runaway = (first?.total ?? 0) - (second?.total ?? 0) >= RULES.runaway;
        for (const event of playRivals(game)) {
          if (event.type !== "struck" || event.project !== "sabotage") continue;
          seen += 1;
          if (!game.kind.ruthless) { expect(runaway).toBe(true); expect(event.target).toBe(first?.id); }
        }
        endDay(game);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("a defence that is always for sale", () => {
  it("stops strikes for one night, and costs more each time", () => {
    const game = newGame(5, undefined);
    landRivals(game);
    game.day = schemeDay(game);
    for (const house of game.houses) Object.assign(house, { resources: { coins: 200, plants: 0, heat: 0 } });
    const [me, rival] = [game.houses[0], game.houses[1]];
    if (!me || !rival) throw new Error("no House");
    act(game, 0, { type: "guard" });
    expect(me.resources.coins).toBe(200 - RULES.guard.coins);
    expect(check(game, 0, { type: "guard" })).toMatchObject({ ok: false, reason: "You are already on watch" });
    act(game, 1, { type: "sabotage", target: 0 });
    expect(me.struck.coins).toBe(0);
    expect(rival.struck.coins).toBe(RULES.sabotage.takes);
    // It holds until morning, so a new one is only for sale the day after.
    game.day += 1;
    expect(check(game, 0, { type: "guard" })).toMatchObject({ ok: true, cost: { coins: RULES.guard.coins + RULES.guard.rise } });
  });
});

describe("an economy worth building", () => {
  it("pays for every city and tower, and pays all Houses more as the planet comes alive", () => {
    const game = newGame(5, undefined);
    landRivals(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    const before = incomeOf(game, me).coins;
    const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "city" } });
    expect(incomeOf(game, me).coins).toBe(before + RULES.cityPays);
    Object.assign(game.hexes[hex] ?? {}, { piece: { kind: "city", grown: true } });
    expect(incomeOf(game, me).coins).toBe(before + RULES.cityPays + RULES.arcologyPays);
    Object.assign(game.meters, game.goals);
    expect(incomeOf(game, me).coins).toBe(before + RULES.cityPays + RULES.arcologyPays + RULES.trade);
  });

  it("pays less for sharing the lead for an award than for holding it alone", () => {
    const game = newGame(5, undefined);
    landRivals(game);
    Object.assign(game, { prizes: ["mayor"] });
    const [me, rival] = [game.houses[0], game.houses[1]];
    if (!me || !rival) throw new Error("no House");
    const land = game.hexes.flatMap((at, i) => (at.terrain === "land" && at.owner < 0 ? [i] : []));
    const city = (i: number, owner: number): void => { Object.assign(game.hexes[land[i] ?? 0] ?? {}, { owner, piece: { kind: "city" } }); };
    [0, 1].forEach((i) => city(i, 0));
    expect(scoreOf(game, me).awards).toBe(RULES.awardPoints[0]);
    [2, 3].forEach((i) => city(i, 1));
    expect([scoreOf(game, me).awards, scoreOf(game, rival).awards]).toEqual([RULES.awardTie, RULES.awardTie]);
  });
});

describe("what a hex would score", () => {
  it("sets award points apart, so a label can say why one city is worth so much", () => {
    const game = start();
    Object.assign(game, { prizes: ["mayor"] });
    const [award] = awardsOf(game);
    // One city already stands; a second is what takes the award for most cities.
    const free = [...reachOf(game, 0)].filter((i) => { const at = game.hexes[i]; return at?.terrain === "land" && at.basin < 0 && at.owner < 0; });
    Object.assign(game.hexes[free[0] ?? -1] ?? {}, { owner: 0, piece: { kind: "city" } });
    const hex = free[1] ?? -1;
    const gain = gainIf(game, 0, hex, "city");
    expect(award).toBeDefined();
    expect(gain.awards).toBe(RULES.awardPoints[0]);
    expect(gain.total - gain.awards).toBeGreaterThanOrEqual(RULES.cityPoints);
  });
});

describe("a leader who can always be fought", () => {
  const ready = (game: Game): House => { game.day = 6; const me = houseOf(game, 0); me.resources.coins = 200; return me; };
  it("lets you strike a leader who was just struck, for more coins, but nobody else", () => {
    // Playtest: the leader was off limits on both of the last two days, so the contest could not be fought for.
    const game = start();
    const me = ready(game);
    for (const house of game.houses) { house.alertUntil = 99; Object.assign(game.dawn[house.id] ?? {}, { total: house.id === 3 ? 50 : 40 }); }
    expect(check(game, 0, { type: "sabotage", target: 4 })).toEqual({ ok: false, reason: ON_ALERT });
    expect(check(game, 0, { type: "sabotage", target: 3 })).toMatchObject({ ok: true, cost: { coins: RULES.sabotage.coins + RULES.alertCoins } });
    act(game, 0, { type: "sabotage", target: 3 });
    expect(me.resources.coins).toBe(200 - RULES.sabotage.coins - RULES.alertCoins);
  });

  it("takes points at once on the last day, and backfires on a House on watch", () => {
    const game = start();
    const me = ready(game);
    game.lastDay = true;
    const [open, watching] = [houseOf(game, 3), houseOf(game, 4)];
    const before = [me, open, watching].map((house) => scoreOf(game, house).total);
    act(game, 0, { type: "sabotage", target: 3 });
    watching.guarded = true;
    act(game, 0, { type: "sabotage", target: 4 });
    expect([me, open, watching].map((house, i) => scoreOf(game, house).total - (before[i] ?? 0))).toEqual([-RULES.sabotage.points, -RULES.sabotage.points, 0]);
    expect(open.struck.coins).toBe(0);
  });
});

describe("a night watch", () => {
  it("stops every strike of the night it is needed, then is used up", () => {
    // Playtest: two rivals struck on the same night, and the watch let the second one through.
    const game = start();
    game.day = 6;
    const watching = houseOf(game, 3);
    Object.assign(game.dawn[3] ?? {}, { total: 99 });
    watching.guarded = true;
    for (const id of [1, 2]) { houseOf(game, id).resources.coins = 200; act(game, id, { type: "sabotage", target: 3 }); }
    expect(watching.struck.coins).toBe(0);
    expect([1, 2].map((id) => houseOf(game, id).struck.coins)).toEqual([RULES.sabotage.takes, RULES.sabotage.takes]);
    game.day += 1;
    act(game, 4, { type: "sabotage", target: 3 });
    expect(watching.struck.coins).toBe(RULES.sabotage.takes);
  });

  it("takes a share of what a rich House earns, so a strike still hurts late in a contest", () => {
    // Playtest: "Sabotage costs a rival 12 coins when they earn 70 or more. I felt like a mosquito."
    const game = newGame(5, undefined, { short: true });
    landRivals(game);
    const target = game.houses[3];
    if (!target) throw new Error("no House");
    expect(strikeLoss(game, target, SABOTAGE)).toBe(RULES.sabotage.takes);
    target.production.coins = 80;
    expect(strikeLoss(game, target, SABOTAGE)).toBe(Math.round(incomeOf(game, target).coins * RULES.strikeShare));
    expect(strikeLoss(game, target, SABOTAGE)).toBeGreaterThan(RULES.sabotage.takes * 2);
  });

  it("opens earlier among ruthless rivals", () => {
    const [fair, hard] = [newGame(5, undefined, { short: true }), newGame(5, undefined, { short: true, ruthless: true })];
    expect(schemeDay(hard)).toBeLessThan(schemeDay(fair));
  });

  it("says on the last day what a rival could still gain, from what everyone can see", () => {
    // Playtest: a rival on 96 finished on 137 and "nothing warned me".
    let inside = 0;
    let seen = 0;
    for (const seed of [3, 9]) {
      const game = newGame(seed, undefined, { short: true });
      landRivals(game);
      while (game.phase === "day" && !game.lastDay) { playRivals(game); endDay(game); }
      const told = game.houses.map((house) => ({ now: firmOf(scoreOf(game, house)), ...stillToCome(game, house) }));
      playRivals(game);
      endDay(game);
      for (const house of game.houses.slice(1)) { const entry = told[house.id]; if (!entry) continue; const gain = scoreOf(game, house).total - entry.now; seen += 1; if (gain >= entry.low - 3 && gain <= entry.high + 3) inside += 1; }
    }
    expect(inside / seen).toBeGreaterThan(0.7);
  });

  it("sends no relief to a House that leads on the points everyone sees", () => {
    // Playtest: "You lead by 2 points", and below it "You are well behind the leader, so relief ships brought you 3 coins."
    const game = newGame(7, undefined, { short: true });
    landRivals(game);
    while (game.day < RULES.relief.from) endDay(game);
    // One rival holds a stack of awards, which are only paid at the end.
    const rival = houseOf(game, 1);
    Object.assign(game, { prizes: ["landlord", "woodland", "industrialist", "keeper"] });
    const free = game.hexes.filter((hex) => hex.terrain === "land" && hex.owner < 0 && hex.basin < 0);
    free.slice(0, 14).forEach((hex, i) => Object.assign(hex, { owner: 1, piece: i < 11 ? { kind: "forest", grown: true } : { kind: "building", project: "deep-bore" } }));
    const me = houseOf(game, 0);
    me.rating += firmOf(scoreOf(game, rival)) - firmOf(scoreOf(game, me)) + 2;
    expect(scoreOf(game, rival).total - scoreOf(game, me).total).toBeGreaterThan(RULES.relief.gap);
    endDay(game);
    expect(me.relief).toBe(0);
    expect(forecast(game, 0)).toBeUndefined();
  });

  it("tells the player on the last day where they are heading, beside the likeliest winner", () => {
    const game = newGame(3, undefined, { short: true });
    landRivals(game);
    while (game.phase === "day" && !game.lastDay) { playRivals(game); endDay(game); }
    const before = forecast(game, 0);
    expect(before?.rival.id).toBeGreaterThan(0);
    expect(before?.theirs).toBeGreaterThan(firmOf(scoreOf(game, houseOf(game, before?.rival.id ?? 1))));
    houseOf(game, 0).projectPoints += 5;
    expect(forecast(game, 2)?.mine).toBe((before?.mine ?? 0) + 7);
  });
});
