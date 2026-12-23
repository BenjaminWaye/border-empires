// A human flag's attacks in whole regiments while REGIMENTS_ENABLED is on (shared
// regiments/regiment-flag-sizing.ts has the rule). The ADVANCE scan and the MARCH route search both ask
// `requiredMusterForTarget` what a tile costs; withRegimentSizing answers in regiments, so saving up,
// "nearest affordable" and the commitment the attack carries all follow without touching those searches.
// AI flags and the game with regiments off are left exactly as they were.
import type { DomainTileState } from "@border-empires/game-domain";
import { MUSTER_ATTACK_COST, REGIMENT_MILITIA_SHARE, REGIMENT_SIZE, regimentEffortRatio, regimentWaitFor, regimentsForFloor, type RegimentWait } from "@border-empires/shared";
import { regimentBattleDefenders } from "../regiments/regiment-battle-attack.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

/** True for a human flag while regiments are on: its attacks are sized in regiments. */
export const regimentSizingActive = (input: Pick<MusterTickInput, "regimentsOnly" | "players">, playerId: string): boolean =>
  input.regimentsOnly === true && input.players.get(playerId)?.isAi === false;

/** `manpower` is what the attack commits: whole regiments on garrisoned land, the tile's own cost elsewhere. */
export type RegimentTileNeed = { regiments: number; manpower: number; floorRegiments: number; defenders: number | undefined };
/** What sizing reads: the players, the map and a tile's own attack cost (the tick input and the frontier command both have them). */
export type RegimentSizingDeps = Pick<MusterTickInput, "players" | "tiles" | "requiredMusterForTarget">;

/** Regiments `playerId` needs for `target`, and the units defending it when the attack would be a battle. */
export const regimentTileNeed = (input: RegimentSizingDeps, target: DomainTileState, playerId: string, ratio: number): RegimentTileNeed => {
  const floor = input.requiredMusterForTarget(target, playerId);
  const floorRegiments = regimentsForFloor(floor);
  const defender = target.ownerId ? input.players.get(target.ownerId) : undefined;
  // Land that isn't garrisoned (a frontier tile, barbarian land) keeps its own cost (owner 2026-12-23: "keep it at
  // 15 for the frontier"): a regiment there would spend 100 on a 15 tile, since only a battle sends survivors home.
  if (target.ownershipState !== "SETTLED") return { regiments: floorRegiments, manpower: floor, floorRegiments, defenders: undefined };
  const open = { regiments: floorRegiments, manpower: floorRegiments * REGIMENT_SIZE, floorRegiments, defenders: undefined };
  // The same conditions as regimentBattleForAttack: settled land of a House, barbarians never fight battles.
  if (!defender || playerId.startsWith("barbarian") || defender.id.startsWith("barbarian")) return open;
  const units = regimentBattleDefenders(input.tiles, defender, target.x, target.y, Math.round(floor * REGIMENT_MILITIA_SHARE));
  if (!units) return open;
  const regiments = Math.max(floorRegiments, ratio * units.length);
  return { regiments, manpower: regiments * REGIMENT_SIZE, floorRegiments, defenders: units.length };
};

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

/** The tick input a flag scans with: unchanged, or (regiments on, human flag) each tile costs whole regiments. */
export const withRegimentSizing = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): MusterTickInput => {
  if (!regimentSizingActive(input, playerId)) return input;
  const ratio = flagEffortRatio(input, musterTile, playerId);
  return {
    ...input,
    requiredMusterForTarget: (target, attackerId) => regimentTileNeed(input, target, attackerId ?? playerId, ratio).manpower
  };
};

/** Why a regiment-sized flag waits on `target`: the regiments it needs, with only the rough size of a defence. */
export const regimentWaitForTile = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, target: DomainTileState): RegimentWait | undefined => {
  if (!regimentSizingActive(input, playerId)) return undefined;
  const ratio = flagEffortRatio(input, musterTile, playerId);
  const need = regimentTileNeed(input, target, playerId, ratio);
  return regimentWaitFor(target.x, target.y, need.floorRegiments, ratio, need.defenders);
};
