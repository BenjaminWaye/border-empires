import { standLoss } from "./risk.js";
import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { hatchPlot, markFor, plotCost, plotsTonight } from "./plots.js";
import { RULES } from "./content.js";
import { forecast } from "./threat.js";
import { scoreOf } from "./score.js";
import type { Game } from "./types.js";
import { newGame } from "./worldgen.js";

/** Day 5, the player leading by a little and owning one arcology. */
const start = (kind = {}): { game: Game; hex: number } => {
  const game = newGame(6, "verdant", { short: true, ...kind });
  landRivals(game);
  while (game.day < 5) endDay(game);
  const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0 && at.basin < 0);
  Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "city", grown: true } });
  game.plots = undefined;
  const me = game.houses[0];
  if (!me) throw new Error("no House");
  const score = scoreOf(game, me);
  game.dawn = game.houses.map((_, id) => ({ ...score, total: 60 - id }));
  hatchPlot(game);
  for (const house of game.houses) house.resources.coins = 80;
  return { game, hex };
};

describe("plots against the player", () => {
  it("are seen at dawn, made by whoever is closest, and carried out that night", () => {
    const { game, hex } = start();
    expect(plotsTonight(game)).toEqual([{ house: 1, day: 5, hex }]);
    const events = playRivals(game);
    expect(events).toContainEqual(expect.objectContaining({ type: "raided", house: 1, target: 0, hex, turned: false }));
    expect(game.hexes[hex]?.piece?.grown).toBe(false);
  });

  it("run into a night watch posted after they were seen", () => {
    const { game, hex } = start();
    act(game, 0, { type: "guard", what: "land" });
    expect(playRivals(game)).toContainEqual(expect.objectContaining({ type: "raided", house: 1, target: 0, turned: true }));
    expect(game.hexes[hex]?.piece?.grown).toBe(true);
  });

  it("can be bought off once a day, for coins the plotter keeps, unless it is out for revenge", () => {
    // Playtest: "Two threats at once and only one night watch."
    const { game, hex } = start();
    act(game, 0, { type: "truce", target: 1 });
    expect(game.houses[1]?.resources.coins).toBe(80 + RULES.truceCoins);
    expect(plotsTonight(game)).toEqual([]);
    expect(check(game, 0, { type: "truce", target: 1 }).ok).toBe(false);
    playRivals(game);
    expect(game.hexes[hex]?.piece?.grown).toBe(true);
    const angry = start().game;
    angry.plots = [{ house: 1, day: 5, grudge: true }];
    expect(check(angry, 0, { type: "truce", target: 1 }).ok).toBe(false);
  });

  it("can be turned on another rival, for a price", () => {
    // Playtest: "More ways to hurt people than burn, blackout and sabotage. Pay one rival to hit another."
    const { game, hex } = start();
    const mark = markFor(game, 1);
    if (!mark) throw new Error("nobody to send them after");
    expect(mark.id).toBe(2);
    expect(check(game, 0, { type: "truce", target: 1, onto: 0 }).ok).toBe(false);
    expect(check(game, 0, { type: "truce", target: 1, onto: 1 }).ok).toBe(false);
    act(game, 0, { type: "truce", target: 1, onto: mark.id });
    expect(game.houses[0]?.resources.coins).toBe(80 - RULES.hireCoins);
    const strikes = playRivals(game).filter((event) => (event.type === "raided" || event.type === "struck") && event.house === 1);
    expect(strikes[0]).toMatchObject({ target: mark.id, hired: true });
    expect(game.hexes[hex]?.piece?.grown).toBe(true);
  });

  it("never happen to a player whose rivals are gentle, or who is far from the lead of a fair contest", () => {
    expect(plotsTonight(start({ gentle: true }).game)).toEqual([]);
    const { game } = start();
    game.plots = undefined;
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 0 ? 10 : 60 }));
    hatchPlot(game);
    expect(plotsTonight(game)).toEqual([]);
  });

  it("come in pairs among ruthless rivals, one for land and one for coins, and a watch stops only one", () => {
    // Playtest: "defence is solved by one button".
    const { game, hex } = start({ ruthless: true });
    expect(plotsTonight(game)).toEqual([{ house: 1, day: 5, hex }, { house: 2, day: 5 }]);
    act(game, 0, { type: "guard", what: "land" });
    const events = playRivals(game).filter((event) => (event.type === "raided" || event.type === "struck") && event.target === 0);
    expect(events).toHaveLength(2);
    expect(events).toContainEqual(expect.objectContaining({ type: "raided", house: 1, turned: true }));
    expect(events.find(({ type }) => type === "struck")).not.toHaveProperty("turned");
  });

  it("count a last stand among what the leader could lose on the last night", () => {
    // Playtest: "The bar said 3 at risk. I finished 6 down: Aurelin's last stand took them."
    const { game } = start({ ruthless: true });
    game.lastDay = true;
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 0 ? 100 : 60 }));
    for (const house of game.houses) house.resources.coins = 60;
    expect(standLoss(game)).toBe(RULES.stand.points);
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 0 ? 100 : 101 - RULES.stand.behind }));
    expect(standLoss(game)).toBe(0);
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 0 ? 100 : 60 }));
    act(game, 0, { type: "guard", what: "land" });
    expect(standLoss(game)).toBe(0);
  });

  it("cost exactly what was announced", () => {
    // Playtest: "I could not price the watch until it was too late."
    const { game } = start();
    game.plots = [{ house: 1, day: 5 }];
    const [plot] = plotsTonight(game);
    const said = plot && plotCost(game, plot);
    const hit = playRivals(game).find((event) => event.type === "struck" && event.target === 0);
    expect(hit).toMatchObject({ coins: said?.coins });
  });

  it("are the only strikes a player ever meets", () => {
    for (const setup of [{}, { ruthless: true }]) {
      const game = newGame(12, undefined, { short: true, ...setup });
      landRivals(game);
      while (game.phase === "day") {
        const plotters = plotsTonight(game).map(({ house }) => house);
        for (const event of playRivals(game)) if ((event.type === "struck" || event.type === "raided") && event.target === 0) expect(plotters).toContain(event.house);
        endDay(game);
      }
    }
  });

  it("count in the last day's forecast until a watch stands against them", () => {
    // Playtest: "It said Heading for 147 and I finished on 138. Seven of those points were strikes announced that morning."
    const { game, hex } = start();
    game.lastDay = true;
    game.plots = [{ house: 1, day: 5, hex }, { house: 2, day: 5 }];
    expect(forecast(game)?.atStake).toBe(RULES.growCity.points + RULES.sabotage.points);
    act(game, 0, { type: "guard", what: "land" });
    expect(forecast(game)?.atStake).toBe(RULES.sabotage.points);
  });
});
