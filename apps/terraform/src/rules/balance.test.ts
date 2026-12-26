import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { endDay, landRivals } from "./engine.js";
import { scoreOf, standings } from "./score.js";
import type { Game } from "./types.js";
import { newGame } from "./worldgen.js";

const GAMES = Number(process.env["BALANCE_GAMES"] ?? 12);
const FIRST_SEED = Number(process.env["BALANCE_SEED"] ?? 1000);

type Day = { coins: number; idle: number; orders: number; outbid: number; lost: number; meters: string };
const simulate = (seed: number): { game: Game; days: Day[]; habitable: boolean } => {
  const game = newGame(seed, undefined);
  landRivals(game);
  const days: Day[] = [];
  let habitable = false;
  while (game.phase === "day") {
    const placed = playRivals(game);
    const orders = placed.length + game.pending.warm.length + game.pending.pours.length + game.pending.sealed.length;
    const idle = game.houses.reduce((sum, house) => sum + house.manpower, 0) / 8;
    const coins = game.houses.reduce((sum, house) => sum + house.resources.coins, 0) / 8;
    const events = endDay(game);
    days.push({ coins, idle, orders: orders / 8, outbid: events.filter((e) => e.type === "outbid").length, lost: events.filter((e) => e.type === "flooded" && e.owner >= 0).length, meters: (["temperature", "oxygen", "oceans"] as const).map((m) => Math.round((100 * game.meters[m]) / game.goals[m])).join("/") });
    habitable = events.some((e) => e.type === "ended" && e.reason === "habitable");
  }
  return { game, days, habitable };
};

describe("a contest between eight AI Houses", () => {
  const runs = Array.from({ length: GAMES }, (_, i) => simulate(FIRST_SEED + i * 77));
  const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

  it("makes the planet habitable, at a pace that leaves room for a plan", () => {
    const lengths = runs.map((run) => run.days.length);
    expect(runs.filter((run) => run.habitable).length / runs.length).toBeGreaterThan(0.9);
    expect(mean(lengths)).toBeGreaterThanOrEqual(8);
    expect(mean(lengths)).toBeLessThanOrEqual(14);
  });

  it("stays close enough that the last days matter", () => {
    const gaps = runs.map((run) => { const table = standings(run.game); return (table[0]?.score.total ?? 0) - (table[1]?.score.total ?? 0); });
    expect(mean(gaps)).toBeLessThan(12);
  });

  it("prints a report when asked", () => {
    if (!process.env["BALANCE_GAMES"]) return;
    const wins = new Map<string, number>();
    const totals = new Map<string, number[]>();
    for (const run of runs) {
      const winner = standings(run.game)[0]?.house.traitId ?? "";
      wins.set(winner, (wins.get(winner) ?? 0) + 1);
      for (const house of run.game.houses) totals.set(house.traitId, [...(totals.get(house.traitId) ?? []), scoreOf(run.game, house).total]);
    }
    console.log(`days ${mean(runs.map((run) => run.days.length)).toFixed(1)} (${Math.min(...runs.map((r) => r.days.length))}-${Math.max(...runs.map((r) => r.days.length))}), habitable ${runs.filter((r) => r.habitable).length}/${runs.length}`);
    for (const [trait, scores] of totals) console.log(trait.padEnd(10), `wins ${wins.get(trait) ?? 0}`.padEnd(9), `mean ${mean(scores).toFixed(1)}`);
    console.log(`meters by day ${runs[0]?.days.map((d) => d.meters).join(" ")}`);
    for (let day = 0; day < 12; day += 1) {
      const at = runs.map((run) => run.days[day]).filter((d): d is Day => d !== undefined);
      if (at.length) console.log(`day ${day + 1}`, `coins left ${mean(at.map((d) => d.coins)).toFixed(0)}`, `manpower left ${mean(at.map((d) => d.idle)).toFixed(0)}`, `orders ${mean(at.map((d) => d.orders)).toFixed(1)}`, `outbid ${mean(at.map((d) => d.outbid)).toFixed(1)}`, `hexes lost ${mean(at.map((d) => d.lost)).toFixed(1)}`);
    }
    const parts = runs.flatMap((run) => { const top = standings(run.game)[0]; return top ? [top.score] : []; });
    console.log("winner", (["rating", "forests", "cities", "projects", "milestones", "awards", "total"] as const).map((key) => `${key} ${mean(parts.map((p) => p[key])).toFixed(1)}`).join(", "));
    console.log("gap to second", mean(runs.map((run) => { const t = standings(run.game); return (t[0]?.score.total ?? 0) - (t[1]?.score.total ?? 0); })).toFixed(1), "first to last", mean(runs.map((run) => { const t = standings(run.game); return (t[0]?.score.total ?? 0) - (t[7]?.score.total ?? 0); })).toFixed(1));
    console.log("meters", (["temperature", "oxygen", "oceans"] as const).map((m) => `${m} ${mean(runs.map((r) => r.game.meters[m] / r.game.goals[m])).toFixed(2)}`).join(" "), "landed", mean(runs.map((r) => r.game.houses.filter((h) => h.afc >= 0).length)));
  });
});
