import { traitOf } from "../rules/content.js";
import { firmOf, standings } from "../rules/score.js";
import { stillToCome } from "../rules/threat.js";
import type { Game } from "../rules/types.js";
import { h } from "./dom.js";
import { portrait } from "./faces.js";

type RaceDeps = { /** Points of the player's own that are certain to come tonight. */ readonly extra?: number; readonly open?: (id: number) => void; /** Only this many Houses: the player and whoever is closest. */ readonly few?: number; /** On the last day, what each rival could still gain in place of its awards. */ readonly threats?: boolean };

/** Everyone's points as bars, best first: the whole race at a glance. What awards would add stands apart. */
export const raceBars = (game: Game, { extra = 0, open, few, threats }: RaceDeps = {}): HTMLElement => {
  const table = standings(game).map((entry, place) => ({ ...entry, place, points: firmOf(entry.score) + (entry.house.id === 0 ? extra : 0) }));
  const most = Math.max(1, ...table.map(({ points }) => points));
  const mine = table.findIndex(({ house }) => house.id === 0);
  const from = few === undefined ? 0 : Math.max(0, Math.min(table.length - few, mine - Math.floor(few / 2)));
  return h("div", { class: `finishes${threats ? " threats" : ""}` }, ...table.slice(from, few === undefined ? undefined : from + few).map(({ house, score, points }) => {
    const inside = [portrait(house.traitId, "calm", 32), h("span", {}, house.id === 0 ? "You" : house.name.replace("House ", "")), h("div", { class: "bar", style: "--fill:var(--house)" }, h("i", { style: `width:${(100 * points) / most}%` })), h("strong", {}, String(points)), h("small", { class: "last" }, threats && house.id > 0 ? `+${stillToCome(game, house).low} to ${stillToCome(game, house).high}` : score.awards ? `+${score.awards}` : "")];
    const look = { class: `finish${house.id === 0 ? " me" : ""}`, style: `--house:${traitOf(house.traitId).color}` };
    return open ? h("button", { ...look, onclick: () => open(house.id) }, ...inside) : h("div", look, ...inside);
  }));
};
