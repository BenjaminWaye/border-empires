import { PLACES, placesOf } from "../rules/places.js";
import { nextFlood } from "../rules/ground.js";
import { projectOf, RULES, SABOTAGE, traitOf, type Project } from "../rules/content.js";
import { likelyEnd } from "../rules/ai.js";
import { breakthroughOf, breakthroughPoints } from "../rules/visions.js";
import { stillToCome } from "../rules/threat.js";
import { houseAt } from "../rules/reach.js";
import { raceBars } from "./race.js";
import { legacyRows } from "./visionPanels.js";
import { basinRoom, habitable, check, costIn, costOf, incomeOf, roomAt, share, stepsPerNight, tradeOf } from "../rules/engine.js";
import { firstPrize, type Award, awardsOf, awardPoints, milestonesOf, MILESTONES, dawnPlace, likelyPlace, pointsNow, scoreOf, standings } from "../rules/score.js";
import { onWatch, strikeLoss } from "../rules/rivalry.js";
import type { Action, Game, Meter } from "../rules/types.js";
import { costChips, count, h, icon, sheet, type IconName, unfold } from "./dom.js";
import { leaderOf, portrait } from "./faces.js";
import { stepsOrdered, type Panel } from "./hud.js";
import { ordinal } from "./report.js";

export type PanelDeps = {
  /** The picture on a project's card. */
  readonly art: (id: string) => string;
  readonly game: Game;
  readonly order: (action: Action) => void;
  readonly close: () => void;
  readonly open: (panel: Panel) => void;
  readonly pickHexFor: (project: string) => void;
  readonly pickBasinFor: (project: string) => void;
  /** Shows these hexes on the map, with the panel out of the way. */
  readonly pointAt: (hexes: readonly number[], label: string) => void;
  /** Back to the first screen. The contest is saved and can be picked up again. */
  readonly leave: () => void;
};

const METERS: Record<Meter, string> = { temperature: "warmth", oxygen: "oxygen", oceans: "oceans" };
const COSTS = ["coins", "plants", "heat"] as const;
const needText = (project: Project): string => [
  ...Object.entries(project.needs ?? {}).map(([meter, value]) => `Needs ${METERS[meter as Meter]} at ${Math.round(value * 100)}%.`),
  ...Object.entries(project.before ?? {}).map(([meter, value]) => `Only until ${METERS[meter as Meter]} reaches ${Math.round(value * 100)}%.`)
].join(" ");

const emblemOf = (project: Project): IconName => (project.strike ? "scheme" : project.guard ? "shield" : project.kind === "module" ? "gear" : project.kind === "building" ? "works" : project.pours ? "drop" : project.warm ? "heat" : project.kind === "life" || project.green || project.gain?.plants ? "plants" : project.gain?.coins ? "coins" : "star");

const shortName = (name: string): string => name.replace("House ", "");
const picture = (source: string): HTMLElement | undefined => (source ? Object.assign(h("img", {}), { src: source, alt: "" }) : undefined);

/** Where a day's coins come from, so it is plain what makes them grow. */
export const coinSources = (game: Game): readonly (readonly [string, number])[] => {
  const house = game.houses[0];
  if (!house) return [];
  const towns = game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "city");
  const fromTowns = towns.length * RULES.cityPays + towns.filter((hex) => hex.piece?.grown).length * RULES.arcologyPays;
  const known = house.rating + tradeOf(game) + fromTowns + house.production.coins;
  return ([[`${count(house.rating, "planet point")}, 1 each`, house.rating], ["Trade, growing with the planet", tradeOf(game)], [`${count(towns.length, "city", "cities")}, ${RULES.cityPays} each, ${RULES.cityPays + RULES.arcologyPays} with towers`, fromTowns], ["Your House, buildings and upgrades", house.production.coins], ["Rent from empty claims", incomeOf(game, house).coins - known]] as const).filter(([, coins]) => coins !== 0);
};

export const coinsPanel = ({ game, order, close }: PanelDeps): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const sell: Action = { type: "shift", pay: "heat" };
  return sheet("Your coins", `You have ${house.resources.coins}, and earn ${incomeOf(game, house).coins} every morning.`, close,
    h("div", { class: "list" }, ...coinSources(game).map(([from, coins]) => h("div", { class: "row", style: "display:flex;justify-content:space-between;gap:1rem" }, h("span", {}, from), h("strong", {}, `+${coins}`)))),
    !game.lastDay && h("small", {}, `You can keep up to ${RULES.carry} coins overnight. Anything above that is lost.`),
    house.resources.heat >= RULES.sellHeat.heat && h("div", { class: "list" }, h("button", { class: "act", disabled: !check(game, 0, sell).ok, onclick: () => order(sell) }, h("h3", {}, "Sell spare heat"), h("small", {}, `Swap it for ${RULES.sellHeat.coins} coins.`), costChips(costOf(house, sell)))));
};

/** A watch stops the next strike. It is always for sale, so being hit is never just bad luck. */
const watchRow = (game: Game, order: (action: Action) => void): HTMLElement | undefined => {
  const house = game.houses[0];
  if (!house || game.kind.gentle) return undefined;
  if (onWatch(game, house)) return h("p", { class: "tip" }, "You are on watch. The next night rivals strike, all their strikes fail.");
  const verdict = check(game, 0, { type: "guard" });
  return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order({ type: "guard" }) }, h("h3", {}, "Post a night watch"), h("small", {}, verdict.ok ? "The next night rivals strike, all their strikes fail, and a scheme hits its sender instead. Rivals go for the leader first." : verdict.reason), costChips(costOf(house, { type: "guard" })));
};

/** What the less obvious sorts of project are, said on the card itself. */
const KINDS: Partial<Record<Project["kind"], string>> = { module: "Lander upgrade, works every day.", life: "Wildlife.", building: "Building, needs a hex." };

export const projectsPanel = ({ game, order, close, open, pickHexFor, pickBasinFor, art }: PanelDeps): HTMLElement => {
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
    const poor = COSTS.find((resource) => (costOf(house, action)[resource] ?? 0) > house.resources[resource]);
    const blocked = poor ? `Needs ${costOf(house, action)[poor]} ${poor}` : !room ? "No free hex in reach" : project.pours && !game.basins.some((_, i) => basinRoom(game, i) > 0) ? (share(game, "oceans") >= 1 ? "The oceans are full" : "No basin takes more tonight") : !verdict.ok && !(project.kind === "building" && /hex/i.test(verdict.reason)) ? verdict.reason : undefined;
    const keep = check(game, 0, { type: "keep", project: id });
    const play = (): void => { if (project.kind === "building") pickHexFor(id); else if (project.pours) pickBasinFor(id); else order(targets instanceof HTMLSelectElement ? { ...action, target: Number(targets.selectedOptions[0]?.id.replace("aim-", "") ?? 1) } : action); };
    const targets = project.strike ? h("select", { label: "Aim it at" }, ...[...game.houses].filter((other) => other.id > 0 && other.alertUntil <= game.day).sort((a, b) => Number(onWatch(game, a)) - Number(onWatch(game, b)) || (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0)).map((other) => h("option", { id: `aim-${other.id}` }, `${onWatch(game, other) ? "On watch: " : ""}${shortName(other.name)}${game.lastDay ? "" : `, loses ${strikeLoss(game, other, project)}`}`))) : undefined;
    // The button names its target: the list moves on by itself once a House has been struck.
    const aimed = (): string => (targets instanceof HTMLSelectElement ? `Strike ${/^(?:On watch: )?(\w+)/.exec(targets.selectedOptions[0]?.textContent ?? "")?.[1] ?? ""}` : "Play");
    const alert = project.strike ? game.houses.filter((other) => other.id > 0 && other.alertUntil > game.day).map(({ name }) => name) : [];
    const now = pointsNow(game, house, project);
    const suits = !blocked && ((project.per !== undefined && now >= project.per.most * 0.6) || (house.charge === "projects" && house.today.projects < 2));
    const go = h("button", { class: blocked ? "" : "main", disabled: blocked !== undefined, onclick: play }, blocked ?? (project.kind === "building" ? "Place it" : project.pours ? "Pick a basin" : project.kind === "module" ? "Fit it" : aimed()));
    if (!blocked) targets?.addEventListener("change", () => { go.textContent = aimed(); });
    return h("div", { class: "card project" },
      h("div", { class: `art ${project.kind}` }, picture(art(id)) ?? icon(emblemOf(project)), now > 0 && h("b", { label: `${now} points` }, `+${now}`)),
      h("div", {}, h("h3", {}, project.name, suits && h("span", { class: "suits" }, project.per && now >= project.per.most * 0.6 ? "Suits you" : "Goal")), h("p", {}, KINDS[project.kind] ? h("em", {}, `${KINDS[project.kind]} `) : undefined, project.text, project.per ? h("strong", {}, ` Worth ${now} now.`) : undefined, needs ? ` ${needs}` : undefined), costChips(costOf(house, action))),
      targets,
      alert.length > 0 && h("small", {}, `${alert.join(" and ")} ${alert.length > 1 ? "were" : "was"} hit lately and can't be aimed at yet.`),
      h("div", { class: "pair" },
        go,
        !held && !game.lastDay && h("button", { disabled: !keep.ok, onclick: () => order({ type: "keep", project: id }) }, "Save ", icon("coins"), String(RULES.keepCoins))));
  };
  const fair = (): HTMLElement => {
    const held = game.fair.bids[0] ?? 0;
    const most = house.resources.coins + held;
    let bid = held || Math.max(1, most);
    const shown = h("output", {}, count(bid, "coin"));
    const change = (by: number): void => { bid = Math.max(1, Math.min(most, bid + by)); shown.textContent = count(bid, "coin"); };
    const richest = Math.max(...game.houses.slice(1).map((other) => other.resources.coins));
    const [low, high] = [Math.round(richest * RULES.fairGuess[0]), Math.round(richest * RULES.fairGuess[1])];
    return h("div", { class: "card" }, h("h3", {}, `World fair: ${RULES.fairPoints} points, ${RULES.fairSecond} for second`), h("p", {}, `Tonight's biggest sealed bid wins. Rivals spend most of their coins first, so about ${low} has a chance and ${high} is close to certain.${held ? ` You have bid ${held}.` : ""}`),
      h("div", { class: "bid" }, h("span", {}, "Your bid"), h("button", { label: "Bid 5 less", onclick: () => change(-5) }, "−"), shown, h("button", { label: "Bid 5 more", onclick: () => change(5) }, "+")),
      h("button", { class: "main", disabled: most < 1, onclick: () => order({ type: "fair", bid }) }, held ? "Change your bid" : "Seal your bid"));
  };
  return sheet("Projects", "Play now, or save for a later day.", close,
    game.lastDay && fair(),
    house.hand.length > 0 && h("h3", {}, "Saved"),
    h("div", { class: "hand" }, ...house.hand.map((id) => card(id, true))),
    (house.hand.length > 0 || house.offer.length === 0) && h("h3", {}, house.offer.length > 0 ? "Offered today" : "Nothing more on offer today"),
    h("div", { class: "hand" }, ...house.offer.map((id) => card(id, false))),
    house.offer.length > 0 && h("button", { class: "act", disabled: !check(game, 0, { type: "redraw" }).ok, onclick: () => order({ type: "redraw" }) }, h("h3", {}, "Swap these for new projects"), h("small", {}, house.today.redraws > 0 ? "Done for today." : "Once a day. Save any you want to keep first."), costChips(costOf(house, { type: "redraw" }))),
    h("button", { onclick: () => open("coins") }, "Where your coins come from"));
};

const meterRow = (game: Game, meter: Meter, name: string, color: string, ordered: number): HTMLElement => h("div", {},
  h("div", { class: "row", style: "display:flex;justify-content:space-between" }, h("span", {}, name), h("small", {}, `${game.meters[meter]} of ${game.goals[meter]}${ordered && game.meters[meter] < game.goals[meter] ? `, ${Math.min(ordered, stepsPerNight(game)[meter])} more tonight` : ""}`)),
  h("div", { class: "bar", style: `--fill:${color}` }, h("i", { class: "next", style: `width:${Math.min(100, (100 * (game.meters[meter] + ordered)) / game.goals[meter])}%` }), h("i", { style: `width:${share(game, meter) * 100}%` })));

/** Whose land the next pour puts under water. */
const floodNote = (game: Game, index: number): string => {
  const basin = game.basins[index];
  if (!basin) return "";
  if (basin.filled >= basin.hexes.length) return "Full";
  const next = nextFlood(game, index);
  if (next.length === 0) return "Fills up tonight";
  const mine = next.filter((hex) => game.hexes[hex]?.owner === 0).length;
  const theirs = new Map<string, number>();
  for (const hex of next) { const owner = game.hexes[hex]?.owner ?? -1; if (owner > 0) { const name = game.houses[owner]?.name ?? ""; theirs.set(name, (theirs.get(name) ?? 0) + 1); } }
  const parts = [...(mine ? [`${mine} of yours`] : []), ...[...theirs].map(([name, n]) => `${n} of ${name}'s`)];
  return parts.length ? `Next pour floods ${parts.join(" and ")}` : `Next pour floods ${count(next.length, "empty hex", "empty hexes")}`;
};

/** What a map can turn into, with what is already there. */
const placesFold = (game: Game): HTMLElement => {
  const made = game.houses[0] ? placesOf(game, game.houses[0]) : [];
  return h("details", {}, h("summary", {}, `Places to make, ${RULES.placePoints} points each (${made.length} of ${PLACES.length})`), h("div", { class: "list" }, ...PLACES.map((kind) => {
    const mine = made.find((place) => place.kind === kind);
    return h("div", { class: "row", style: "display:flex;justify-content:space-between;gap:1rem" }, h("div", {}, h("strong", {}, mine ? `${kind.name}: ${mine.name}` : kind.name), h("br", {}), h("small", {}, `${kind.text}.`)), h("strong", {}, mine ? "✓" : `+${RULES.placePoints}`));
  })));
};

export const planetPanel = ({ game, order, close, pointAt }: PanelDeps, project: string | undefined): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const mine = { warm: game.pending.warm.length, green: game.pending.green.length, pours: game.pending.pours.length };
  const warm = (pay: "heat" | "coins"): HTMLElement => {
    const action: Action = { type: "warm", pay };
    const verdict = check(game, 0, action);
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, share(game, "temperature") >= 1 ? `Keep the air mild with ${pay}` : `Raise warmth with ${pay}`), h("small", {}, verdict.ok ? "1 point, and 1 coin a day." : verdict.reason), costChips(costOf(house, action)));
  };
  const basins = game.basins.map((basin, i) => {
    const action: Action = project ? { type: "play", project, basin: i } : { type: "pour", basin: i };
    const verdict = check(game, 0, action);
    const next = nextFlood(game, i);
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("div", {}, h("h3", {}, basin.name), h("small", {}, `${floodNote(game, i)}. ${basin.filled} of ${basin.hexes.length} hexes under water.`)), h("button", { onclick: () => (next.length > 0 ? pointAt(next, "Floods next") : pointAt(basin.hexes.slice(-1), basin.name)) }, "Show")),
      basinRoom(game, i) > 0 && h("button", { class: verdict.ok ? "main act" : "act", disabled: !verdict.ok, onclick: () => order(action) }, h("span", {}, verdict.ok ? "Pour here" : verdict.reason), costChips(costOf(house, action))),
      basinRoom(game, i) <= 0 && h("small", {}, "No more water tonight."));
  });
  if (project) return sheet("Choose a basin", `${projectOf(project).name}: ${projectOf(project).text}`, close, h("div", { class: "list" }, ...basins));
  return sheet("The planet", "Every step you order is 1 point, and 1 more coin every day. It all happens tonight.", close,
    h("p", {}, game.lastDay ? "The planet is finished. Only points count today." : game.day < 4 ? `Most ${game.kind.short ? "short" : "full"} contests end around day ${game.kind.short ? 8 : 12}. Faster steps end it sooner.` : habitable(game) ? `The planet is ready. The last day is day ${likelyEnd(game)}, as no ${game.kind.short ? "short" : "full"} contest ends sooner.` : `At this pace the last day is around day ${likelyEnd(game)}. Faster steps end it sooner.`),
    meterRow(game, "temperature", "Warmth", "var(--fire)", mine.warm), meterRow(game, "oxygen", "Oxygen", "var(--leaf)", mine.green), meterRow(game, "oceans", "Oceans", "var(--ice)", mine.pours),
    h("small", {}, `The planet takes at most ${stepsPerNight(game).temperature} steps of warmth, ${stepsPerNight(game).oxygen} of oxygen and ${stepsPerNight(game).oceans} of water a night. ${share(game, "temperature") < 1 || share(game, "oxygen") < 1 ? "Warmth and oxygen past that still score. Water waits for another night." : "Spare heat still scores."}`),
    h("div", { class: "list" }, warm("heat"), warm("coins")),
    placesFold(game),
    h("h3", {}, "Pour water into a basin"), h("small", {}, `A basin takes at most ${RULES.poursPerNight} pours a night, from all Houses together.`), h("div", { class: "list" }, ...basins));
};

const watching = (game: Game, target: number): boolean => { const house = game.houses[target]; return house !== undefined && onWatch(game, house); };
const dearer = (game: Game, target: number): string => ((game.houses[target]?.alertUntil ?? 0) > game.day ? ` ${RULES.alertCoins} coins dearer, as they were just struck.` : "");
const sabotageRow = (game: Game, target: number, order: (action: Action) => void): HTMLElement => {
  const me = game.houses[0];
  const verdict = check(game, 0, { type: "sabotage", target });
  return twice(h("button", { class: "act", disabled: !verdict.ok }, h("h3", {}, "Sabotage them"), h("small", {}, verdict.ok ? `${watching(game, target) ? "They are on watch, so it would backfire. " : ""}They lose ${game.lastDay ? `${RULES.sabotage.points} points at once` : `${strikeLoss(game, houseAt(game, target), SABOTAGE)} coins tomorrow`}.${dearer(game, target)} Each time costs you ${RULES.sabotage.rise} more.` : verdict.reason), me && costChips(costIn(game, me, { type: "sabotage", target }))), () => order({ type: "sabotage", target }));
};

/** A strike can't be taken back, so the first press asks and the second gives the order. */
const twice = (button: HTMLButtonElement, go: () => void): HTMLButtonElement => {
  const name = button.querySelector("h3");
  const asks = name?.textContent ?? "";
  let sure = false;
  button.onclick = () => { if (sure) { go(); return; } sure = true; button.classList.add("sure"); if (name) name.textContent = `${asks}: press again to do it`; };
  return button;
};

/** A strike at a rival's best grown piece, wherever it stands. Raids are the one attack that works on the last day. */
const raidRows = (game: Game, target: number, order: (action: Action) => void): readonly HTMLElement[] => (["city", "forest"] as const).flatMap((kind) => {
  const hex = game.hexes.findIndex((at) => at.owner === target && at.piece?.kind === kind && at.piece.grown);
  const me = game.houses[0];
  if (hex < 0 || !me) return [];
  const verdict = check(game, 0, { type: "raid", hex });
  const points = kind === "city" ? RULES.growCity.points : RULES.growForest.points;
  return [twice(h("button", { class: "act", disabled: !verdict.ok }, h("h3", {}, kind === "city" ? "Black out an arcology" : "Burn a wild forest"), h("small", {}, verdict.ok ? watching(game, target) ? "They are on watch, so this would fail." : `They lose ${points} points at once.${dearer(game, target)}` : verdict.reason), costChips(costIn(game, me, { type: "raid", hex }))), () => order({ type: "raid", hex }))];
});

/** Everything about one House's score and income, open to all. */
const houseCard = (game: Game, id: number, order?: (action: Action) => void): HTMLElement => {
  const house = game.houses[id];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const cards = house.played.filter(({ points }) => points > 0).map(({ id: card, points }) => `${projectOf(card).name} (+${points})`);
  const goals = house.projectPoints - house.played.reduce((sum, { points }) => sum + points, 0);
  const prizes = [...MILESTONES.filter((m) => game.milestones[m.id]?.includes(id)).map((m) => `${m.text} (+${firstPrize(game.milestones[m.id] ?? [])})`), ...MILESTONES.filter((m) => game.followers[m.id]?.includes(id)).map((m) => `${m.text}, later (+${RULES.followerPoints})`), ...awardsOf(game).map((award) => ({ award, points: awardPoints(game, house, award) })).filter(({ points }) => points > 0).map(({ award, points }) => `${award.text} (+${points})`)];
  return h("div", { class: "card" },
    h("div", { class: "who" }, portrait(house.traitId), h("div", {}, h("h3", {}, id === 0 ? "You" : `${leaderOf(house.traitId)}, ${house.name}`), h("small", {}, traitOf(house.traitId).text))),
    h("p", {}, `Earns ${count(income.coins, "coin")}, ${count(income.plants, "plant")} and ${income.heat} heat a day. Holds ${house.resources.coins} coins and ${house.hand.length ? count(house.hand.length, "saved project") : "no saved projects"}.`),
    h("p", {}, `Cards: ${[...cards, ...(goals > 0 ? [`daily goals (+${goals})`] : [])].join(", ") || "none yet"}.`),
    house.breakthroughs.length > 0 && h("p", {}, `Breakthroughs: ${house.breakthroughs.map((name) => `${breakthroughOf(name)?.name} (+${breakthroughPoints(game, house, [name])})`).join(", ")}.`),
    h("p", {}, `Prizes: ${prizes.join(", ") || "none yet"}.`),
    id > 0 && game.lastDay && h("p", {}, h("strong", {}, `Could still gain about ${stillToCome(game, house).low} to ${stillToCome(game, house).high} today`), ", with its coins, awards and legacy."),
    id > 0 && onWatch(game, house) && h("p", { class: "tip" }, "On watch: the next strike at them fails, and a scheme backfires."),
    house.modules.length > 0 && h("p", {}, `Upgrades: ${house.modules.map((name) => projectOf(name).name).join(", ")}.`),
    ...(id > 0 && order ? [...raidRows(game, id, order), sabotageRow(game, id, order)] : []));
};

export const scoreTable = (game: Game, order?: (action: Action) => void): HTMLElement => {
  const detail = h("div", {});
  return h("div", { class: "list" }, table(game, (id) => { detail.replaceChildren(houseCard(game, id, order)); detail.scrollIntoView({ block: "nearest" }); }), detail);
};
const table = (game: Game, open: (id: number) => void): HTMLElement => h("div", { class: "scroll" }, h("table", {},
  h("thead", {}, h("tr", {}, ...["House", "Points", "Planet", "Forest", "City", "Cards", "Bonus", "Prizes"].map((name) => h("th", {}, name)))),
  h("tbody", {}, ...standings(game).map(({ house, score }) => h("tr", { class: house.id === 0 ? "me" : "" },
    h("td", {}, h("button", { class: "open", onclick: () => open(house.id) }, h("span", { class: "chip", style: `--house:${traitOf(house.traitId).color}` }), house.id === 0 ? "You" : house.name.replace("House ", ""))),
    ...[score.total, score.rating, score.forests, score.cities, score.projects, score.breakthroughs + score.places, score.milestones + score.awards + score.legacy].map((n) => h("td", {}, String(n))))))));

export const scoresPanel = ({ game, close, order, leave }: PanelDeps): HTMLElement => {
  const me = game.houses[0];
  if (!me) return h("div", {});
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "");
  const chaser = (award: Award): string => {
    const next = [...game.houses].filter((house) => house.id > 0).sort((a, b) => award.progress(game, b) - award.progress(game, a))[0];
    return next ? `${next.name.replace("House ", "")} is next with ${award.progress(game, next)}.` : "";
  };
  const won = milestonesOf(game).filter(({ id }) => game.milestones[id]?.includes(0) || game.followers[id]?.includes(0)).length;
  const left = milestonesOf(game).filter(({ id }) => !game.milestones[id]).length;
  const detail = h("div", {});
  return sheet("Standings", `You were ${ordinal(dawnPlace(game, 0))} this morning. ${game.day < 3 || game.lastDay ? "Rivals move tonight." : `Rivals move tonight, so if you stop now you would be about ${ordinal(likelyPlace(game, 0, stepsOrdered(game)))} tomorrow.`}`, close,
    h("small", {}, game.lastDay ? "Beside each rival is about what it could still gain today, from its coins, awards and legacy." : "The small +N is what a House would get for its awards if the contest ended now. Awards are handed out at the end."),
    raceBars(game, { extra: stepsOrdered(game), threats: game.lastDay, open: (id) => { detail.replaceChildren(houseCard(game, id, order)); detail.scrollIntoView({ block: "nearest" }); } }), detail,
    h("small", {}, `${stepsOrdered(game) > 0 ? `Your points count ${count(stepsOrdered(game), "planet step")} that score tonight. ` : ""}Tap a House to see what it has, or to strike at it.`),
    watchRow(game, order),
    unfold(`Milestones: ${won} of yours, ${left} still open`, h("small", {}, `A race to get there first. ${RULES.milestonePoints} points for the first House, ${RULES.milestoneTie} each if several arrive on the same night, ${RULES.followerPoints} for anyone later.`), h("div", { class: "list" }, ...milestonesOf(game).map((milestone) => {
      const taken = game.milestones[milestone.id];
      const mine = Math.min(milestone.target, milestone.progress(game, me));
      const rival = [...game.houses].filter((other) => other.id > 0).sort((a, b) => milestone.progress(game, b) - milestone.progress(game, a))[0];
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, milestone.text), h("small", {}, taken ? `Won by ${taken.map(nameOf).join(" and ")}.${taken.includes(0) || game.followers[milestone.id]?.includes(0) ? "" : ` You ${mine} of ${milestone.target}, still worth ${RULES.followerPoints}.`}` : `You ${mine} of ${milestone.target}. ${rival?.name.replace("House ", "")} ${rival ? milestone.progress(game, rival) : 0}.`)), !taken && h("div", { class: "bar" }, h("i", { style: `width:${(100 * mine) / milestone.target}%` })));
    }))),
    unfold(`Awards: you hold ${scoreOf(game, me).awards} points`, h("small", {}, `For having the most of something when the contest ends. ${RULES.awardPoints[0]} points, ${RULES.awardTie} each if you tie, ${RULES.awardPoints[1]} for second.`), h("div", { class: "list" }, ...awardsOf(game).map((award) => {
      const most = Math.max(...game.houses.map((house) => award.progress(game, house)));
      const leaders = game.houses.filter((house) => award.progress(game, house) === most);
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, award.text), h("small", {}, most > 0 ? `${leaders.length === 1 && leaders[0]?.id === 0 ? "You lead" : `${leaders.map(({ id, name }) => (id === 0 ? "You" : name.replace("House ", ""))).join(", ")} ${leaders.length > 1 ? "tie" : "leads"}`} with ${most}. ${leaders.length === 1 && leaders[0]?.id === 0 ? chaser(award) : `You have ${award.progress(game, me)}, worth ${awardPoints(game, me, award)}.`}` : "Nobody yet")));
    }))),
    unfold("Legacies: one to choose on the last day", h("small", {}, `What your House will be remembered for. Up to ${RULES.legacyMost[game.kind.short ? "short" : "full"]} points, or half if a rival with more picks the same.`), h("div", { class: "list" }, ...legacyRows(game))),
    h("details", {}, h("summary", {}, "Where every House's points come from"), scoreTable(game, order), h("small", {}, "Planet is 20 to start with, plus 1 for every step of warmth, oxygen or water a House ordered. City counts points, not cities. Cards are projects and daily goals. Bonus is from breakthroughs and places. Prizes are milestones, awards as they stand and, at the end, the legacy.")),
    h("button", { onclick: leave }, "Leave for now. This contest is saved"));
};

