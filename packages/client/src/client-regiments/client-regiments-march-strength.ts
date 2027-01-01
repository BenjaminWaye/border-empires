// What the regiments a march sends are really worth. The march card quoted 85% for two whole regiments while the two on
// the flag had 40 men each (six-player playtest 2027-01-01, pt-oldphone).
import { CAMP_MARCH_REGIMENT_REST_BELOW, MARCH_REGIMENT_REST_BELOW, REGIMENT_SIZE, flagRegimentsStrength, regimentHomeAt, type FlagRegiment } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { isRegimentCampTarget, regimentSizedAttackTarget } from "./client-regiments-attack-sheet.js";

type FlagTile = { muster?: { ownerId: string; regiments?: readonly FlagRegiment[] | undefined } | undefined };

/** The strength of the `need` strongest regiments on the flag; undefined when it holds fewer, or nothing worn. */
export const wornStrength = (flag: FlagTile | undefined, me: string, need: number): number | undefined => {
  const muster = flag?.muster;
  if (muster?.ownerId !== me) return undefined;
  const strength = flagRegimentsStrength(muster.regiments, need);
  return strength !== undefined && strength < need * REGIMENT_SIZE ? Math.round(strength) : undefined;
};

/** "Worn: 80 of 200 strong", once a tenth of them is missing. */
export const wornLine = (strength: number | undefined, need: number): string =>
  strength !== undefined && strength <= need * REGIMENT_SIZE * 0.9 ? `Worn: ${strength} of ${need * REGIMENT_SIZE} strong` : "";

/**
 * "4 too worn: refill at home first, then come back": the ones the march leaves behind, by the server's rule
 * (sim regiment-flag-rest.ts). The card said "sends 4 of 6" and the whole army walked home two tiles from the rival's
 * base (six-player playtest 2027-01-05, pt-predator). "" when all go.
 */
export const tooWornLine = (state: Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "serverReach">>, flag: Tile | undefined, target: Tile | undefined): string => {
  if (!flag?.muster || flag.muster.ownerId !== state.me) return "";
  const battle = target !== undefined && regimentSizedAttackTarget(state.me, target) && !isRegimentCampTarget(target);
  const below = battle ? MARCH_REGIMENT_REST_BELOW : CAMP_MARCH_REGIMENT_REST_BELOW;
  const inSupply = state.serverReach?.has(`${flag.x},${flag.y}`) === true;
  const worn = (flag.muster.regiments ?? []).filter((r) => r.size < below && (inSupply || regimentHomeAt(state.tiles.get(`${r.homeX},${r.homeY}`), state.me)?.active === true)).length;
  if (worn === 0) return "";
  const they = worn === 1 ? "it" : "they";
  return inSupply ? `${worn} too worn: heal${worn === 1 ? "s" : ""} on the flag before ${they} fight${worn === 1 ? "s" : ""}` : `${worn} too worn: refill${worn === 1 ? "s" : ""} at home first, then come${worn === 1 ? "s" : ""} back`;
};

/** A flag makes good its losses from the pool, which cost a player the manpower they were saving (the same round, pt-techtree). */
export const REPLACES_LOSSES_LINE = `Lost regiments are replaced · ${REGIMENT_SIZE} MP each`;
