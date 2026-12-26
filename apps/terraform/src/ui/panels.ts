import { projectOf, RULES, traitOf, type Project } from "../rules/content.js";
import { basinRoom, check, costOf, share } from "../rules/engine.js";
import { AWARDS, awardPoints, MILESTONES, standings } from "../rules/score.js";
import type { Action, Game, Meter } from "../rules/types.js";
import { costChips, count, h, sheet } from "./dom.js";

export type PanelDeps = {
  readonly game: Game;
  readonly order: (action: Action) => void;
  readonly close: () => void;
  readonly pickHexFor: (project: string) => void;
  readonly pickBasinFor: (project: string) => void;
  readonly lookAt: (hex: number) => void;
};

const KINDS: Record<Project["kind"], string> = { event: "Event", building: "Building", life: "Life", module: "AFC module" };
const METERS: Record<Meter, string> = { temperature: "temperature", oxygen: "oxygen", oceans: "oceans" };
const needText = (project: Project): string => [
  ...Object.entries(project.needs ?? {}).map(([meter, value]) => `Needs ${METERS[meter as Meter]} at ${Math.round(value * 100)}%.`),
  ...Object.entries(project.before ?? {}).map(([meter, value]) => `Only until ${METERS[meter as Meter]} reaches ${Math.round(value * 100)}%.`)
].join(" ");

export const projectsPanel = ({ game, order, close, pickHexFor, pickBasinFor }: PanelDeps): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const card = (id: string, held: boolean): HTMLElement => {
    const project = projectOf(id);
    const action: Action = { type: "play", project: id };
    const needs = needText(project);
    const verdict = check(game, 0, project.pours ? { ...action, basin: game.basins.findIndex((_, i) => basinRoom(game, i) > 0) } : action);
    // A building's only open question is where it goes, so it is always worth trying the map.
    const blocked = held && !verdict.ok && !(project.kind === "building" && /hex/i.test(verdict.reason)) ? verdict.reason : undefined;
    const keep = check(game, 0, { type: "keep", project: id });
    const play = (): void => { if (project.kind === "building") pickHexFor(id); else if (project.pours) pickBasinFor(id); else order(action); };
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("div", {}, h("h3", {}, project.name), h("small", {}, KINDS[project.kind])), costChips(costOf(house, action))),
      h("p", {}, project.text, needs ? h("span", { class: verdict.ok || !held ? "" : "bad" }, ` ${needs}`) : undefined),
      held
        ? h("button", { class: blocked ? "" : "main", disabled: blocked !== undefined, onclick: play }, blocked ?? (project.kind === "building" ? "Choose a hex" : project.pours ? "Choose a basin" : project.kind === "module" ? "Dock to the AFC" : "Play now"))
        : h("button", { disabled: !keep.ok, onclick: () => order({ type: "keep", project: id }) }, keep.ok ? `Keep for ${RULES.keepCoins} coins` : keep.reason));
  };
  return sheet("Projects", `${house.modules.length} of ${RULES.moduleSockets} AFC sockets used`, close,
    house.hand.length > 0 && h("h3", {}, "Yours to play"),
    h("div", { class: "list" }, ...house.hand.map((id) => card(id, true))),
    h("h3", {}, house.offer.length > 0 ? "Offered today" : "Nothing more on offer today"),
    h("div", { class: "list" }, ...house.offer.map((id) => card(id, false))));
};

const meterRow = (game: Game, meter: Meter, name: string, color: string, ordered: number): HTMLElement => h("div", {},
  h("div", { class: "row", style: "display:flex;justify-content:space-between" }, h("span", {}, name), h("small", {}, `${game.meters[meter]} of ${game.goals[meter]}${ordered ? `, ${ordered} ordered today` : ""}`)),
  h("div", { class: "bar", style: `--fill:${color}` }, h("i", { class: "next", style: `width:${Math.min(100, (100 * (game.meters[meter] + ordered)) / game.goals[meter])}%` }), h("i", { style: `width:${share(game, meter) * 100}%` })));

/** Whose land the next pour puts under water. */
const floodNote = (game: Game, index: number): string => {
  const basin = game.basins[index];
  if (!basin) return "";
  if (basin.filled >= basin.hexes.length) return "Full";
  const queued = game.pending.pours.filter((pour) => pour.basin === index).length;
  const start = basin.filled + queued * RULES.hexesPerPour;
  const next = basin.hexes.slice(start, start + RULES.hexesPerPour);
  if (next.length === 0) return "Fills up tonight";
  const mine = next.filter((hex) => game.hexes[hex]?.owner === 0).length;
  const theirs = new Map<string, number>();
  for (const hex of next) { const owner = game.hexes[hex]?.owner ?? -1; if (owner > 0) { const name = game.houses[owner]?.name ?? ""; theirs.set(name, (theirs.get(name) ?? 0) + 1); } }
  const parts = [...(mine ? [`${mine} of yours`] : []), ...[...theirs].map(([name, n]) => `${n} of ${name}'s`)];
  return parts.length ? `Next pour floods ${parts.join(" and ")}` : `Next pour floods ${count(next.length, "empty hex", "empty hexes")}`;
};

export const planetPanel = ({ game, order, close, lookAt }: PanelDeps, project: string | undefined): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const mine = { warm: game.pending.warm.length, green: game.pending.green.length, pours: game.pending.pours.length };
  const warm = (pay: "heat" | "coins"): HTMLElement => {
    const action: Action = { type: "warm", pay };
    const verdict = check(game, 0, action);
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, `Raise temperature with ${pay}`), h("small", {}, verdict.ok ? "Terraform Rating up 1." : verdict.reason), costChips(costOf(house, action)));
  };
  const basins = game.basins.map((basin, i) => {
    const action: Action = project ? { type: "play", project, basin: i } : { type: "pour", basin: i };
    const verdict = check(game, 0, action);
    const middle = basin.hexes[Math.min(basin.filled, basin.hexes.length - 1)] ?? 0;
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("div", {}, h("h3", {}, basin.name), h("small", {}, `${floodNote(game, i)}. ${basin.filled} of ${basin.hexes.length} hexes under water.`)), h("button", { onclick: () => lookAt(middle) }, "Show")),
      basinRoom(game, i) > 0 && h("button", { class: verdict.ok ? "main act" : "act", disabled: !verdict.ok, onclick: () => order(action) }, h("span", {}, verdict.ok ? "Pour here" : verdict.reason), costChips(costOf(house, action))));
  });
  if (project) return sheet("Choose a basin", `${projectOf(project).name}: ${projectOf(project).text}`, close, h("div", { class: "list" }, ...basins));
  return sheet("The planet", "Each step you cause raises your Terraform Rating: a coin a day and a point.", close,
    meterRow(game, "temperature", "Temperature", "var(--fire)", mine.warm), meterRow(game, "oxygen", "Oxygen", "var(--leaf)", mine.green), meterRow(game, "oceans", "Oceans", "var(--ice)", mine.pours),
    h("div", { class: "list" }, warm("heat"), warm("coins")),
    h("h3", {}, "Pour water into a basin"), h("div", { class: "list" }, ...basins));
};

export const scoreTable = (game: Game): HTMLElement => h("div", { class: "scroll" }, h("table", {},
  h("thead", {}, h("tr", {}, ...["House", "Points", "Rating", "Forests", "Cities", "Other"].map((name) => h("th", {}, name)))),
  h("tbody", {}, ...standings(game).map(({ house, score }) => h("tr", { class: house.id === 0 ? "me" : "" },
    h("td", {}, h("span", { class: "chip", style: `--house:${traitOf(house.traitId).color}` }), house.id === 0 ? "You" : house.name.replace("House ", "")),
    ...[score.total, score.rating, score.forests, score.cities, score.projects + score.milestones + score.awards].map((n) => h("td", {}, String(n))))))));

export const scoresPanel = ({ game, close }: PanelDeps): HTMLElement => {
  const me = game.houses[0];
  if (!me) return h("div", {});
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "");
  return sheet("Standings", "The contest ends when all three meters are full.", close, scoreTable(game),
    h("h3", {}, `Milestones, ${RULES.milestonePoints} points to the first`),
    h("div", { class: "list" }, ...MILESTONES.map((milestone) => {
      const taken = game.milestones[milestone.id];
      const mine = Math.min(milestone.target, milestone.progress(game, me));
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, milestone.text), h("small", {}, taken ? `Won by ${taken.map(nameOf).join(" and ")}` : `You have ${mine} of ${milestone.target}`)), !taken && h("div", { class: "bar" }, h("i", { style: `width:${(100 * mine) / milestone.target}%` })));
    })),
    h("h3", {}, "Awards, counted at the end"),
    h("div", { class: "list" }, ...AWARDS.map((award) => {
      const best = [...game.houses].sort((a, b) => award.progress(game, b) - award.progress(game, a))[0];
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, award.text), h("small", {}, best && award.progress(game, best) > 0 ? `${best.id === 0 ? "You lead" : `${best.name} leads`} with ${award.progress(game, best)}. You have ${award.progress(game, me)}, worth ${awardPoints(game, me, award)}.` : "Nobody yet")));
    })));
};

