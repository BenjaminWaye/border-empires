// What the plot pick's build does for the town, shown beside its price (client-hud-v2-town-plot-pick.ts):
// "Town coin 320 → 365/day (+45)" for Manufactories, else the building's own town totals ("Manpower cap +450").
// The pick bar hides the town screen, so without this a player chose how many to build with no sight of what
// they would get (2026-12-25 playtest).
import type { BuildableStructureType } from "@border-empires/shared";
import { FARM_PLOT_FOOD_SLOT_SUPPLY, resolvedTownCoastal, resolvedTownTerrainProfileId, townFocusMultipliers, townTerrainModifiers } from "@border-empires/shared";
import {
  CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES,
  connectedTownCoinBonus,
  manufactoryGoldProductionMultiplier,
  plainTownCoinPerMinute,
  townFlatCoinPerMinute,
  townModifierTotalsFromCounts,
  townCoinBonusMultiplier,
  townPopulationMultiplier,
  type ModifierStructureType
} from "@border-empires/game-domain";
import { afcEffectMultiplier } from "../client-afc-upgrades/client-afc-effect.js";
import { tileCoinPerMinute } from "../client-coin-income/client-coin-income.js";
import { plainEffectFigure, type EffectIcon } from "./client-hud-v2-build-effects.js";
import { foodReachOn, foodReachText, isFoodReachType } from "../client-food-reach/client-food-reach.js";
import { bestOpenPlot, siteGain } from "../client-building-site/client-building-site.js";
import { arsenalShares, formatPercent } from "../client-weapons-factory-overview/client-weapons-factory-overview.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import type { TownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import { linkedTowns } from "../client-town-links/client-town-links.js";
import type { ClientState } from "../client-state/client-state.js";
import { townTileAtFocus } from "../client-town-focus/client-town-focus-projection.js";
import type { Tile, TileActionDef } from "../client-types.js";

const MINUTES_PER_DAY = 1_440;
const fmt = (value: number): string => value.toLocaleString("en-US");

type Town = NonNullable<Tile["town"]>;

/** The town's plain coin per minute, which every percentage bonus is measured on (town-coin.ts in game-domain). */
const plainCoinPerMinute = (town: Town, landBiome: Tile["landBiome"]): number => {
  const terrain = townTerrainModifiers(
    resolvedTownTerrainProfileId(town.terrainProfile, landBiome),
    resolvedTownCoastal(town.terrainProfile, landBiome, town.coastal)
  );
  // An older payload has no inner-ring counts: the whole ring's share stands in for it.
  const held = town.supportInnerCurrent ?? town.supportCurrent;
  const max = town.supportInnerMax ?? town.supportMax;
  return plainTownCoinPerMinute(terrain.goldMultiplier, max > 0 ? held / max : 1);
};

/** The coin a town making none yet starts to make with its first coin building; 0 for one already running. */
const startingCoinPerMinute = (town: Town, landBiome: Tile["landBiome"]): number => {
  if ((town.goldPerMinute ?? 0) > 0.0001 || (town.manufactoryCount ?? 0) > 0) return 0;
  const outerHeld = town.supportCurrent - (town.supportInnerCurrent ?? 0);
  const outerMax = town.supportMax - (town.supportInnerMax ?? 0);
  return plainCoinPerMinute(town, landBiome) * townCoinBonusMultiplier({
    tierMultiplier: townPopulationMultiplier(town.populationTier),
    outerRatio: outerMax > 0 ? outerHeld / outerMax : 0,
    connectedTownBonus: town.connectedTownBonus ?? 0,
    manufactoryMultiplier: 1
  });
};

/**
 * The town's coin per minute with `count` more working Manufactories (in plain copies: one on good ground counts for more), and `siteCoinPerDay` from a Trade Nexus's place: townGoldPerMinuteForPlayer
 * (player-update-economy.ts) run from the figure the server sent, since each copy adds its own share of the plain coin. Undefined while that figure is unknown.
 */
export const coinPerMinuteWithManufactories = (town: Town, count: number, clearingHouseUpliftMult: number, landBiome?: Tile["landBiome"], siteCoinPerDay = 0): number | undefined => {
  const now = town.goldPerMinute;
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  const share = manufactoryGoldProductionMultiplier(count, Boolean(town.clearingHouseActive), clearingHouseUpliftMult) - 1;
  const starts = count > 0 ? startingCoinPerMinute(town, landBiome) : 0;
  return now + townFocusMultipliers(town).coin * (starts + plainCoinPerMinute(town, landBiome) * share + townFlatCoinPerMinute(count, siteCoinPerDay / MINUTES_PER_DAY));
};

/** The town's coin per minute once `linked` towns are joined to it by the network's first Trade Nexus: like every bonus, a share of the plain coin. */
const coinPerMinuteWithLinks = (town: Town, linked: number, stepBonusAdd: number, landBiome: Tile["landBiome"], siteCoinPerDay = 0): number | undefined => {
  const now = town.goldPerMinute;
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  // The Nexus is a coin building too, so it starts the town's own coin.
  return now + townFocusMultipliers(town).coin * (startingCoinPerMinute(town, landBiome) + plainCoinPerMinute(town, landBiome) * connectedTownCoinBonus(linked, stepBonusAdd) + siteCoinPerDay / MINUTES_PER_DAY);
};

/** The town screen's coin per day now and once the town makes what `after` returns; undefined while its coin is unknown. */
const coinPerDayChange = (tile: Tile, after: (town: Town) => number | undefined): { from: number; to: number } | undefined => {
  // The coin the town screen shows: at the focus just picked, even before the server applies it.
  const shown = townTileAtFocus(tile);
  const town = shown.town;
  const next = town ? after(town) : undefined;
  if (!town || next === undefined) return undefined;
  const before = tileCoinPerMinute(shown);
  // A dock town's figure is the server's own total, so the gain is added to it; elsewhere the town screen's figure
  // is derived from the town (sabotage included), so derive the new one the same way.
  const then = shown.dockId ? before + next - town.goldPerMinute! : tileCoinPerMinute({ ...shown, town: { ...town, goldPerMinute: next } });
  return { from: before * MINUTES_PER_DAY, to: then * MINUTES_PER_DAY };
};

const coinChangeText = (change: { from: number; to: number }): string => {
  const from = Math.round(change.from);
  const to = Math.round(change.to);
  return `Town coin ${fmt(from)} → ${fmt(to)}/day (+${fmt(to - from)})`;
};

const NO_GAIN = {
  unfed: "No coin from this town until it is fed",
  served: "A Trade Nexus already serves this town: no extra coin",
  unlinked: "No other town linked by garrisoned land: no extra coin yet"
} as const;

/** True for a line saying the building adds nothing: in gain green it read as good news (fast playtest run 12, pt-grandparent). */
export const plotEffectIsWarning = (text: string): boolean => (Object.values(NO_GAIN) as string[]).includes(text);

/** Where the builds would go decides what they give (client-building-site.ts); without plots each counts as a plain copy. */
type PlotState = Pick<ClientState, "domainIds"> & Partial<Pick<ClientState, "tiles" | "me" | "domainCatalog">> & { ordered?: readonly string[] | undefined };
const gainOn = (state: PlotState, tile: Tile, type: BuildableStructureType, count: number, plots: readonly string[] | undefined): { strength: number; nexus: number; coming: number } => {
  if (!plots || !state.tiles || state.me === undefined) return { strength: count, nexus: 0, coming: 0 };
  const gain = siteGain({ tiles: state.tiles, me: state.me, ordered: state.ordered }, tile, type, plots);
  return { strength: gain.manufactoryStrength, nexus: gain.tradeNexusCoinPerDay, coming: gain.comingStrength };
};

const manufactoryChange = (state: PlotState, tile: Tile, count: number, upliftMult: number, plots?: readonly string[]): { from: number; to: number } | undefined => {
  const { strength, nexus, coming } = gainOn(state, tile, "MANUFACTORY", count, plots);
  const withMore = (copies: number, siteCoin: number) => coinPerDayChange(tile, (town) => coinPerMinuteWithManufactories(town, copies, upliftMult, tile.landBiome, siteCoin));
  const then = withMore(coming + strength, nexus);
  // One still going up starts the town's coin, not this one: a second Manufactory promised all of it again (fast playtest run 17, pt-oldphone).
  const before = coming > 0 ? withMore(coming, 0) : undefined;
  return then && { from: before?.to ?? then.from, to: then.to };
};

const manufactoryCoinText = (state: PlotState, tile: Tile, count: number, upliftMult: number, plots?: readonly string[]): string | undefined => {
  if (tile.town?.isFed === false) return NO_GAIN.unfed;
  const change = manufactoryChange(state, tile, count, upliftMult, plots);
  return change && coinChangeText(change);
};

/** What a Trade Nexus on `plots` pays: this town's own change, and every linked town's together. */
const tradeNexusChange = (state: PlotState, tile: Tile, plots?: readonly string[]): { own?: { from: number; to: number }; total: number; linked: number } | undefined => {
  const tiles = state.tiles;
  if (!tiles) return undefined;
  const stepBonusAdd = linkStepBonus(state);
  const site = gainOn(state, tile, "TRADE_NEXUS", 0, plots).nexus;
  const linked = (tile.town?.connectedTownBonus ?? 0) > 0 ? [] : linkedTowns(tiles, tile);
  let total = 0;
  let own: { from: number; to: number } | undefined;
  for (const town of [tile, ...linked]) {
    if (town.town?.isFed === false) continue;
    // Served by another Nexus: this one adds nothing there but what its own place pays.
    const served = (town.town?.connectedTownBonus ?? 0) > 0;
    if (served && town !== tile) continue;
    const links = served ? 0 : town === tile ? linked.length : linkedTowns(tiles, town).length;
    const change = coinPerDayChange(town, (summary) => coinPerMinuteWithLinks(summary, links, stepBonusAdd, town.landBiome, town === tile ? site : 0));
    if (!change) return undefined;
    total += Math.round(change.to) - Math.round(change.from);
    if (town === tile) own = change;
  }
  return { ...(own ? { own } : {}), total, linked: linked.length };
};

/**
 * What a Trade Nexus pays: every town linked to this one earns more, this one included. A player paid for the
 * Manifest and never built it, as nothing said whether their towns were linked (fast playtest run 9, pt-oldphone).
 */
const tradeNexusCoinText = (state: PlotState, tile: Tile, plots?: readonly string[]): string | undefined => {
  const change = tradeNexusChange(state, tile, plots);
  if (!change) return undefined;
  if (change.linked === 0) {
    // Its place by the water, or beside Manufactories, pays even with no town to link.
    if (gainOn(state, tile, "TRADE_NEXUS", 0, plots).nexus > 0) return tile.town?.isFed === false ? NO_GAIN.unfed : change.own && coinChangeText(change.own);
    return (tile.town?.connectedTownBonus ?? 0) > 0 ? NO_GAIN.served : NO_GAIN.unlinked;
  }
  return `${change.own ? `${coinChangeText(change.own)} · ` : ""}${change.linked + 1} linked towns: +${fmt(change.total)} coin/day`;
};

/** What the player's AFC upgrades add to each linked town's step (Scholastic Exchanges, Imperial Roads), as the sim sums it. */
const linkStepBonus = (state: Pick<ClientState, "domainIds"> & Partial<Pick<ClientState, "domainCatalog">>): number =>
  (state.domainCatalog ?? []).reduce((sum, domain) => {
    const add = state.domainIds.includes(domain.id) ? domain.effects?.connectedTownStepBonusAdd : undefined;
    return sum + (typeof add === "number" ? add : 0);
  }, 0);

const part = (value: number): string => (Math.round(value * 10) / 10).toLocaleString("en-US");

/** What `count` more of `type` add once built, on `plots` when they are chosen; "" for a building whose effect is not a plain town total. */
export const plotBuildEffectText = (state: PlotState, tile: Tile, type: BuildableStructureType, count: number, plots?: readonly string[]): string => {
  // Works start out refining; the totals below count them as selling off, which a new one is not.
  if ((CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES as readonly string[]).includes(type)) return "";
  const clearingHouseUpliftMult = afcEffectMultiplier(state.domainIds, "clearingHouseUpliftMult");
  const coin = type === "MANUFACTORY" ? manufactoryCoinText(state, tile, count, clearingHouseUpliftMult, plots)
    : type === "TRADE_NEXUS" ? tradeNexusCoinText(state, tile, plots) : undefined;
  if (coin) return coin;
  if (type === "FARM_PLOT" && plots) {
    const food = part(farmFood(state, tile, plots));
    return `+${food} food${food.includes(".") ? " · halves add up" : ""}`; // slots count whole, over all your plots
  }
  if (isFoodReachType(type)) {
    const [reach] = plots?.length && state.tiles && state.me !== undefined ? foodReachOn({ tiles: state.tiles, me: state.me }, type, plots.slice(0, 1)) : [];
    return reach ? foodReachText(type, reach) : "";
  }
  if (isWeaponsFactory(type)) {
    const { attack, defense } = armsGain(state, tile, type, count, plots);
    const figures = [`Empire attack ${formatPercent(attack)}`, `Empire defense ${formatPercent(defense)}`];
    return (type === "UMBRITE_WEAPONS_FACTORY" ? figures : figures.reverse()).join(" · ");
  }
  const counts: Partial<Record<ModifierStructureType, number>> = { [type]: count };
  return townModifierTotalsFromCounts(counts, { clearingHouseActive: Boolean(tile.town?.clearingHouseActive), clearingHouseUpliftMult })
    .flatMap((group) => group.modifiers.map((modifier) => `${modifier.statLabel} ${modifier.valueText}`))
    .join(" · ");
};

const farmFood = (state: PlotState, tile: Tile, plots: readonly string[]): number =>
  plots.length * (FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT ?? 0) +
  (state.tiles && state.me !== undefined ? siteGain({ tiles: state.tiles, me: state.me, ordered: state.ordered }, tile, "FARM_PLOT", plots).food : 0);

const isWeaponsFactory = (type: string | undefined): type is "TITANIUM_WEAPONS_FACTORY" | "UMBRITE_WEAPONS_FACTORY" =>
  type === "TITANIUM_WEAPONS_FACTORY" || type === "UMBRITE_WEAPONS_FACTORY";

/** Attack and defense `count` more Weapons Factories add to the empire, the lift they give the ones beside them included. */
const armsGain = (state: PlotState, tile: Tile, type: "TITANIUM_WEAPONS_FACTORY" | "UMBRITE_WEAPONS_FACTORY", count: number, plots?: readonly string[]): { attack: number; defense: number } => {
  const copies = plots && state.tiles && state.me !== undefined
    ? siteGain({ tiles: state.tiles, me: state.me, ordered: state.ordered }, tile, type, plots).arsenal
    : { titanium: type === "TITANIUM_WEAPONS_FACTORY" ? count : 0, umbrite: type === "UMBRITE_WEAPONS_FACTORY" ? count : 0 };
  return arsenalShares(copies, afcEffectMultiplier(state.domainIds, "factoryDefenseContributionMult"));
};

const plotAt = (key: string): { x: number; y: number } => {
  const [x, y] = key.split(",").map(Number) as [number, number];
  return { x, y };
};

/** What hovers over a plot: coin or food, or for a Weapons Factory the percent of what it is best at. */
const yieldIcon = (type: BuildableStructureType): PlotYield["icon"] =>
  type === "FARM_PLOT" ? "food" : type === "TITANIUM_WEAPONS_FACTORY" ? "defense" : type === "UMBRITE_WEAPONS_FACTORY" ? "attack" : "coin";

export type PlotYield = { key: string; x: number; y: number; icon: EffectIcon; value: number; text: string; best: boolean };

/**
 * What the pick's building would give on each plot it can go on, shown over the map (client-plot-yields/), for every
 * building with a figure of its own (owner 2026-12-31). No plot is best for one that gives the same everywhere. None
 * while the town's own coin is unknown.
 */
export const plotYields = (state: PlotState, pick: Pick<TownPlotPlacement, "townKey" | "actionId" | "candidates" | "ordered">): PlotYield[] => {
  const town = state.tiles?.get(pick.townKey);
  const type = structureTypeForTileAction(pick.actionId as TileActionDef["id"]);
  if (!town?.town || !type) return [];
  if (isFoodReachType(type)) {
    const reach = state.tiles && state.me !== undefined ? foodReachOn({ tiles: state.tiles, me: state.me }, type, pick.candidates) : [];
    const top = Math.max(0, ...reach.map(({ food }) => food));
    return reach.map(({ key, food }) => ({ key, ...plotAt(key), icon: "food", value: food, text: part(food), best: food > 0 && food === top }));
  }
  if (type !== "MANUFACTORY" && type !== "TRADE_NEXUS" && type !== "FARM_PLOT" && !isWeaponsFactory(type)) {
    const same = plainEffectFigure(pick.actionId as TileActionDef["id"]);
    return same ? pick.candidates.map((key) => ({ key, ...plotAt(key), icon: same.icon, value: 1, text: same.text, best: false })) : [];
  }
  const uplift = afcEffectMultiplier(state.domainIds, "clearingHouseUpliftMult");
  const sites = { ...state, ordered: pick.ordered };
  const valueOn = (key: string): number | undefined => {
    if (type === "FARM_PLOT") return farmFood(sites, town, [key]);
    if (isWeaponsFactory(type)) return armsGain(sites, town, type, 1, [key])[type === "TITANIUM_WEAPONS_FACTORY" ? "defense" : "attack"] * 100;
    if (town.town?.isFed === false) return 0;
    if (type === "TRADE_NEXUS") return tradeNexusChange(sites, town, [key])?.total;
    const change = manufactoryChange(sites, town, 1, uplift, [key]);
    return change && change.to - change.from;
  };
  const values = pick.candidates.map((key) => ({ key, value: valueOn(key) }));
  const top = Math.max(...values.map(({ value }) => value ?? 0));
  return values.flatMap(({ key, value }) => {
    if (value === undefined) return [];
    return [{ key, ...plotAt(key), icon: yieldIcon(type), value, text: `${part(value)}${isWeaponsFactory(type) ? "%" : ""}`, best: value > 0 && value >= top - 0.05 }];
  });
};

/** A Trade Nexus that would pay nothing here, said on its build row: a player spent 60 coin towards one first (fast playtest run 13, pt-techtree). */
export const buildNoGainText = (state: PlotState & Partial<Pick<ClientState, "developmentQueue">>, town: Tile, actionId: string): string | undefined => {
  if (actionId !== "build_trade_nexus") return undefined;
  // Judged on the best plot still open, which may pay by its place alone.
  const best = state.tiles && state.me !== undefined && state.developmentQueue
    ? bestOpenPlot({ tiles: state.tiles, me: state.me, developmentQueue: state.developmentQueue }, town, "TRADE_NEXUS") : undefined;
  const text = plotBuildEffectText(state, town, "TRADE_NEXUS", 1, best ? [best] : undefined);
  return plotEffectIsWarning(text) ? text : undefined;
};
