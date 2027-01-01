// What each building gives, as short icon chips ("+4 coin/day", "+1 biota") instead of a paragraph, so the build
// list can be scanned for food, coin, manpower or war (owner, 2026-12-27). They stand
// alone: no paragraph beside them (owner, 2026-12-29). Figures match the text (client-tile-action-detail-text.ts), from
// the same constants where it uses them.

import {
  BIOTA_SLOTS_PER_SITE, ANCILLARY_DEPOT_BASE_CAP_SHARE, ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE, ANCILLARY_DEPOT_MANPOWER_CAP_BONUS, ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE,
  TRADE_NEXUS_SHORE_COIN_PER_DAY, CENSUS_HALL_POPULATION_BONUS_PER_CONNECTED_INCUBATION_ENGINE, CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT, FARM_PLOT_FOOD_SLOT_SUPPLY, FORT_TIER_LADDER,
  HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS, INCUBATION_ENGINE_INSTANT_POPULATION_BURST, INCUBATION_ENGINE_ONGOING_GROWTH_MULT,
  NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY, OUTPOST_REACH_RADIUS, OBSERVATORY_PROTECTION_RADIUS, OBSERVATORY_VISION_BONUS, SIEGE_TIER_LADDER, TILE_SLOT_BOOST_STRUCTURES,
  TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING, TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING, UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING, VIVARIUM_BIOTA_SLOTS, manpowerPerBatch
} from "@border-empires/shared";
import {
  AETHER_CONDENSER_GOLD_UPKEEP_PER_DAY, TITANIUM_WORKS_GOLD_UPKEEP_PER_DAY, UMBRITE_WORKS_GOLD_UPKEEP_PER_DAY,
  MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN, MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE, MANUFACTORY_INSTANT_GOLD_BONUS, manufactoryGoldProductionMultiplier
} from "@border-empires/game-domain";
import "./client-hud-v2-build-goals.css";
import { resourceSimpleIconUrl } from "../client-resource-icons/client-resource-icons.js";
import { GARRISONS_FIRST_NOTE } from "../client-tile-action-logic/client-tile-action-manpower-support.js";
import type { TileActionDef } from "../client-types.js";
import { townFocusIcon } from "./client-hud-v2-town-focus.js";

export type EffectIcon = "biota" | "food" | "coin" | "manpower" | "growth" | "attack" | "defense" | "other";
export type BuildEffect = { icon: EffectIcon; text: string };
/** `clearingHouse`: whether the town has an active Clearing House (a Manufactory gives more with one); absent when unknown. */
export type BuildEffectContext = {
  clearingHouse?: boolean | undefined;
  /** Why a building would add nothing to this town yet, shown on its row before anyone saves up for it. */
  noGain?: ((id: TileActionDef["id"]) => string | undefined) | undefined;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const line = (paths: string): string =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const image = (url: string): string => `<img src="${url}" alt="" draggable="false">`;

const ICON_HTML: Readonly<Record<EffectIcon, string>> = {
  biota: image(resourceSimpleIconUrl("LUXURY_BIOTA")),
  food: image(resourceSimpleIconUrl("FOOD")),
  coin: image(resourceSimpleIconUrl("GOLD")),
  manpower: townFocusIcon("LEVY"),
  growth: townFocusIcon("GROWTH"),
  attack: line('<path d="M13.5 2.5 6 10M13.5 2.5H10M13.5 2.5V6M3.5 8.5l4 4M5.5 10.5l-3 3"/>'),
  defense: line('<path d="M8 1.8 13 4v4c0 3-2 5-5 6.2C5 13 3 11 3 8V4l5-2.2Z"/>'),
  other: line('<path d="M8 2.5 9.6 6.4 13.5 8 9.6 9.6 8 13.5 6.4 9.6 2.5 8l3.9-1.6L8 2.5Z"/>')
};

export const effectIconHtml = (icon: EffectIcon): string => `<span class="v2t-fx-ico">${ICON_HTML[icon]}</span>`;

const fx = (icon: EffectIcon, text: string): BuildEffect => ({ icon, text });
const pct = (share: number): string => `${Math.round(share * 1000) / 10}%`;
const num = (v: number): string => v.toLocaleString("en-US");

type EffectsOf = (context: BuildEffectContext) => readonly BuildEffect[];

const EFFECTS: Partial<Record<TileActionDef["id"], EffectsOf>> = {
  build_vivarium: () => [fx("biota", `+${VIVARIUM_BIOTA_SLOTS} biota`)],
  build_farm_plot: () => [fx("food", `+${FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT} food`), fx("food", "More on grass, side by side")],
  build_hydrogarden: () => [fx("food", `+${TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN} food`)],
  build_hydrogarden_plot: () => [fx("food", `+${FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT! - FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT!} food`)],
  build_hydroworks: () => [fx("food", `+${HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS} food per Hydrogarden nearby`)],
  build_ministry_hall: () => [fx("food", "Nearby towns need less food")],
  build_manufactory: ({ clearingHouse }) => [
    fx("coin", `+${Math.round(MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * 1_440)} coin/day`),
    ...(clearingHouse === undefined ? [] : [fx("coin", `+${pct(manufactoryGoldProductionMultiplier(1, clearingHouse) - 1)} town coin`)]),
    fx("coin", `+${MANUFACTORY_INSTANT_GOLD_BONUS} at once`),
    fx("coin", "More on hills, desert or ore, side by side")
  ],
  build_clearing_house: () => [fx("coin", `Linked Manufactories give +${pct(MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE)}`)],
  build_trade_nexus: () => [fx("coin", "Linked towns boost each other's coin"), fx("coin", `+${TRADE_NEXUS_SHORE_COIN_PER_DAY} coin/day by water, more by Manufactories`)],
  build_harbor_exchange: () => [fx("coin", "+5 coin/day per linked dock")],
  build_ancillary_depot: () => [
    fx("manpower", `+${ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} manpower cap`),
    fx("manpower", `+${pct(ANCILLARY_DEPOT_BASE_CAP_SHARE)} base cap`)
  ],
  build_ancillary_factory: () => [fx("manpower", `+${manpowerPerBatch(ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE)} manpower per refill`)],
  build_reserve_lattice: () => [fx("manpower", `Linked Depots give +${pct(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE)} base cap`), fx("other", "One per linked town network")],
  build_neural_works: () => [
    fx("manpower", `+${manpowerPerBatch(NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY)} per refill per linked Ancillary Factory`),
    fx("attack", "Faster mustering"),
    fx("other", "One per linked town network")
  ],
  build_incubation_engine: () => [
    fx("growth", `+${num(INCUBATION_ENGINE_INSTANT_POPULATION_BURST)} people at once`),
    fx("growth", `+${pct(INCUBATION_ENGINE_ONGOING_GROWTH_MULT - 1)} growth`)
  ],
  build_census_hall: () => [
    fx("growth", `+${num(CENSUS_HALL_POPULATION_BONUS_PER_CONNECTED_INCUBATION_ENGINE)} people per Incubation Engine`),
    fx("coin", `Town upgrades −${pct(1 - CENSUS_HALL_TOWN_TIER_UPGRADE_GOLD_COST_MULT)} coin`)
  ],
  build_titanium_weapons_factory: () => [
    fx("defense", `+${pct(TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING)} defense`),
    fx("attack", `+${pct(TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING)} attack`),
    fx("defense", "More on hills or by mountains, side by side")
  ],
  build_umbrite_weapons_factory: () => [
    fx("attack", `+${pct(UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING)} attack`),
    fx("defense", `+${pct(UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING)} defense`),
    fx("attack", "More on hills or by mountains, side by side")
  ],
  build_umbrite_works: () => [fx("other", "+1 UMBRITE slot"), fx("coin", `−${UMBRITE_WORKS_GOLD_UPKEEP_PER_DAY} coin/day`)],
  build_titanium_works: () => [fx("other", "+1 TITANIUM slot"), fx("coin", `−${TITANIUM_WORKS_GOLD_UPKEEP_PER_DAY} coin/day`)],
  build_aether_condenser: () => [fx("other", "+1 CRYSTAL slot"), fx("coin", `−${AETHER_CONDENSER_GOLD_UPKEEP_PER_DAY} coin/day`)],
  build_fortification: () => [fx("defense", `Up to ${Math.max(...Object.values(FORT_TIER_LADDER).map((t) => t.defenseMult))}x defense here`)],
  build_siege_camp: () => [fx("attack", `Up to ${Math.max(...Object.values(SIEGE_TIER_LADDER).map((t) => t.attackMult))}x attack from here`)],
  build_cultivation_estate: () => [fx("biota", `+${BIOTA_SLOTS_PER_SITE} biota`)],
  build_reclamation_works: () => [fx("attack", "Up to +10% attack"), fx("defense", "Up to +10% defense")],
  build_relay_beacon: () => [fx("other", `Reach +${OUTPOST_REACH_RADIUS} tiles`), fx("attack", "Small attack bonus")],
  build_observatory: () => [fx("other", "Casts your Aether abilities"), fx("defense", `Blocks Aether abilities within ${OBSERVATORY_PROTECTION_RADIUS}`), fx("other", `+${OBSERVATORY_VISION_BONUS} vision`)],
  build_sky_dock: () => [fx("attack", "Bombards within 30 tiles")],
  build_resonance_grid: () => [fx("defense", "Blocks bombardment within 30 tiles")],
  build_ambaric_transformer: () => [fx("other", "Powers sky and monument structures nearby")]
};

/** A building's effect chips; empty when it has none here, and its row keeps the text instead. */
export const buildEffects = (id: TileActionDef["id"], context: BuildEffectContext = {}): readonly BuildEffect[] => EFFECTS[id]?.(context) ?? [];

export const effectChipHtml = (effect: BuildEffect): string =>
  `<span class="v2t-fx v2t-fx-${effect.icon}">${effectIconHtml(effect.icon)}${esc(effect.text)}</span>`;

/**
 * The figure a building gives by itself, wherever it stands ("+600" of "+600 manpower cap"); undefined when its worth
 * hangs on other buildings or towns, or is no number at all.
 */
export const plainEffectFigure = (actionId: TileActionDef["id"]): { icon: EffectIcon; text: string } | undefined => {
  const first = buildEffects(actionId)[0];
  const figure = first && !/linked|nearby|per (?!refill)/i.test(first.text) ? /^\+([\d.,]+%?)(?= )/.exec(first.text)?.[1] : undefined;
  return first && figure ? { icon: first.icon, text: figure } : undefined;
};

/** The row's chips. A build that garrisons its frontier tile first says so (frontierBuildDetailSuffix): it changes the cost. */
export const buildEffectsHtml = (b: Pick<TileActionDef, "id" | "detail">, context: BuildEffectContext = {}): string => {
  const effects = buildEffects(b.id, context);
  if (effects.length === 0) return "";
  const garrisons = b.detail?.includes(GARRISONS_FIRST_NOTE) ? [fx("other", "Garrisons this tile first")] : [];
  // Losing the beacon standing here changes the deal, and its row has no text to say so.
  const replaces = b.detail?.includes("Replaces this Relay Beacon") ? [fx("other", "Replaces this Relay Beacon")] : [];
  const nothing = context.noGain?.(b.id);
  return `<span class="v2t-fx-row">${[...effects, ...garrisons, ...replaces].map(effectChipHtml).join("")}</span>${nothing ? `<span class="v2t-build-cost v2t-warn">${esc(nothing)}</span>` : ""}`;
};
