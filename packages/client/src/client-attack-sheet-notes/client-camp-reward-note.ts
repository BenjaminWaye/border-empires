// What taking an Insurgent camp pays, said before the attack: a player short of coin attacked one on a hunch
// (fast playtest run 14, pt-techtree). A camp is their SETTLED tile; the FRONTIER land around it pays nothing.
import { AFC_SPECIALIZATIONS, type AfcSpecialization, BARBARIAN_CAPTURE_PLUNDER_GOLD } from "@border-empires/shared";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/** What taking this tile's camp pays, the player's upgrades included; 0 when it is no camp. */
export const campCoin = (state: Partial<Pick<ClientState, "domainIds">>, tile: Pick<Tile, "ownerId" | "ownershipState"> | undefined): number => {
  if (!isPlanetaryDefenseOwnerId(tile?.ownerId) || tile?.ownershipState !== "SETTLED") return 0;
  const upgrades: readonly AfcSpecialization[] = AFC_SPECIALIZATIONS;
  return BARBARIAN_CAPTURE_PLUNDER_GOLD + upgrades.reduce((sum, afc) => sum + (state.domainIds?.includes(afc.id) ? afc.effects.barbarianCaptureCoinBonus ?? 0 : 0), 0);
};

/** "Camp taken: +10 coin", or "" when no target is a camp. */
export const campRewardNote = (state: Partial<Pick<ClientState, "domainIds">>, targets: ReadonlyArray<Pick<Tile, "ownerId" | "ownershipState"> | undefined>): string => {
  const pays = targets.map((tile) => campCoin(state, tile)).filter((coin) => coin > 0);
  return pays.length === 0 ? "" : `${pays.length === 1 ? "Camp" : `${pays.length} camps`} taken: +${pays.reduce((sum, coin) => sum + coin, 0)} coin`;
};

/**
 * The risk the win chance leaves out: a camp can strike an army waiting beside it, and an army beaten there falls back. Three
 * regiments sent at 67% were gone before they attacked (six-player playtest 2027-01-04, pt-explorer).
 */
export const campStrikeNote = (target: Pick<Tile, "ownerId" | "ownershipState"> | undefined): string =>
  flagsFillFromRegimentsOnly() && campCoin({}, target) > 0 ? "The camp may strike first. If it wins, your army falls back at half strength" : "";
