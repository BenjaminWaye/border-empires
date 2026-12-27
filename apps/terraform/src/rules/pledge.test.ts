import { describe, expect, it } from "vitest";
import { endText, soonestEnd } from "../ui/endClock.js";
import { projectOf, RULES } from "./content.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { legaciesOf, legacyFull, legacyPoints, pledgeDay } from "./visions.js";
import { newGame } from "./worldgen.js";

const start = (setup = {}): { game: Game; me: House; rival: House } => {
  const game = newGame(7, "verdant", setup);
  landRivals(game);
  const [me, rival] = game.houses;
  if (!me || !rival) throw new Error("no House");
  return { game, me, rival };
};

describe("pledging a legacy", () => {
  it("opens on its day, can't be changed, is never halved, and loses only its bonus to a rival with more", () => {
    const { game, me, rival } = start({ short: true });
    Object.assign(game, { legacies: ["archive", "guild", "reserve"] });
    me.played = Array.from({ length: 6 }, () => ({ id: "aquifer", points: 0 }));
    expect(check(game, 0, { type: "legacy", legacy: "archive" }).ok).toBe(false);
    while (game.day < pledgeDay(game)) endDay(game);
    expect(act(game, 0, { type: "legacy", legacy: "archive" })).toContainEqual({ type: "pledged", house: 0, legacy: "archive" });
    expect(check(game, 0, { type: "legacy", legacy: "guild" }).ok).toBe(false);
    const archive = legaciesOf(game).find(({ id }) => id === "archive");
    if (!archive) throw new Error("no archive");
    expect(legacyPoints(game, me)).toBe(legacyFull(game, me, archive) + RULES.pledgeBonus);
    rival.played = Array.from({ length: 9 }, () => ({ id: "aquifer", points: 0 }));
    rival.legacy = "archive";
    expect(legacyPoints(game, me)).toBe(legacyFull(game, me, archive));
  });
});

describe("a second storey", () => {
  it("doubles what a building pays, scores, and is all taken back when the site is cleared", () => {
    const { game, me } = start();
    const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    const before = me.production.coins;
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "building", project: "ore-works" }, claimedOn: 0 });
    const pays = projectOf("ore-works").production?.coins ?? 0;
    me.production.coins += pays;
    me.resources.coins = 100;
    const points = scoreOf(game, me).total;
    act(game, 0, { type: "grow", hex });
    expect(me.production.coins).toBe(before + 2 * pays);
    expect(scoreOf(game, me).total).toBe(points + RULES.growBuilding.points);
    expect(check(game, 1, { type: "raid", hex }).ok).toBe(false);
    act(game, 0, { type: "clear", hex });
    expect(me.production.coins).toBe(before);
  });
});

describe("the end clock", () => {
  it("says a finished planet still waits for the first day a contest may end", () => {
    const { game } = start();
    Object.assign(game.meters, game.goals);
    game.day = RULES.earliestEnd.full - 2;
    expect(soonestEnd(game)).toBe(RULES.earliestEnd.full);
    expect(endText(game)).toContain(`The last day is day ${RULES.earliestEnd.full}`);
  });
  it("is never later than the day the contest really ends", () => {
    const { game } = start({ short: true });
    const said: number[] = [];
    while (!game.lastDay) { said.push(soonestEnd(game)); endDay(game); }
    expect(Math.max(...said)).toBeLessThanOrEqual(game.day);
  });
});
