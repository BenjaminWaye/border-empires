import { traitOf } from "../rules/content.js";
import { standings } from "../rules/score.js";
import { stillToCome, threatOf } from "../rules/threat.js";
import type { Game } from "../rules/types.js";
import { h } from "./dom.js";
import { portrait } from "./faces.js";

type RaceDeps = { /** Points of the player's own that are certain to come tonight. */ readonly extra?: number; readonly open?: (id: number) => void; /** Only this many Houses: the player and whoever is closest. */ readonly few?: number; /** On the last day, what each rival could still gain. */ readonly threats?: boolean };

/** What a House gained yesterday, so its pace shows before it is too late to answer. */
const grew = (game: Game, id: number): string => { const [now, before] = [game.dawn[id], game.yesterday[id]]; return !game.lastDay && game.phase === "day" && game.day >= 3 && now && before && now.total > before.total ? `+${now.total - before.total}` : ""; };

/** Everyone's points as bars, best first: the whole race at a glance. */
export const raceBars = (game: Game, { extra = 0, open, few, threats }: RaceDeps = {}): HTMLElement => {
  const table = standings(game).map((entry) => ({ ...entry, points: entry.score.total + (entry.house.id === 0 ? extra : 0) })).sort((a, b) => b.points - a.points);
  const most = Math.max(1, ...table.map(({ points }) => points));
  /** With room for only a few: the player, whoever leads, and then whoever could still end highest. */
  const danger = (entry: (typeof table)[number]): number => (entry.house.id === 0 || entry === table[0] ? Infinity : threats ? threatOf(game, entry.house) : entry.points);
  const shown = few === undefined ? table : [...table].sort((a, b) => danger(b) - danger(a) || 0).slice(0, few).sort((a, b) => table.indexOf(a) - table.indexOf(b));
  return h("div", { class: `finishes${threats ? " threats" : ""}` }, ...shown.map(({ house, points }) => {
    const inside = [portrait(house.traitId, "calm", 32), h("span", {}, house.id === 0 ? "You" : house.name.replace("House ", "")), h("div", { class: "bar", style: "--fill:var(--house)" }, h("i", { style: `width:${(100 * points) / most}%` })), h("strong", {}, String(points)), h("small", { class: "last" }, threats && house.id > 0 ? `+${stillToCome(game, house).low} to ${stillToCome(game, house).high}` : grew(game, house.id))];
    const look = { class: `finish${house.id === 0 ? " me" : ""}`, style: `--house:${traitOf(house.traitId).color}` };
    return open ? h("button", { ...look, onclick: () => open(house.id) }, ...inside) : h("div", look, ...inside);
  }));
};
