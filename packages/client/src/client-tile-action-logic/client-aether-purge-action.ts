// The tile menu's Aether Purge row, with the first thing that stands in the way (wire command: AETHER_LANCE).
import { newcomerProtectionReason } from "../client-newcomer-protection/client-newcomer-protection.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { tileActionAvailability } from "./client-tile-action-availability.js";

export type AetherPurgeInput = {
  towerInRange: boolean;
  ownOrAlly: boolean;
  /** Garrisoned or frontier land of another House. */
  purgeable: boolean;
  shielded: boolean;
  cooldownMs: number;
  formatCooldownShort: (ms: number) => string;
};

const purgeBlockedReason = (tile: Pick<Tile, "ownerId" | "town" | "afc">, input: AetherPurgeInput): string => {
  if (!input.towerInRange) return "Need active Aether Tower in range";
  if (input.ownOrAlly) return "Cannot purge your own tiles or those of a House bound to you";
  if (!input.purgeable) return "Target enemy garrisoned or frontier land";
  const newcomer = newcomerProtectionReason(tile);
  if (newcomer) return newcomer;
  if (input.shielded) return "Blocked by Aether Tower field";
  return input.cooldownMs > 0 ? `Tower out of shots · next in ${input.formatCooldownShort(input.cooldownMs)}` : "";
};

export const aetherPurgeAction = (tile: Pick<Tile, "ownerId" | "town" | "afc">, input: AetherPurgeInput): TileActionDef => {
  const reason = purgeBlockedReason(tile, input);
  return { id: "aether_lance", label: "Aether Purge", ...tileActionAvailability(reason === "", reason, "turn enemy control neutral • 1 tower shot") };
};
