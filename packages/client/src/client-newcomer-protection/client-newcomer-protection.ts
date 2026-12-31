// A new House's first town and AFC can't be taken for 48 hours (packages/shared newcomer-protection.ts). The attack
// rows say so with the time left, and so does the tile itself, its owner's included.
import { newcomerProtectedUntil } from "@border-empires/shared";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import type { Tile } from "../client-types.js";

/** Why this tile can't be attacked yet, or undefined when nothing protects it. */
export const newcomerProtectionReason = (tile: Pick<Tile, "ownerId" | "town" | "afc">, nowMs: number = Date.now()): string | undefined => {
  const until = newcomerProtectedUntil(tile, nowMs);
  return until === undefined ? undefined : `New House: can't be taken for ${socialRemainingLabel(until, nowMs)}`;
};

/** The tile panel's fact: how long it can't be taken. */
export const newcomerProtectionFacts = (tile: Pick<Tile, "ownerId" | "town" | "afc">, nowMs: number): Array<{ label: string; value: string; tone: "good" }> => {
  const until = newcomerProtectedUntil(tile, nowMs);
  return until === undefined ? [] : [{ label: "Can't be taken", value: `${socialRemainingLabel(until, nowMs)} left`, tone: "good" }];
};
