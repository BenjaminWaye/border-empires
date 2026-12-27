// A human flag's attacks in whole regiments while REGIMENTS_ENABLED is on (shared
// regiments/regiment-flag-sizing.ts has the rule). The ADVANCE scan and the MARCH route search both ask
// `requiredMusterForTarget` what a tile costs; withRegimentSizing answers in regiments, so saving up,
// "nearest affordable" and the commitment the attack carries all follow without touching those searches.
// AI flags and the game with regiments off are left exactly as they were.
import type { DomainTileState } from "@border-empires/game-domain";
import { MUSTER_ATTACK_COST, REGIMENT_SIZE, flagRegimentsStrength, regimentEffortRatio, regimentWaitFor, regimentsForFloor, type FlagRegiment, type RegimentWait } from "@border-empires/shared";
import { regimentBattleDefenders } from "../regiments/regiment-battle-attack.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

/** True for a human flag while regiments are on: its attacks are sized in regiments. */
export const regimentSizingActive = (input: Pick<MusterTickInput, "regimentsOnly" | "players">, playerId: string): boolean =>
  input.regimentsOnly === true && input.players.get(playerId)?.isAi === false;

/**
 * `manpower` is what the attack commits: whole regiments on garrisoned land (`inRegiments`), the tile's own cost
 * elsewhere. For regiments it is N full regiments; commitFromFlag swaps in the real strength of the ones sent.
 */
export type RegimentTileNeed = { regiments: number; manpower: number; floorRegiments: number; defenders: number | undefined; inRegiments: boolean };
/** What sizing reads: the players, the map and a tile's own attack cost (the tick input and the frontier command both have them). */
export type RegimentSizingDeps = Pick<MusterTickInput, "players" | "tiles" | "requiredMusterForTarget">;

/** Regiments `playerId` needs for `target`, and the units defending it when the attack would be a battle. */
export const regimentTileNeed = (input: RegimentSizingDeps, target: DomainTileState, playerId: string, ratio: number): RegimentTileNeed => {
  const floor = input.requiredMusterForTarget(target, playerId);
  const floorRegiments = regimentsForFloor(floor);
  const defender = target.ownerId ? input.players.get(target.ownerId) : undefined;
  // Land that isn't garrisoned (a frontier tile, barbarian land) keeps its own cost (owner 2026-12-23: "keep it at
  // 15 for the frontier"): a regiment there would spend 100 on a 15 tile, since only a battle sends survivors home.
  if (target.ownershipState !== "SETTLED") return { regiments: floorRegiments, manpower: floor, floorRegiments, defenders: undefined, inRegiments: false };
  const open = { regiments: floorRegiments, manpower: floorRegiments * REGIMENT_SIZE, floorRegiments, defenders: undefined, inRegiments: true };
  // The same conditions as regimentBattleForAttack: settled land of a House, barbarians never fight battles.
  if (!defender || playerId.startsWith("barbarian") || defender.id.startsWith("barbarian")) return open;
  const units = regimentBattleDefenders(input.tiles, defender, target.x, target.y);
  if (!units) return open;
  const regiments = Math.max(floorRegiments, ratio * units.length);
  return { regiments, manpower: regiments * REGIMENT_SIZE, floorRegiments, defenders: units.length, inRegiments: true };
};

/**
 * What the attack commits from a flag holding `flagRegiments`: for a need in regiments, the strength of the
 * first N on the flag, so worn regiments still count as whole ones (review 2026-12-25: a flag whose regiment had
 * lost 15 on a frontier tile waited forever on "Needs 1 regiment"). Undefined when the flag holds fewer than N.
 */
export const commitFromFlag = (need: RegimentTileNeed, flagRegiments: readonly FlagRegiment[] | undefined): number | undefined =>
  need.inRegiments ? flagRegimentsStrength(flagRegiments, need.regiments) : need.manpower;

/**
 * The flag's effort as a ratio. An ADVANCE flag saves it against the generic MUSTER_ATTACK_COST floor; a MARCH
 * saves it against its target's own cost (a fort's is higher), so it is measured against that instead.
 */
const flagEffortRatio = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): number => {
  const muster = musterTile.muster;
  const commit = muster?.commitManpower;
  const target = muster?.mode === "MARCH" && muster.targetX !== undefined && muster.targetY !== undefined ? input.tiles.get(simulationTileKey(muster.targetX, muster.targetY)) : undefined;
  if (!commit || !target) return regimentEffortRatio(commit);
  return regimentEffortRatio((commit * MUSTER_ATTACK_COST) / Math.max(1, input.requiredMusterForTarget(target, playerId)));
};

/** More than any flag holds, so a flag whose House can't pay its regiments waits at every target. */
const UNPAID_COST = 1_000_000_000;

/** The tick input a flag scans with: unchanged, or (regiments on, human flag) each tile costs whole regiments. */
export const withRegimentSizing = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): MusterTickInput => {
  if (!regimentSizingActive(input, playerId)) return input;
  if (input.regimentsUnpaid?.(playerId)) return { ...input, requiredMusterForTarget: () => UNPAID_COST };
  const ratio = flagEffortRatio(input, musterTile, playerId);
  return {
    ...input,
    // Fewer regiments than needed: the full N x 100, which a flag of fewer regiments can never hold.
    requiredMusterForTarget: (target, attackerId) => {
      const need = regimentTileNeed(input, target, attackerId ?? playerId, ratio);
      return commitFromFlag(need, musterTile.muster?.regiments) ?? need.manpower;
    }
  };
};

/** Why a regiment-sized flag waits on `target`: the regiments it needs, with only the rough size of a defence. */
export const regimentWaitForTile = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, target: DomainTileState): RegimentWait | undefined => {
  if (!regimentSizingActive(input, playerId)) return undefined;
  const ratio = flagEffortRatio(input, musterTile, playerId);
  const need = regimentTileNeed(input, target, playerId, ratio);
  return regimentWaitFor(target.x, target.y, need.floorRegiments, ratio, need.defenders);
};
