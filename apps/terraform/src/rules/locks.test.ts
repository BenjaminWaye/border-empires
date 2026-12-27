import { describe, expect, it } from "vitest";
import { projectOf, RULES } from "./content.js";
import { act, check, costOf, landRivals } from "./engine.js";
import { justOpened, lockOf } from "./locks.js";
import { newGame } from "./worldgen.js";

const start = () => {
  const game = newGame(7, "engineers", { short: true });
  landRivals(game);
  const me = game.houses[0];
  if (!me) throw new Error("no House");
  me.resources.coins = 100;
  return { game, me };
};
const FIVE = ["ore-works", "grassland", "deep-bore", "lichen", "sun-field"];

describe("a hand of projects", () => {
  // The owner: "I am not sure about paying to keep a card. Maybe pay if you want to keep more than a max cap like 5?"
  it("keeps five for nothing, and charges for each one beyond", () => {
    const { game, me } = start();
    me.hand = FIVE.slice(0, RULES.freeHand - 1);
    me.offer = ["herds", "songbirds"];
    act(game, 0, { type: "keep", project: "herds" });
    expect(me.resources.coins).toBe(100);
    expect(me.hand).toHaveLength(RULES.freeHand);
    expect(costOf(me, { type: "keep", project: "songbirds" })).toEqual({ coins: RULES.keepCoins });
    act(game, 0, { type: "keep", project: "songbirds" });
    expect(me.resources.coins).toBe(100 - RULES.keepCoins);
  });

  it("holds a card until the planet is ready for it, and says when it opens", () => {
    const { game, me } = start();
    me.hand = ["open-air"];
    me.offer = [];
    const card = projectOf("open-air");
    const needed = Math.ceil((card.needs?.oxygen ?? 0) * game.goals.oxygen - 1e-9);
    game.meters.oxygen = needed - 2;
    game.metersBefore = { ...game.meters };
    expect(lockOf(game, card)).toMatchObject({ meter: "oxygen", steps: 2 });
    expect(check(game, 0, { type: "play", project: "open-air" }).ok).toBe(false);
    expect(justOpened(game, me)).toEqual([]);
    game.meters.oxygen = needed;
    expect(lockOf(game, card)).toBeUndefined();
    expect(check(game, 0, { type: "play", project: "open-air" }).ok).toBe(true);
    expect(justOpened(game, me).map(({ project }) => project.id)).toEqual(["open-air"]);
  });

  it("opens a card on exactly the step its bar promises, for every card that waits", () => {
    const { game } = start();
    for (const id of ["first-rain", "warm-currents", "orchards", "river-trade", "open-air", "great-migration"]) {
      const lock = lockOf(game, projectOf(id));
      if (!lock) throw new Error(`${id} should be locked on the first day`);
      game.meters[lock.meter] += lock.steps - 1;
      expect(lockOf(game, projectOf(id))?.steps, id).toBe(1);
      game.meters[lock.meter] += 1;
      expect(lockOf(game, projectOf(id)), id).toBeUndefined();
      game.meters[lock.meter] = 0;
    }
  });
});
