// What the plot pick's build does for the town, shown beside its price (client-hud-v2-town-plot-pick.ts):
// "Town coin 320 → 365/day (+45)" for Manufactories, else the building's own town totals ("Manpower cap +450").
// The pick bar hides the town screen, so without this a player chose how many to build with no sight of what
// they would get (2026-12-25 playtest).
import type { BuildableStructureType } from "@border-empires/shared";
import { townFocusMultipliers } from "@border-empires/shared";
import {
  CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES,
  MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN,
  manufactoryGoldProductionMultiplier,
  townModifierTotalsFromCounts,
  type ModifierStructureType
} from "@border-empires/game-domain";
import { afcEffectMultiplier } from "../client-afc-upgrades/client-afc-effect.js";
import { tileCoinPerMinute } from "../client-coin-income/client-coin-income.js";
import type { ClientState } from "../client-state/client-state.js";
import { townTileAtFocus } from "../client-town-focus/client-town-focus-projection.js";
import type { Tile } from "../client-types.js";

const MINUTES_PER_DAY = 1_440;
const fmt = (value: number): string => value.toLocaleString("en-US");

type Town = NonNullable<Tile["town"]>;

/** Coin per minute from works selling off their slot: in the town's figure, but Manufactories don't multiply it. */
const sellOffCoinPerMinute = (town: Town): number => {
  let perDay = 0;
  for (const group of town.townModifierTotals ?? []) {
    for (const modifier of group.modifiers) if (modifier.statLabel === "Sell Off coin") perDay += Number(modifier.valueText) || 0;
  }
  return perDay / MINUTES_PER_DAY;
};

/**
 * The town's coin per minute with `count` more working Manufactories: townGoldPerMinuteForPlayer
 * (player-update-economy.ts) run from the figure the server sent. Undefined while that figure is unknown.
 */
export const coinPerMinuteWithManufactories = (town: Town, count: number, clearingHouseUpliftMult: number): number | undefined => {
  const now = town.goldPerMinute;
  if (typeof now !== "number" || !Number.isFinite(now)) return undefined;
  const owned = town.manufactoryCount ?? (town.hasManufactory ? undefined : 0);
  if (owned === undefined) return undefined;
  const multiplier = (copies: number): number => manufactoryGoldProductionMultiplier(copies, Boolean(town.clearingHouseActive), clearingHouseUpliftMult);
  const focus = townFocusMultipliers(town).coin;
  const flat = MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * owned;
  const base = Math.max(0, now / focus - flat - sellOffCoinPerMinute(town)) / multiplier(owned);
  return now + focus * (base * (multiplier(owned + count) - multiplier(owned)) + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * count);
};

const manufactoryCoinText = (tile: Tile, count: number, upliftMult: number): string | undefined => {
  // The coin the town screen shows: at the focus just picked, even before the server applies it.
  const shown = townTileAtFocus(tile);
  const town = shown.town;
  if (!town) return undefined;
  if (town.isFed === false) return "No coin from this town until it is fed";
  const after = coinPerMinuteWithManufactories(town, count, upliftMult);
  if (after === undefined) return undefined;
  const before = tileCoinPerMinute(shown);
  // A dock town's figure is the server's own total, so the gain is added to it; elsewhere the town screen's figure
  // is derived from the town (sabotage included), so derive the new one the same way.
  const next = shown.dockId ? before + after - town.goldPerMinute! : tileCoinPerMinute({ ...shown, town: { ...town, goldPerMinute: after } });
  const from = Math.round(before * MINUTES_PER_DAY);
  const to = Math.round(next * MINUTES_PER_DAY);
  return `Town coin ${fmt(from)} → ${fmt(to)}/day (+${fmt(to - from)})`;
};

/** What `count` more of `type` add once built; "" for a building whose effect is not a plain town total. */
export const plotBuildEffectText = (state: Pick<ClientState, "domainIds">, tile: Tile, type: BuildableStructureType, count: number): string => {
  // Works start out refining; the totals below count them as selling off, which a new one is not.
  if ((CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES as readonly string[]).includes(type)) return "";
  const clearingHouseUpliftMult = afcEffectMultiplier(state.domainIds, "clearingHouseUpliftMult");
  const coin = type === "MANUFACTORY" ? manufactoryCoinText(tile, count, clearingHouseUpliftMult) : undefined;
  if (coin) return coin;
  const counts: Partial<Record<ModifierStructureType, number>> = { [type]: count };
  return townModifierTotalsFromCounts(counts, { clearingHouseActive: Boolean(tile.town?.clearingHouseActive), clearingHouseUpliftMult })
    .flatMap((group) => group.modifiers.map((modifier) => `${modifier.statLabel} ${modifier.valueText}`))
    .join(" · ");
};
