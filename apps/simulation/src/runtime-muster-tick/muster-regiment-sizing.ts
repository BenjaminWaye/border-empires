// A human flag's attacks in whole regiments while REGIMENTS_ENABLED is on (shared
// regiments/regiment-flag-sizing.ts has the rule). The ADVANCE scan and the MARCH route search both ask
// `requiredMusterForTarget` what a tile costs; withRegimentSizing answers in regiments, so saving up,
// "nearest affordable" and the commitment the attack carries all follow without touching those searches.
// An AI flag fills from the pool, so it is not sized in whole regiments; only land whose attack would be a battle
// costs it more (aiBattleCost, playtest 2026-12-27). The game with regiments off is left exactly as it was.
import type { DomainTileState } from "@border-empires/game-domain";
import { MUSTER_ATTACK_COST, REGIMENT_SIZE, flagRegimentsStrength, regimentEffortRatio, regimentWaitFor, regimentsForFloor, FLAG_REGIMENTS_KEPT_BACK, type FlagRegiment, type RegimentWait } from "@border-empires/shared";
import { AI_FLAG_BATTLE_POOL_SHARE, AI_REGIMENT_ATTACK_RATIO } from "../ai-attack-odds/ai-attack-odds-policy.js";
import { countAiBattleTooStrong } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { fitForBattle, regimentDueRest, type FlagGround } from "../regiments/regiment-flag-rest.js";
import { regimentBattleDefenders, regimentBattleGround } from "../regiments/regiment-battle-attack.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { locksSourcedFromMusterTile } from "./muster-auto-fire-shared.js";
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
  // A frontier tile a flag of regiments stands on is a battle, so it is sized as one.
  if (!regimentBattleGround(target)) return { regiments: floorRegiments, manpower: floor, floorRegiments, defenders: undefined, inRegiments: false };
  const camp = { regiments: floorRegiments, manpower: floorRegiments * REGIMENT_SIZE, floorRegiments, defenders: undefined, inRegiments: true };
  // The same conditions as regimentBattleForAttack: settled land of a House, barbarians never fight battles.
  if (!defender || playerId.startsWith("barbarian") || defender.id.startsWith("barbarian")) return camp;
  const units = regimentBattleDefenders(input.tiles, defender, target.x, target.y, target.ownershipState === "SETTLED");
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

const flagGround = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): FlagGround => ({ playerId, tiles: input.tiles, inReach: input.isInReach(playerId, musterTile.x, musterTile.y) });

/**
 * What the flag's attack on `need` costs: the strength of its first N fit regiments, or, when sending them would leave
 * none on the flag, more than it has. The fights it already has under way count as sent.
 */
const costKeepingOneBack = (need: RegimentTileNeed, muster: DomainTileState["muster"], ground: FlagGround, inFlight: () => number): number => {
  const regiments = muster?.regiments;
  const commit = commitFromFlag(need, regiments && fitForBattle(regiments, ground)) ?? need.manpower;
  if (!muster || !regiments?.length) return commit;
  const available = muster.amount - inFlight();
  // Frontier land takes its few manpower from the front regiment: never the last of it.
  if (!need.inRegiments) return available - commit >= 1 ? commit : available + 1;
  const smallest = Math.min(...regiments.map((regiment) => regiment.size));
  return available - smallest >= commit - 0.05 ? commit : Math.max((need.regiments + FLAG_REGIMENTS_KEPT_BACK) * REGIMENT_SIZE, available + 1);
};

/** True while a human flag holds its next attack so a worn regiment can recover (regiment-flag-rest.ts). */
export const flagRestsFirst = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): boolean => {
  const player = input.players.get(playerId);
  return player !== undefined && regimentSizingActive(input, playerId) && !input.regimentsUnpaid?.(playerId) && musterTile.muster !== undefined && regimentDueRest(musterTile.muster, player.manpower, flagGround(input, musterTile, playerId)) !== undefined;
};

/** True for an AI House's flag while regiments are on. */
const aiBattleSizingActive = (input: Pick<MusterTickInput, "regimentsOnly" | "players">, playerId: string): boolean =>
  input.regimentsOnly === true && input.players.get(playerId)?.isAi === true;

/**
 * What an AI flag saves up for one tile: the tile's own cost, or, where the attack is a battle, a human flag's default
 * ratio (2 regiments' manpower for every defending unit, the garrison included). At the tile's own cost it threw 60
 * manpower at every guarded tile, at 0% odds, until its pool was dry (playtest 2026-12-27); a garrison of 50 beats
 * 60 nearly every time too.
 */
export const aiBattleCost = (input: RegimentSizingDeps, target: DomainTileState, playerId: string): number => {
  const need = regimentTileNeed(input, target, playerId, AI_REGIMENT_ATTACK_RATIO);
  return need.defenders !== undefined ? need.manpower : input.requiredMusterForTarget(target, playerId);
};

/** The commitment an AI flag's attack carries on guarded land; undefined where the tile keeps its own cost. */
export const aiBattleCommit = (input: MusterTickInput, playerId: string, target: DomainTileState, sized: number): number | undefined =>
  aiBattleSizingActive(input, playerId) && sized > input.requiredMusterForTarget(target, playerId) ? sized : undefined;

/** True (and counted) when the battle for this tile takes more of its manpower cap than an AI House stakes on one. */
export const aiBattleTooStrong = (input: MusterTickInput, playerId: string, target: DomainTileState, sized: number, manpowerCap: number): boolean => {
  if ((aiBattleCommit(input, playerId, target, sized) ?? 0) <= manpowerCap * AI_FLAG_BATTLE_POOL_SHARE) return false;
  countAiBattleTooStrong();
  return true;
};

/** More than any flag holds, so a flag whose House can't pay its regiments waits at every target. */
const UNPAID_COST = 1_000_000_000;

/** The tick input a flag scans with: unchanged, or (regiments on) each tile costs what the battle for it takes. */
export const withRegimentSizing = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): MusterTickInput => {
  if (aiBattleSizingActive(input, playerId)) return { ...input, requiredMusterForTarget: (target, attackerId) => aiBattleCost(input, target, attackerId ?? playerId) };
  if (!regimentSizingActive(input, playerId)) return input;
  if (input.regimentsUnpaid?.(playerId)) return { ...input, requiredMusterForTarget: () => UNPAID_COST };
  const ratio = flagEffortRatio(input, musterTile, playerId);
  const ground = flagGround(input, musterTile, playerId);
  let sent: number | undefined;
  const inFlight = (): number =>
    (sent ??= locksSourcedFromMusterTile(input.locksByTile, simulationTileKey(musterTile.x, musterTile.y)).reduce((sum, lock) => sum + (lock.actionType === "ATTACK" ? lock.manpowerCost : 0), 0));
  return {
    ...input,
    // Fewer regiments than needed: more than the flag holds, so it waits.
    requiredMusterForTarget: (target, attackerId) => {
      const need = regimentTileNeed(input, target, attackerId ?? playerId, ratio);
      return costKeepingOneBack(need, musterTile.muster, ground, inFlight);
    }
  };
};

/**
 * Why a regiment-sized flag waits on `target`: the regiments it needs, with only the rough size of a defence. An AI
 * flag waits for them only where a battle is fought; that wait is what its planner sends them for
 * (ai-regiment-defence-view.ts).
 */
export const regimentWaitForTile = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, target: DomainTileState): RegimentWait | undefined => {
  const ai = aiBattleSizingActive(input, playerId);
  if (!ai && !regimentSizingActive(input, playerId)) return undefined;
  const ratio = ai ? AI_REGIMENT_ATTACK_RATIO : flagEffortRatio(input, musterTile, playerId);
  const need = regimentTileNeed(input, target, playerId, ratio);
  if (ai && need.defenders === undefined) return undefined;
  return regimentWaitFor(target.x, target.y, need.floorRegiments, ratio, need.defenders, !ai && need.inRegiments ? FLAG_REGIMENTS_KEPT_BACK : 0);
};
