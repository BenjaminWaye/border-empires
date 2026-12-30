// What taking an Insurgent camp pays, said before the attack: a player short of coin attacked one on a hunch
// (fast playtest run 14, pt-techtree). A camp is their SETTLED tile; the FRONTIER land around it pays nothing.
import { AFC_SPECIALIZATIONS, type AfcSpecialization, BARBARIAN_CAPTURE_PLUNDER_GOLD } from "@border-empires/shared";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/** "Camp taken: +10 coin", or "" when no target is a camp. */
export const campRewardNote = (state: Partial<Pick<ClientState, "domainIds">>, targets: ReadonlyArray<Pick<Tile, "ownerId" | "ownershipState"> | undefined>): string => {
  const camps = targets.filter((tile) => isPlanetaryDefenseOwnerId(tile?.ownerId) && tile?.ownershipState === "SETTLED").length;
  if (camps === 0) return "";
  const upgrades: readonly AfcSpecialization[] = AFC_SPECIALIZATIONS;
  const bounty = upgrades.reduce((sum, afc) => sum + (state.domainIds?.includes(afc.id) ? afc.effects.barbarianCaptureCoinBonus ?? 0 : 0), 0);
  return `${camps === 1 ? "Camp" : `${camps} camps`} taken: +${camps * (BARBARIAN_CAPTURE_PLUNDER_GOLD + bounty)} coin`;
};
