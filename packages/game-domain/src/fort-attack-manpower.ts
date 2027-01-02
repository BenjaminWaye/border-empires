import { defendingFortVariant, isFortDefending } from "@border-empires/shared";
import type { DomainFortState } from "./domain-tile-structure-states.js";

/** How many times the usual manpower an attack on this tile costs, by the fort defending it; 1 with none. */
export const fortAttackManpowerMultiplier = (tile: { fort?: DomainFortState | undefined }): number => {
  if (!isFortDefending(tile.fort)) return 1;
  const variant = defendingFortVariant(tile.fort);
  if (variant === "THUNDER_BASTION") return 20;
  if (variant === "TITANIUM_BASTION") return 10;
  if (variant === "PALISADE") return 1.5;
  return 5;
};
