import { describe, expect, it } from "vitest";
import { check, costIn, landRivals, reachOf } from "../rules/engine.js";
import { newGame } from "../rules/worldgen.js";
import { bidRoom } from "./hexSheet.js";

describe("what can be bid", () => {
  it("never counts the coins the order itself will take", () => {
    // Playtest: "Low, Fair and Sure all said Bid 4. I bid 4, then lost to a bid of 3."
    const game = newGame(3, "verdant", { short: true });
    landRivals(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    Object.assign(me.resources, { coins: 5, plants: 0 });
    const hex = [...reachOf(game, 0)].find((at) => check(game, 0, { type: "claim", hex: at }).ok) ?? -1;
    const price = costIn(game, me, { type: "claim", hex }).coins ?? 0;
    expect(price).toBeGreaterThan(0);
    expect(bidRoom(game, hex)).toBe(5 - price);
  });
});
