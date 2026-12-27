import { describe, expect, it } from "vitest";
import { playDay, playRivals } from "./ai.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { handOver } from "./ground.js";
import { announce, endDayInTheOpen, intentToday } from "./intents.js";
import { reachOf } from "./reach.js";
import { RULES } from "./content.js";
import { settleStand, standTarget } from "./stands.js";
import type { Game, House } from "./types.js";
import { newGame } from "./worldgen.js";

const start = (seed: number, kind = {}): Game => { const game = newGame(seed, "verdant", { short: true, ...kind }); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("no House"); return house; };

describe("a rival's plan, shown at dawn", () => {
  it("is for ground the player can reach too, and is kept", () => {
    let seen = 0;
    for (let seed = 1; seed <= 4; seed += 1) {
      const game = start(seed);
      while (game.phase === "day" && !game.lastDay) {
        const intent = intentToday(game);
        if (intent) {
          seen += 1;
          expect(reachOf(game, 0).has(intent.hex)).toBe(true);
          const twin = structuredClone(game);
          playDay(twin, intent.house);
          expect(twin.pending.sealed.some(({ house, hex }) => house === intent.house && hex === intent.hex)).toBe(true);
        }
        playRivals(game);
        endDayInTheOpen(game);
      }
    }
    expect(seen).toBeGreaterThan(3);
  });

  it("changes nothing by being looked for", () => {
    const game = start(3);
    while (game.day < 4) endDay(game);
    const before = JSON.stringify({ ...game, intent: undefined });
    announce(game);
    expect(JSON.stringify({ ...game, intent: undefined })).toBe(before);
  });
});

describe("a last stand", () => {
  const lastDay = (): Game => {
    const game = start(2);
    game.lastDay = true;
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 1 ? 90 : id === 0 ? 70 : 60 }));
    houseOf(game, 0).resources.coins = 60;
    return game;
  };
  it("takes points from the leader, or costs some if the leader is on watch", () => {
    for (const guarded of [false, true]) {
      const game = lastDay();
      const [me, leader] = [houseOf(game, 0), houseOf(game, 1)];
      const before = [me.projectPoints, leader.projectPoints] as const;
      act(game, 0, { type: "stand" });
      leader.guarded = guarded;
      settleStand(game, []);
      expect(me.projectPoints - before[0]).toBe(guarded ? -RULES.stand.risk : RULES.stand.points);
      expect(leader.projectPoints - before[1]).toBe(guarded ? 0 : -RULES.stand.points);
    }
  });
  it("is only for a House well behind", () => {
    const game = lastDay();
    game.dawn = game.dawn.map((score) => ({ ...score, total: 85 }));
    expect(standTarget(game, 0)).toBeUndefined();
    expect(check(game, 0, { type: "stand" }).ok).toBe(false);
  });
});

describe("the later days", () => {
  it("open more ground, and turn spare plants into points", () => {
    const game = start(2);
    while (game.day < 5) { if (game.day === 4) houseOf(game, 0).resources.plants = 0; endDay(game); }
    const me = houseOf(game, 0);
    me.resources.plants = RULES.sendPlants;
    const before = me.projectPoints;
    act(game, 0, { type: "send" });
    expect(me.projectPoints).toBe(before + 1);
    expect(check(game, 0, { type: "send" }).ok).toBe(false);
  });
  it("still count a project for whoever played it after its building is taken", () => {
    const game = start(2);
    const [me, rival] = [houseOf(game, 0), houseOf(game, 1)];
    me.played.push({ id: "world-archive", points: 5 });
    me.projectPoints = 5;
    handOver({ kind: "building", project: "world-archive" }, me, rival);
    expect([me.played.length, me.projectPoints, rival.projectPoints]).toEqual([1, 0, 5]);
    handOver({ kind: "building", project: "world-archive" }, rival, me);
    expect([me.played.length, me.projectPoints, rival.projectPoints]).toEqual([1, 5, 0]);
  });
});

it("leaves every milestone open until the third night, so none is won by landing well", () => {
  const game = start(1);
  for (const house of game.houses) house.rating = 60;
  endDay(game);
  expect(Object.keys(game.milestones)).toEqual([]);
});
