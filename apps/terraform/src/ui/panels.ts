import { projectOf, RULES, traitOf, type Project } from "../rules/content.js";
import { likelyEnd } from "../rules/ai.js";
import { basinRoom, check, costOf, incomeOf, roomAt, share } from "../rules/engine.js";
import { AWARDS, awardPoints, MILESTONES, placeOf, pointsNow, standings } from "../rules/score.js";
import type { Action, Game, Meter } from "../rules/types.js";
import { costChips, count, h, sheet } from "./dom.js";
import { leaderOf, portrait } from "./faces.js";
import { ordinal } from "./report.js";

export type PanelDeps = {
  readonly game: Game;
  readonly order: (action: Action) => void;
  readonly close: () => void;
  readonly pickHexFor: (project: string) => void;
  readonly pickBasinFor: (project: string) => void;
  readonly lookAt: (hex: number) => void;
};

const KINDS: Record<Project["kind"], string> = { event: "Event", building: "Building", life: "Life", module: "Lander upgrade" };
const METERS: Record<Meter, string> = { temperature: "warmth", oxygen: "oxygen", oceans: "oceans" };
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
    const wasted = (project.warm && share(game, "temperature") >= 1 && "warmth") || (project.green && share(game, "oxygen") >= 1 && "oxygen");
    const needs = [needText(project), wasted ? `${wasted === "warmth" ? "Warmth" : "Oxygen"} is already full, so that part does nothing.` : ""].filter(Boolean).join(" ");
    const verdict = check(game, 0, project.pours ? { ...action, basin: game.basins.findIndex((_, i) => basinRoom(game, i) > 0) } : action);
    // A building's only open question is where it goes, so it is always worth trying the map.
    const room = project.kind !== "building" || game.hexes.some((_, hex) => roomAt(game, 0, hex));
    const blocked = !room ? "No free hex in reach" : !verdict.ok && !(project.kind === "building" && /hex/i.test(verdict.reason)) ? verdict.reason : undefined;
    const keep = check(game, 0, { type: "keep", project: id });
    const play = (): void => { if (project.kind === "building") pickHexFor(id); else if (project.pours) pickBasinFor(id); else order(targets instanceof HTMLSelectElement ? { ...action, target: Number(targets.selectedOptions[0]?.id.replace("aim-", "") ?? 1) } : action); };
    const targets = project.strike ? h("select", { label: "Aim it at" }, ...[...game.houses].filter((other) => other.id > 0).sort((a, b) => (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0)).map((other) => h("option", { id: `aim-${other.id}` }, `${other.name}, ${game.dawn[other.id]?.total ?? 0} points`))) : undefined;
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("div", {}, h("h3", {}, project.name), h("small", {}, KINDS[project.kind])), costChips(costOf(house, action))),
      h("p", {}, project.text, project.per ? h("strong", {}, ` Worth ${pointsNow(game, house, project)} now.`) : undefined, needs ? ` ${needs}` : undefined),
      targets,
      h("div", { class: "pair" },
        h("button", { class: blocked ? "" : "main", disabled: blocked !== undefined, onclick: play }, blocked ?? (project.kind === "building" ? "Choose a hex" : project.pours ? "Choose a basin" : project.kind === "module" ? "Fit to the lander" : "Play now")),
        !held && !game.lastDay && h("button", { disabled: !keep.ok, onclick: () => order({ type: "keep", project: id }) }, `Save, ${RULES.keepCoins} coins`)));
  };
  return sheet("Projects", `Play one now, or save it for a later day. ${house.modules.length} of ${RULES.moduleSockets} upgrades fitted.`, close,
    h("p", {}, "Buildings, wildlife and lander upgrades all come from projects."),
    h("button", { class: "act", disabled: !check(game, 0, { type: "shift" }).ok, onclick: () => order({ type: "shift" }) }, h("h3", {}, "Hire out idle crews"), h("small", {}, `Swap ${RULES.shift.manpower} manpower for ${RULES.shift.coins} coins.`), costChips(costOf(house, { type: "shift" }))),
    house.hand.length > 0 && h("h3", {}, "Saved"),
    h("div", { class: "list" }, ...house.hand.map((id) => card(id, true))),
    h("h3", {}, house.offer.length > 0 ? "Offered today" : "Nothing more on offer today"),
    h("div", { class: "list" }, ...house.offer.map((id) => card(id, false))));
};

const meterRow = (game: Game, meter: Meter, name: string, color: string, ordered: number): HTMLElement => h("div", {},
  h("div", { class: "row", style: "display:flex;justify-content:space-between" }, h("span", {}, name), h("small", {}, `${game.meters[meter]} of ${game.goals[meter]}${ordered && game.meters[meter] < game.goals[meter] ? `, ${ordered} more tonight` : ""}`)),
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
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, `Raise warmth with ${pay}`), h("small", {}, verdict.ok ? "1 point, and 1 coin a day." : verdict.reason), costChips(costOf(house, action)));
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
  return sheet("The planet", "Each step you cause raises your Terraform Rating by 1. That is 1 point, and 1 more coin every day. It all happens tonight.", close,
    h("p", {}, game.lastDay ? "The planet is finished. Only points count today." : `At this pace the last day is around day ${likelyEnd(game)}. Faster steps end it sooner.`),
    meterRow(game, "temperature", "Warmth", "var(--fire)", mine.warm), meterRow(game, "oxygen", "Oxygen", "var(--leaf)", mine.green), meterRow(game, "oceans", "Oceans", "var(--ice)", mine.pours),
    h("div", { class: "list" }, warm("heat"), warm("coins")),
    h("h3", {}, "Pour water into a basin"), h("div", { class: "list" }, ...basins));
};

/** Everything about one House's score and income, open to all. */
const houseCard = (game: Game, id: number): HTMLElement => {
  const house = game.houses[id];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const cards = house.played.filter(({ points }) => points > 0).map(({ id: card, points }) => `${projectOf(card).name} (+${points})`);
  const goals = house.projectPoints - house.played.reduce((sum, { points }) => sum + points, 0);
  const prizes = [...MILESTONES.filter((m) => game.milestones[m.id]?.includes(id)).map((m) => `${m.text} (+${RULES.milestonePoints})`), ...AWARDS.map((award) => ({ award, points: awardPoints(game, house, award) })).filter(({ points }) => points > 0).map(({ award, points }) => `${award.text} (+${points})`)];
  return h("div", { class: "card" },
    h("div", { class: "who" }, portrait(house.traitId), h("div", {}, h("h3", {}, id === 0 ? "You" : `${leaderOf(house.traitId)}, ${house.name}`), h("small", {}, traitOf(house.traitId).text))),
    h("p", {}, `Earns ${income.coins} coins, ${income.plants} plants and ${income.heat} heat a day. Holds ${house.resources.coins} coins.`),
    h("p", {}, `Cards: ${[...cards, ...(goals > 0 ? [`daily goals (+${goals})`] : [])].join(", ") || "none yet"}.`),
    h("p", {}, `Prizes: ${prizes.join(", ") || "none yet"}.`),
    house.modules.length > 0 && h("p", {}, `Modules: ${house.modules.map((name) => projectOf(name).name).join(", ")}.`));
};

export const scoreTable = (game: Game): HTMLElement => {
  const detail = h("div", {});
  return h("div", { class: "list" }, table(game, (id) => { detail.replaceChildren(houseCard(game, id)); detail.scrollIntoView({ block: "nearest" }); }), detail);
};
const table = (game: Game, open: (id: number) => void): HTMLElement => h("div", { class: "scroll" }, h("table", {},
  h("thead", {}, h("tr", {}, ...["House", "Points", "Planet", "Forest", "City", "Cards", "Prizes"].map((name) => h("th", {}, name)))),
  h("tbody", {}, ...standings(game).map(({ house, score }) => h("tr", { class: house.id === 0 ? "me" : "" },
    h("td", {}, h("button", { class: "open", onclick: () => open(house.id) }, h("span", { class: "chip", style: `--house:${traitOf(house.traitId).color}` }), house.id === 0 ? "You" : house.name.replace("House ", ""))),
    ...[score.total, score.rating, score.forests, score.cities, score.projects, score.milestones + (game.lastDay ? score.awards : 0)].map((n) => h("td", {}, String(n))))))));

export const scoresPanel = ({ game, close }: PanelDeps): HTMLElement => {
  const me = game.houses[0];
  if (!me) return h("div", {});
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "");
  return sheet("Standings", `You were ${ordinal(placeOf(game.dawn, 0))} this morning. Rivals move tonight.`, close, scoreTable(game), h("small", {}, "Tap a House to see everything it has. Planet is the Terraform Rating. City counts points, not cities. Cards are projects and daily goals. Prizes are milestones and awards."),
    h("h3", {}, `Milestones: ${RULES.milestonePoints} points to the first House there`),
    h("div", { class: "list" }, ...MILESTONES.map((milestone) => {
      const taken = game.milestones[milestone.id];
      const mine = Math.min(milestone.target, milestone.progress(game, me));
      const rival = [...game.houses].filter((other) => other.id > 0).sort((a, b) => milestone.progress(game, b) - milestone.progress(game, a))[0];
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, milestone.text), h("small", {}, taken ? `Won by ${taken.map(nameOf).join(" and ")}` : `You ${mine} of ${milestone.target}. ${rival?.name.replace("House ", "")} ${rival ? milestone.progress(game, rival) : 0}.`)), !taken && h("div", { class: "bar" }, h("i", { style: `width:${(100 * mine) / milestone.target}%` })));
    })),
    h("h3", {}, `Awards: ${RULES.awardPoints[0]} points for the most, ${RULES.awardPoints[1]} for second. ${game.lastDay ? "In the totals now." : "Added on the last day."}`),
    h("div", { class: "list" }, ...AWARDS.map((award) => {
      const best = [...game.houses].sort((a, b) => award.progress(game, b) - award.progress(game, a))[0];
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, award.text), h("small", {}, best && award.progress(game, best) > 0 ? `${best.id === 0 ? "You lead" : `${best.name} leads`} with ${award.progress(game, best)}. You have ${award.progress(game, me)}, worth ${awardPoints(game, me, award)}.` : "Nobody yet")));
    })));
};

