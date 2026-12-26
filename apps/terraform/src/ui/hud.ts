import { check, dailyManpower, incomeOf, optionsLeft, share } from "../rules/engine.js";
import { standings } from "../rules/score.js";
import type { Game, Meter } from "../rules/types.js";
import { h, icon } from "./dom.js";
import { ordinal } from "./report.js";

export type Panel = "projects" | "planet" | "scores";

const METERS: readonly { readonly meter: Meter; readonly name: string; readonly color: string }[] = [
  { meter: "temperature", name: "Heat", color: "var(--fire)" },
  { meter: "oxygen", name: "Oxygen", color: "var(--leaf)" },
  { meter: "oceans", name: "Oceans", color: "var(--ice)" }
];

export const topBar = (game: Game, open: (panel: Panel) => void): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const full = dailyManpower(house);
  const income = incomeOf(game, house);
  return h("div", { class: "top" },
    h("div", { class: "row" },
      h("div", { class: "crew" }, h("span", {}, h("strong", {}, `Day ${game.day}`), h("span", {}, `${house.manpower} of ${full} manpower`)), h("div", { class: "bar" }, h("i", { style: `width:${(100 * house.manpower) / full}%` }))),
      h("div", { class: "purse" }, ...(["coins", "plants", "heat"] as const).map((resource) => h("span", {}, icon(resource, resource), String(house.resources[resource]), h("small", {}, `+${income[resource]}`))))),
    h("button", { class: "meters", label: "Open the planet panel", onclick: () => open("planet") }, ...METERS.map(({ meter, name, color }) => h("span", {}, `${name} ${Math.floor(share(game, meter) * 100)}%`, h("div", { class: "bar", style: `--fill:${color}` }, h("i", { style: `width:${share(game, meter) * 100}%` }))))));
};

export const navBar = (game: Game, open: (panel: Panel) => void, endDay: () => void): HTMLElement => {
  const house = game.houses[0];
  const playable = house?.hand.filter((project) => check(game, 0, { type: "play", project }).ok).length ?? 0;
  const rank = standings(game).findIndex((entry) => entry.house.id === 0) + 1;
  return h("nav", {},
    h("button", { onclick: () => open("projects") }, "Projects", playable > 0 && h("b", { label: `${playable} ready to play` }, String(playable))),
    h("button", { onclick: () => open("planet") }, "Planet"),
    h("button", { label: `Standings, you are ${ordinal(rank)}`, onclick: () => open("scores") }, `Rank ${rank}`),
    h("button", { class: optionsLeft(game, 0) ? "" : "main", onclick: endDay }, "End day"));
};

/** One line that says what to do next, for as long as it is useful. */
export const hintFor = (game: Game): string | undefined => {
  const house = game.houses[0];
  if (!house || game.day > 3) return undefined;
  const mine = game.hexes.filter((hex) => hex.owner === 0).length + game.pending.sealed.filter((order) => order.house === 0).length;
  if (game.day === 1 && mine <= 1 && house.hand.length === 0) return "Tap a hex inside your white outline to build. Drag to look around.";
  if (game.day === 1 && house.hand.length === 0 && house.offer.length > 0) return "Open Projects to keep one of today's offers.";
  if (!optionsLeft(game, 0)) return "Nothing left you can afford. End the day.";
  if (game.day === 2) return "Blue hexes flood next. Pour water from Planet, and mind your own ground.";
  if (game.day === 3) return "Forests beside a city score twice: once each, and once for the city.";
  return undefined;
};
