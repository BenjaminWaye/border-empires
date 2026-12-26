import { describe, expect, it } from "vitest";
import { endDay, landRivals } from "../rules/engine.js";
import { newGame } from "../rules/worldgen.js";
import { stepsOrdered } from "./hud.js";
import { gainOf, linesOf } from "./report.js";

describe("morning report", () => {
  it("names a rival's strike and what it cost", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    const { lines } = linesOf(game, [{ type: "struck", house: 2, target: 0, project: "embargo" }]);
    const line = lines.find(({ text }) => text.includes("trade embargo"));
    expect(line?.tone).toBe("bad");
    expect(line?.text).toContain("you lose 14 coins");
  });

  it("adds up: the parts of a gain match its total, awards included on the last morning", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    for (const meter of ["temperature", "oxygen", "oceans"] as const) game.meters[meter] = game.goals[meter];
    Object.assign(game, { prizes: ["landlord"] });
    const spare = game.hexes.flatMap((hex, i) => (hex.terrain === "land" && hex.owner < 0 && hex.basin < 0 ? [i] : [])).slice(0, 12);
    for (const hex of spare) Object.assign(game.hexes[hex] ?? {}, { owner: 0 });
    endDay(game);
    const { total, parts } = gainOf(game, 0);
    const sum = [...parts.matchAll(/([+−])(\d+)/g)].reduce((all, [, sign, n]) => all + (sign === "+" ? 1 : -1) * Number(n), 0);
    expect(total).toBeGreaterThan(0);
    expect(sum).toBe(total);
  });
});

describe("awards changing hands", () => {
  it("names who took an award from you, with both counts", () => {
    const game = newGame(3, undefined);
    landRivals(game);
    Object.assign(game, { prizes: ["mayor"] });
    const land = game.hexes.flatMap((hex, i) => (hex.terrain === "land" && hex.owner < 0 && hex.basin < 0 ? [i] : []));
    const city = (hex: number | undefined, owner: number): void => { Object.assign(game.hexes[hex ?? 0] ?? {}, { owner, piece: { kind: "city" } }); };
    [0, 1].forEach((i) => city(land[i], 0));
    expect(endDay(game)).toContainEqual({ type: "award", award: "mayor", house: 0, from: 0, to: 5 });
    [2, 3, 4].forEach((i) => city(land[i], 5));
    const events = endDay(game);
    const lost = linesOf(game, events).lines.find(({ text }) => text.includes("passed you for an award"));
    expect(lost?.text).toContain(game.houses[5]?.name);
    expect(lost?.text).toContain("3 to your 2");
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
    expect(quote).toEqual({ house: 2, kind: "struck" });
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
