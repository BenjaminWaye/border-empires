// What the plot pick's build does for the town, shown beside its price (client-hud-v2-town-plot-pick.ts):
// "Town coin 320 → 365/day (+45)" for Manufactories, else the building's own town totals ("Manpower cap +450").
// The pick bar hides the town screen, so without this a player chose how many to build with no sight of what
// they would get (2026-12-25 playtest).
import type { BuildableStructureType } from "@border-empires/shared";
import { resolvedTownCoastal, resolvedTownTerrainProfileId, townFocusMultipliers, townTerrainModifiers } from "@border-empires/shared";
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
import { linkedTowns } from "../client-town-links/client-town-links.js";
import type { ClientState } from "../client-state/client-state.js";
import { townTileAtFocus } from "../client-town-focus/client-town-focus-projection.js";
import type { Tile } from "../client-types.js";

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
 * The town's coin per minute with `count` more working Manufactories: townGoldPerMinuteForPlayer
 * (player-update-economy.ts) run from the figure the server sent, since each copy adds its own share of the plain coin. Undefined while that figure is unknown.
 */
export const coinPerMinuteWithManufactories = (town: Town, count: number, clearingHouseUpliftMult: number, landBiome?: Tile["landBiome"]): number | undefined => {
  const now = town.goldPerMinute;
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  const share = manufactoryGoldProductionMultiplier(count, Boolean(town.clearingHouseActive), clearingHouseUpliftMult) - 1;
  const starts = count > 0 ? startingCoinPerMinute(town, landBiome) : 0;
  return now + townFocusMultipliers(town).coin * (starts + plainCoinPerMinute(town, landBiome) * share + townFlatCoinPerMinute(count));
};

/** The town's coin per minute once `linked` towns are joined to it by the network's first Trade Nexus: like every bonus, a share of the plain coin. */
const coinPerMinuteWithLinks = (town: Town, linked: number, stepBonusAdd: number, landBiome: Tile["landBiome"]): number | undefined => {
  const now = town.goldPerMinute;
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  // The Nexus is a coin building too, so it starts the town's own coin.
  return now + townFocusMultipliers(town).coin * (startingCoinPerMinute(town, landBiome) + plainCoinPerMinute(town, landBiome) * connectedTownCoinBonus(linked, stepBonusAdd));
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
  return { from: Math.round(before * MINUTES_PER_DAY), to: Math.round(then * MINUTES_PER_DAY) };
};

const coinChangeText = ({ from, to }: { from: number; to: number }): string => `Town coin ${fmt(from)} → ${fmt(to)}/day (+${fmt(to - from)})`;

const NO_GAIN = {
  unfed: "No coin from this town until it is fed",
  served: "A Trade Nexus already serves this town: no extra coin",
  unlinked: "No other town linked by garrisoned land: no extra coin yet"
} as const;

/** True for a line saying the building adds nothing: in gain green it read as good news (fast playtest run 12, pt-grandparent). */
export const plotEffectIsWarning = (text: string): boolean => (Object.values(NO_GAIN) as string[]).includes(text);

const manufactoryCoinText = (tile: Tile, count: number, upliftMult: number): string | undefined => {
  if (tile.town?.isFed === false) return NO_GAIN.unfed;
  const change = coinPerDayChange(tile, (town) => coinPerMinuteWithManufactories(town, count, upliftMult, tile.landBiome));
  return change && coinChangeText(change);
};

/**
 * What a Trade Nexus pays: every town linked to this one earns more, this one included. A player paid for the
 * Manifest and never built it, as nothing said whether their towns were linked (fast playtest run 9, pt-oldphone).
 */
const tradeNexusCoinText = (tiles: ReadonlyMap<string, Tile>, tile: Tile, stepBonusAdd: number): string | undefined => {
  if ((tile.town?.connectedTownBonus ?? 0) > 0) return NO_GAIN.served;
  const linked = linkedTowns(tiles, tile);
  if (linked.length === 0) return NO_GAIN.unlinked;
  let total = 0;
  let own: { from: number; to: number } | undefined;
  for (const town of [tile, ...linked]) {
    // Served by another Nexus, or unfed: this one adds nothing there.
    if ((town.town?.connectedTownBonus ?? 0) > 0 || town.town?.isFed === false) continue;
    const links = town === tile ? linked.length : linkedTowns(tiles, town).length;
    const change = coinPerDayChange(town, (summary) => coinPerMinuteWithLinks(summary, links, stepBonusAdd, town.landBiome));
    if (!change) return undefined;
    total += change.to - change.from;
    if (town === tile) own = change;
  }
  return `${own ? `${coinChangeText(own)} · ` : ""}${linked.length + 1} linked towns: +${fmt(total)} coin/day`;
};

/** What the player's AFC upgrades add to each linked town's step (Scholastic Exchanges, Imperial Roads), as the sim sums it. */
const linkStepBonus = (state: Pick<ClientState, "domainIds"> & Partial<Pick<ClientState, "domainCatalog">>): number =>
  (state.domainCatalog ?? []).reduce((sum, domain) => {
    const add = state.domainIds.includes(domain.id) ? domain.effects?.connectedTownStepBonusAdd : undefined;
    return sum + (typeof add === "number" ? add : 0);
  }, 0);

/** What `count` more of `type` add once built; "" for a building whose effect is not a plain town total. */
export const plotBuildEffectText = (state: Pick<ClientState, "domainIds"> & Partial<Pick<ClientState, "tiles" | "domainCatalog">>, tile: Tile, type: BuildableStructureType, count: number): string => {
  // Works start out refining; the totals below count them as selling off, which a new one is not.
  if ((CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES as readonly string[]).includes(type)) return "";
  const clearingHouseUpliftMult = afcEffectMultiplier(state.domainIds, "clearingHouseUpliftMult");
  const coin = type === "MANUFACTORY" ? manufactoryCoinText(tile, count, clearingHouseUpliftMult)
    : type === "TRADE_NEXUS" && state.tiles ? tradeNexusCoinText(state.tiles, tile, linkStepBonus(state)) : undefined;
  if (coin) return coin;
  const counts: Partial<Record<ModifierStructureType, number>> = { [type]: count };
  return townModifierTotalsFromCounts(counts, { clearingHouseActive: Boolean(tile.town?.clearingHouseActive), clearingHouseUpliftMult })
    .flatMap((group) => group.modifiers.map((modifier) => `${modifier.statLabel} ${modifier.valueText}`))
    .join(" · ");
};

/** A Trade Nexus that would pay nothing here, said on its build row: a player spent 60 coin towards one first (fast playtest run 13, pt-techtree). */
export const buildNoGainText = (state: Parameters<typeof plotBuildEffectText>[0], town: Tile, actionId: string): string | undefined => {
  if (actionId !== "build_trade_nexus") return undefined;
  const text = plotBuildEffectText(state, town, "TRADE_NEXUS", 1);
  return plotEffectIsWarning(text) ? text : undefined;
};
