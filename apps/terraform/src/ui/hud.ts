import { PLACES, placesOf } from "../rules/places.js";
import { greatTonight } from "../rules/rivalry.js";
import { playable as choices, wondersFor } from "../rules/wonders.js";
import { plotsTonight } from "../rules/plots.js";
import { RULES } from "../rules/content.js";
import { check, incomeOf, optionsLeft, share } from "../rules/engine.js";
import { CHARGES, dawnPlace, scoreOf, milestonesOf } from "../rules/score.js";
import type { Game, Meter } from "../rules/types.js";
import { h, lowerFirst, icon } from "./dom.js";
import { forecast, stillToCome, toBeat, stepsOrdered } from "../rules/threat.js";
import { chosenLegacy, legacyChip } from "./visionPanels.js";
import { ordinal } from "./report.js";
import { breakthroughsFor, pledgeDay } from "../rules/visions.js";

export type Panel = "projects" | "planet" | "scores" | "coins" | "watch" | "ideas" | "breakthrough" | "legacy" | "wonder" | "places";

const METERS: readonly { readonly meter: Meter; readonly name: string; readonly color: string }[] = [
  { meter: "temperature", name: "Warmth", color: "var(--fire)" },
  { meter: "oxygen", name: "Oxygen", color: "var(--leaf)" },
  { meter: "oceans", name: "Oceans", color: "var(--ice)" }
];


export const topBar = (game: Game, open: (panel: Panel) => void, muted: boolean, toggleSound: () => void, goHome: () => void): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const charge = CHARGES.find((entry) => entry.id === house.charge);
  const done = charge ? Math.min(charge.target, house.today[charge.id] + (charge.id === "claims" || charge.id === "forests" || charge.id === "cities" ? game.pending.sealed.filter((order) => order.house === 0 && (charge.id === "claims" || `${order.placement}s`.replace("citys", "cities") === charge.id)).length : 0)) : 0;
  const race = milestonesOf(game).filter(({ id }) => !game.milestones[id]).map((goal) => ({ goal, have: Math.min(goal.target, goal.progress(game, house) + (goal.id === "shaper" ? stepsOrdered(game) : 0)), best: Math.max(...game.houses.slice(1).map((other) => goal.progress(game, other))) })).sort((a, b) => b.have / b.goal.target - a.have / a.goal.target)[0];
  const likely = forecast(game);
  const target = game.lastDay ? toBeat(game) : undefined;
  const passing = target && likely ? game.houses.slice(1).filter((rival) => scoreOf(game, rival).total + stillToCome(game, rival).high > likely.now).length : 0;
  const sure = charge !== undefined && house.today[charge.id] >= charge.target;
  return h("div", { class: "top" },
    h("div", { class: "row" },
      h("strong", { class: `day${game.lastDay ? " last" : ""}` }, game.lastDay ? "Last day" : `Day ${game.day}`),
      h("div", { class: "purse" }, ...(["coins", "plants", "heat"] as const).map((resource) => h(resource === "coins" ? "button" : "span", { class: "store", ...(resource === "coins" ? { label: `${house.resources.coins} coins, ${income.coins} more every morning. See where they come from`, onclick: () => open("coins") } : {}) }, icon(resource, resource), String(house.resources[resource]), !game.lastDay && h("small", {}, `+${income[resource]}`))),
        h("button", { class: "mute", label: "Go to your lander", onclick: goHome }, icon("home")),
        h("button", { class: "mute", label: muted ? "Turn sound on" : "Turn sound off", onclick: toggleSound }, icon(muted ? "silent" : "sound")))),
    h("button", { class: "meters", label: "Open the planet panel", onclick: () => open("planet") }, ...METERS.map(({ meter, name, color }) => h("span", {}, `${name} ${Math.floor(share(game, meter) * 100)}%`, h("div", { class: "bar", style: `--fill:${color}` }, h("i", { style: `width:${share(game, meter) * 100}%` }))))),
    h("div", { class: "aims" }, charge && h("p", { class: `charge${done >= charge.target ? " good" : ""}` }, done >= charge.target ? sure ? `Goal done: +1 point${game.lastDay ? "" : ", +6 coins tonight"}` : "Goal done if your bids win." : `Goal: ${charge.text.toLowerCase()} ${done}/${charge.target}`),
      !game.lastDay && game.day > 1 && h("button", { class: "charge race", label: "Places to make, and what each needs", onclick: () => open("places") }, `Places ${placesOf(game, house).length}/${PLACES.length}`),
      race && game.day > 2 && (game.day < 4 || race.have >= race.goal.target || race.goal.target - race.have <= 1) && h("button", { class: `charge race${race.have >= race.goal.target ? " good" : ""}`, onclick: () => open("scores") }, race.have >= race.goal.target ? `${race.goal.text}: done, +${RULES.milestonePoints} tonight or ${RULES.milestoneTie} if shared` : `Race: ${lowerFirst(race.goal.text)} ${race.have}/${race.goal.target}${race.goal.target - race.best <= 1 ? ", a rival is close" : ""}`),
      game.lastDay ? likely && target && h("button", { class: `charge race${likely.now - likely.atStake - likely.takeover > target.points ? " good" : ""}`, onclick: () => open(likely.atStake + likely.takeover > 0 && check(game, 0, { type: "guard" }).ok ? "watch" : "scores") }, `You are at ${likely.now} with your ${game.houses[0]?.legacy ? "" : "best "}legacy${likely.atStake + likely.takeover ? `, ${likely.atStake + likely.takeover} at risk` : ""}. ${target.rival.name.replace("House ", "")} could reach about ${target.points}${passing > 1 ? `, and ${passing - 1} more could pass you` : ""}`) : legacyChip(game, () => open(game.day >= pledgeDay(game) ? "legacy" : "scores")), game.lastDay && chosenLegacy(game, () => open("legacy"))));
};

/** Takes back the last order. It sits with the other tools, where it covers none of the map. */
export const undoButton = (steps: number, take: () => void): HTMLElement | undefined => (steps > 0 ? h("button", { class: "undo", label: `Undo your last order. ${steps} can be undone`, onclick: take }, icon("undo"), h("span", {}, "Undo")) : undefined);

/** The two big choices of a contest, on the main screen for as long as they are open. */
export const choiceOffer = (game: Game, open: (panel: Panel) => void): HTMLElement | undefined => {
  const house = game.houses[0];
  if (!house) return undefined;
  if (game.lastDay && !house.legacy) return h("button", { class: "main", onclick: () => open("legacy") }, "Legacy");
  if (game.lastDay && !game.fair.bids[0] && house.resources.coins > 0) return h("button", { onclick: () => open("projects") }, "World fair");
  if (game.lastDay) return undefined;
  if (breakthroughsFor(game, house).length === 0 && wondersFor(game, house).length) return h("button", { class: "main", onclick: () => open("wonder") }, "Wonder");
  if (breakthroughsFor(game, house).length === 0 && game.day >= pledgeDay(game) && !house.pledged && !game.lastDay) return h("button", { class: "main", onclick: () => open("legacy") }, "Legacy");
  if (breakthroughsFor(game, house).length === 0 && greatTonight(game) && !game.fair.bids[0]) return h("button", { onclick: () => open("projects") }, "Great work");
  return breakthroughsFor(game, house).length > 0 ? h("button", { class: "main", onclick: () => open("breakthrough") }, "Breakthrough") : undefined;
};

export const navBar = (game: Game, open: (panel: Panel) => void, endDay: () => void): HTMLElement => {
  const house = game.houses[0];
  const playable = house ? choices(game, house).filter((project) => check(game, 0, { type: "play", project }).ok).length : 0;
  const ordered = stepsOrdered(game);
  const score = house && scoreOf(game, house);
  const points = score ? score.total + ordered : 0;
  return h("nav", {},
    h("button", { onclick: () => open("projects") }, "Projects", playable > 0 && h("b", { label: `${playable} you can afford` }, String(playable))),
    h("button", { onclick: () => open("planet") }, "Planet"),
    h("button", { label: `Standings. You have ${points} points and were ${ordinal(dawnPlace(game, 0))} this morning`, onclick: () => open("scores") }, h("span", { class: "tally" }, h("strong", {}, `${points} pts`), h("small", {}, game.day <= 3 ? "so far" : `${ordinal(dawnPlace(game, 0))} at dawn`))),
    h("button", { class: optionsLeft(game, 0) ? "" : "main", onclick: endDay }, game.lastDay ? "Finish" : "End day"));
};

/** A night watch is offered on the main screen when rivals are most likely to strike: while you lead, and on the last day. */
export const watchOffer = (game: Game, open: (panel: Panel) => void): HTMLElement | undefined => {
  const house = game.houses[0];
  const [plot] = plotsTonight(game);
  if (!house || !(plot || dawnPlace(game, 0) === 1 || game.lastDay) || !(check(game, 0, { type: "guard" }).ok || (plot && check(game, 0, { type: "truce", target: plot.house }).ok))) return undefined;
  return h("button", { class: plot ? "alarm" : "", label: "Night watch: keep tonight's strikes away", onclick: () => open("watch") }, "Night watch");
};

/** One line that says what to do next, for as long as it is useful. */
export const hintFor = (game: Game): string | undefined => {
  const house = game.houses[0];
  if (!house) return undefined;
  if (!optionsLeft(game, 0)) return game.lastDay ? house.legacy ? "Nothing left you can afford. Finish the contest." : "Choose your legacy, then finish the contest." : `Nothing left you can afford. End the day.`;
  // Coins past the limit are lost overnight, so say so while they can still be spent.
  if (!game.lastDay && house.resources.coins > RULES.carry) return `You can keep ${RULES.carry} coins overnight. Spend ${house.resources.coins - RULES.carry} more or lose them.`;
  if (game.lastDay) return `${house.legacy ? "Your legacy is chosen, and still grows with your map." : "Choose your legacy."} Spend what still scores, then bid the rest at the World fair in Projects.`;
  const mine = game.hexes.filter((hex) => hex.owner === 0).length + game.pending.sealed.filter((order) => order.house === 0).length;
  if (game.day === 1 && mine <= 1) return "Found a city on open ground, then plant forests around it: each one beside a city scores twice. Icons are free gifts.";
  if (game.day === 1 && house.offer.length === 4) return "Now open Projects and play one.";
  if (game.day === 2) return "Blue hexes flood next. Pour water from Planet. To keep a hex of yours dry, tap it and build a levee, a sea wall.";
  if (game.day === 3) return "Points puts on each hex what a forest or city there would score. Hexes beside your cities are worth more.";
  if (game.day === RULES.auctionsFrom) return "From today, ground a rival can also reach goes to the biggest secret bid.";
  if (game.day === 5) return "Rivals' empty flags inside your outline can be bought out.";
  return undefined;
};
