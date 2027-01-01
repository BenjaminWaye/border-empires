import { stepsOrdered } from "../rules/threat.js";
import { describe, expect, it } from "vitest";
import { RULES, TRAITS } from "../rules/content.js";
import { endDay, landRivals } from "../rules/engine.js";
import { neighbours } from "../rules/hex.js";
import { reachChanged } from "../rules/reach.js";
import { scoreOf } from "../rules/score.js";
import { newGame } from "../rules/worldgen.js";
import { tauntOf } from "./faces.js";
import { aheadOf, gainOf, linesOf, briefly } from "./report.js";

describe("morning report", () => {
  it("names a rival's strike and what it cost", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    const { lines } = linesOf(game, [{ type: "struck", house: 2, target: 0, project: "embargo" }]);
    const line = lines.find(({ text }) => text.includes("trade embargo"));
    expect(line?.tone).toBe("bad");
    expect(line?.text).toContain("you lose 14 coins");
  });

  it("adds up: the parts of a gain match its total", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter];
    const spare = game.hexes.flatMap((hex, i) => (hex.terrain === "land" && hex.owner < 0 && hex.basin < 0 ? [i] : [])).slice(0, 12);
    for (const hex of spare) Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" } });
    endDay(game);
    const { total, parts } = gainOf(game, 0);
    const sum = [...parts.matchAll(/([+−])(\d+)/g)].reduce((all, [, sign, n]) => all + (sign === "+" ? 1 : -1) * Number(n), 0);
    expect(total).toBeGreaterThan(0);
    expect(sum).toBe(total);
  });
});

describe("what the morning card says first", () => {
  it("quotes a rival about the news it shows, not about another rival's deed", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    const struck = { type: "struck", house: 2, target: 0, project: "embargo" } as const;
    const flood = { type: "flooded", hex: 4, basin: 0, owner: 0, by: 5, lost: { kind: "forest" }, refund: 0 } as const;
    const { lines, quote } = linesOf(game, [struck, flood]);
    expect(lines[0]?.text).toContain("trade embargo");
    expect(quote?.house).toBe(2);
    expect(linesOf(game, [flood, struck]).quote).toEqual({ house: 5, kind: "flooded" });
  });

  it("puts your own losses ahead of rivals' milestones", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    const { lines } = linesOf(game, [{ type: "milestone", house: 3, milestone: "shaper" }, { type: "lapsed", house: 0, hex: 4 }]);
    expect(lines[0]?.text).toContain("ran out");
  });
});

describe("the race counter", () => {
  it("counts planet steps as soon as they are ordered", () => {
    const game = newGame(3, undefined);
    game.pending.warm.push(0, 2);
    game.pending.pours.push({ basin: 0, house: 0 });
    expect(stepsOrdered(game)).toBe(2);
  });
});

describe("saying who did what", () => {
  it("reports how the player's own strike landed, and only calls a leader a leader", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    const { lines } = linesOf(game, [{ type: "raided", house: 0, target: 2, hex: 4, kind: "forest", points: 2, turned: false }]);
    expect(lines.map(({ text }) => text).join(" ")).toContain(`You burned a wild forest of ${game.houses[2]?.name}`);
    game.yesterday = game.houses.map((house) => ({ ...scoreOf(game, house), total: house.id === 0 ? 10 : 40 }));
    const hit = [{ type: "struck", house: 2, target: 0, project: "embargo" }] as const;
    expect(linesOf(game, hit).quote?.kind).toBe("struck");
    game.yesterday = game.houses.map((house) => ({ ...scoreOf(game, house), total: house.id === 0 ? 60 : 40 }));
    expect(linesOf(game, hit).quote?.kind).toBe("leader");
  });
});

describe("rival voices", () => {
  it("gives every House words of its own", () => {
    // Playtest: three different leaders all said "First. Write it down."
    for (const kind of ["leading", "milestone", "flooded", "hurt", "outbid"] as const) {
      const own = TRAITS.map((trait) => tauntOf(kind, 4, trait.id, 0));
      expect(new Set(own).size).toBe(TRAITS.length);
    }
  });
});

describe("the last morning", () => {
  it("says what the night took before anything is pressed", () => {
    // Playtest: "I went to bed leading on 130 and woke up 6th on 123. It never said what I lost."
    const game = newGame(3, undefined);
    landRivals(game);
    game.lastDay = true;
    const { lines } = linesOf(game, [{ type: "flooded", hex: 4, basin: 0, owner: 0, by: -1, lost: { kind: "forest", grown: true }, refund: 0 }]);
    const shown = briefly(lines, true).shown.map(({ text }) => text);
    expect(shown.some((text) => text.startsWith("The rising sea flooded your"))).toBe(true);
  });
});

describe("a busy morning", () => {
  it("opens with the points and the losses, and keeps good news for later when a strike is announced", () => {
    // Playtest: "The morning card is a wall of text."
    const lines = [{ text: "You gained 9 points: planet +9.", tone: "good" as const }, { text: "The rising sea flooded your forest.", tone: "bad" as const }, { text: "Your water took 1 of House Merrow's hexes.", tone: "good" as const }, { text: "Polar ice melted." }];
    expect(briefly(lines, true).shown).toHaveLength(2);
    expect(briefly(lines, true).rest).toHaveLength(2);
    expect(briefly(lines, false).shown).toHaveLength(3);
  });

  it("warns of a takeover before the day starts, however much else there is to say", () => {
    // Playtest: "Rivals took a finished forest of mine on two mornings running. I hadn't noticed a warning for either."
    const game = newGame(7, undefined);
    landRivals(game);
    while (game.day < RULES.takeover.from) endDay(game);
    const hex = 5 * game.grid.width + 10;
    const put = (at: number, owner: number): void => { Object.assign(game.hexes[at] ?? {}, { terrain: "land", basin: -1, owner, piece: { kind: "forest" } }); };
    put(hex, 0);
    for (const near of neighbours(game.grid, hex)) put(near, 2);
    for (const house of game.houses) house.resources.coins = 90;
    reachChanged(game);
    expect(aheadOf(game)).toContainEqual({ text: expect.stringContaining("could take over your forest tonight"), tone: "bad" });
  });
});
