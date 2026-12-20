// The result of a town tier upgrade (Playtest Run 7: the sheet closed and nothing said the upgrade had landed).
// Two places, raised only when the server's tile update shows the new tier:
// - a map marker on the town. Map markers replaced toasts (owner, 2026-11-28; client-action-markers.ts), but they
//   wait while a screen covers the map, and upgrades are usually made from the town screen, so
// - the town screen also shows the result on its growth row for a short while (townTierUpgradeNote).
// The Unruly part comes from the biota forecast the player confirmed: the player update that follows the tile update
// still lists the town at its old tier (a Town is not listed at all), so a forecast made now would be stale.
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import type { ClientState } from "../client-state/client-state.js";
import type { NextTierBiotaShortfall } from "../client-town-biota/client-town-biota-forecast.js";
import { townNextTierBiotaShortfall } from "../client-town-biota/client-town-next-tier-biota.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import type { TownPopulationTier } from "./client-town-tier-upgrade-fx.js";

/** A forecast confirmed this long ago is no longer used (the upgrade was rejected or never answered). */
export const UPGRADE_FORECAST_TTL_MS = 120_000;
/** How long the town screen shows the result. */
export const UPGRADE_NOTE_MS = 30_000;
const MAX_ENTRIES = 16;

type Forecast = { shortfall: NextTierBiotaShortfall | undefined; at: number };
const forecasts = new Map<string, Forecast>();
const notes = new Map<string, { label: string; until: number }>();

const bounded = <V>(map: Map<string, V>, key: string, value: V): void => {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
};

/** Keeps the biota forecast the player confirmed for the upgrade just sent. */
export const rememberTownTierUpgradeForecast = (key: string, shortfall: NextTierBiotaShortfall | undefined, nowMs: number): void =>
  bounded(forecasts, key, { shortfall, at: nowMs });

/** "Aelwatch is now a City", plus "· Unruly: 0 of 1 biota" (or "· biota short by 1") when short of sedative biota. */
export const townTierUpgradeResultLabel = (townName: string | undefined, tier: TownPopulationTier, shortfall: NextTierBiotaShortfall | undefined): string => {
  const unruly = !shortfall ? "" : shortfall.kind === "shared" ? ` · biota short by ${shortfall.shortBy}` : ` · Unruly: ${shortfall.received} of ${shortfall.needed} biota`;
  return `${townName ?? "Your town"} is now a ${displayTownPopulationTierLabel(tier)}${unruly}`;
};

/** The town screen's result line for `key`, while it is fresh. */
export const townTierUpgradeNote = (key: string, nowMs: number): string | undefined => {
  const note = notes.get(key);
  if (!note) return undefined;
  if (note.until > nowMs) return note.label;
  notes.delete(key);
  return undefined;
};

/** Marks the town with its new tier on the map and on its town screen. */
export const announceTownTierUpgrade = (
  state: Pick<ClientState, "tiles" | "me" | "manpowerBreakdown" | "resourceSlots">,
  upgrade: { key: string; x: number; y: number; tier: TownPopulationTier; townName: string | undefined },
  nowMs: number,
  show: (x: number, y: number, label: string) => void = showActionMarker
): void => {
  const confirmed = forecasts.get(upgrade.key);
  forecasts.delete(upgrade.key);
  // No confirmed forecast (an upgrade sent from another device or tab): forecast from the town as the client has it.
  const town = state.tiles.get(upgrade.key);
  const shortfall = confirmed && nowMs - confirmed.at <= UPGRADE_FORECAST_TTL_MS
    ? confirmed.shortfall
    : town ? townNextTierBiotaShortfall(state, town, upgrade.tier) : undefined;
  const label = townTierUpgradeResultLabel(upgrade.townName, upgrade.tier, shortfall);
  bounded(notes, upgrade.key, { label, until: nowMs + UPGRADE_NOTE_MS });
  show(upgrade.x, upgrade.y, label);
};

/** Test helper. */
export const resetTownTierUpgradeResults = (): void => {
  forecasts.clear();
  notes.clear();
};
