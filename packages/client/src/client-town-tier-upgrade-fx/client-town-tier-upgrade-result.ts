// The result of a town tier upgrade, as a map marker on the town (Playtest Run 7: the sheet closed and nothing
// said the upgrade had landed). A map marker, not a toast: the owner replaced top-of-screen toasts with markers
// that fade (client-action-markers.ts, 2026-11-28). Raised only when the server's tile update shows the new tier.
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import type { ClientState } from "../client-state/client-state.js";
import { nextTierBiotaShortfall, type NextTierBiotaShortfall } from "../client-town-biota/client-town-biota-forecast.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";
import type { TownPopulationTier } from "./client-town-tier-upgrade-fx.js";

/** "Aelwatch is now a City", plus "· Unruly: 1 of 3 biota" when the new tier is short of sedative biota. */
export const townTierUpgradeResultLabel = (townName: string | undefined, tier: TownPopulationTier, shortfall: NextTierBiotaShortfall | undefined): string =>
  `${townName ?? "Your town"} is now a ${displayTownPopulationTierLabel(tier)}${shortfall ? ` · Unruly: ${shortfall.received} of ${shortfall.needed} biota` : ""}`;

/**
 * Marks the town with its new tier. The biota forecast runs on the supply list as the client holds it: the player
 * update that follows the tile update still lists the town at its old tier, so the forecast places it at the new one.
 */
export const announceTownTierUpgrade = (
  state: Pick<ClientState, "manpowerBreakdown" | "resourceSlots">,
  upgrade: { key: string; x: number; y: number; tier: TownPopulationTier; townName: string | undefined },
  show: (x: number, y: number, label: string) => void = showActionMarker
): void => {
  const shortfall = nextTierBiotaShortfall(upgrade.key, upgrade.tier, state.manpowerBreakdown.biotaTowns, state.resourceSlots.bonusSupply?.supply.LUXURY_BIOTA ?? 0);
  show(upgrade.x, upgrade.y, townTierUpgradeResultLabel(upgrade.townName, upgrade.tier, shortfall));
};
