// A human flag's attacks in whole regiments while REGIMENTS_ENABLED is on (shared
// regiments/regiment-flag-sizing.ts has the rule). The ADVANCE scan and the MARCH route search both ask
// `requiredMusterForTarget` what a tile costs; withRegimentSizing answers in regiments, so saving up,
// "nearest affordable" and the commitment the attack carries all follow without touching those searches.
// An AI flag fills from the pool, so it is not sized in whole regiments; only land whose attack would be a battle
// costs it more (aiBattleCost, playtest 2026-12-27). The game with regiments off is left exactly as it was.
import type { DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_SIZE, flagRegimentsStrength, regimentEffortRatio, regimentHomeAt, regimentWaitFor, regimentsForFloor, type FlagRegiment, type RegimentWait } from "@border-empires/shared";
import { AI_FLAG_BATTLE_POOL_SHARE, AI_REGIMENT_ATTACK_RATIO } from "../ai-attack-odds/ai-attack-odds-policy.js";
import { countAiBattleTooStrong } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { fitForBattle, flagGroundFor, isHouseBattleGround, regimentDueRest, type FlagGround } from "../regiments/regiment-flag-rest.js";
import { regimentBoundForFlag } from "../regiments/regiment-flag-supply.js";
import { regimentBattleDefenders, regimentBattleGround } from "../regiments/regiment-battle-attack.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_EMPTY_COOLDOWN_MS, ADVANCE_FAR_COOLDOWN_MS } from "./muster-auto-fire-shared.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

/** True for a human flag while regiments are on: its attacks are sized in regiments. */
export const regimentSizingActive = (input: Pick<MusterTickInput, "regimentsOnly" | "players">, playerId: string): boolean =>
  input.regimentsOnly === true && input.players.get(playerId)?.isAi === false;

/**
 * True when a human flag ran short of regiments while its own fights held some, and one of those fights has ended
 * since: its regiments are back, so the flag looks again now. It used to sit out the rest of the cooldown saying
 * "Needs 2–4 regiments. 5 here — call more" (2026-12-29). The next status it reports carries the new fight count,
 * so this is one extra search per ended fight. A longer pause than the flag's own is kept: the player's attack comes
 * first and gets those regiments (muster-own-order-hold.ts).
 */
export const regimentsBackFromFight = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, fightsNow: number, cooldownUntil: number): boolean =>
  backFromFight(input, musterTile, playerId, fightsNow, cooldownUntil) || allItWillGet(input, musterTile, playerId, cooldownUntil);

/**
 * True when a waiting march has learnt that no more regiments can be had (supplyFull): it looks again at the pace of a
 * far target, to go on with what it holds. Seven of seven stood two tiles from a base for half a minute, asking for an
 * eighth (six-player playtest round 22, pt-warlord).
 */
const allItWillGet = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, cooldownUntil: number): boolean => {
  const muster = musterTile.muster;
  return regimentSizingActive(input, playerId) && muster?.mode === "MARCH" && muster.supplyFull === true && muster.insufficientManpower === true &&
    cooldownUntil - input.nowMs <= ADVANCE_EMPTY_COOLDOWN_MS - ADVANCE_FAR_COOLDOWN_MS;
};

const backFromFight = (input: MusterTickInput, musterTile: DomainTileState, playerId: string, fightsNow: number, cooldownUntil: number): boolean =>
  regimentSizingActive(input, playerId) && musterTile.muster?.insufficientManpower === true && fightsNow < (musterTile.muster.inFlightCount ?? 0) &&
  cooldownUntil - input.nowMs <= ADVANCE_EMPTY_COOLDOWN_MS;

/**
 * `manpower` is what the attack commits: whole regiments on garrisoned land (`inRegiments`), the tile's own cost
 * elsewhere. For regiments it is N full regiments; commitFromFlag swaps in the real strength of the ones sent.
 */
export type RegimentTileNeed = { regiments: number; manpower: number; floorRegiments: number; defenders: number | undefined; inRegiments: boolean };
/** What sizing reads: the players, the map and a tile's own attack cost (the tick input and the frontier command both have them). */
export type RegimentSizingDeps = Pick<MusterTickInput, "players" | "tiles" | "requiredMusterForTarget">;
export type RegimentWaitDeps = RegimentSizingDeps & Pick<MusterTickInput, "regimentsOnly">;

/** Regiments `playerId` needs for `target`, and the units defending it when the attack would be a battle. */
export const regimentTileNeed = (input: RegimentSizingDeps, target: DomainTileState, playerId: string, ratio: number): RegimentTileNeed => {
  const floor = input.requiredMusterForTarget(target, playerId);
  const floorRegiments = regimentsForFloor(floor);
  const defender = target.ownerId ? input.players.get(target.ownerId) : undefined;
  // Land that isn't garrisoned (a frontier tile, barbarian land) keeps its own cost (owner 2026-12-23: "keep it at
  // 15 for the frontier"): a regiment there would spend 100 on a 15 tile, since only a battle sends survivors home.
  // A frontier tile a flag of regiments stands on is a battle, so it is sized as one.
  if (!regimentBattleGround(target)) return { regiments: floorRegiments, manpower: floor, floorRegiments, defenders: undefined, inRegiments: false };
  // A camp fights as one unit, so the effort is that many regiments; each one more lifts its single roll (commitOddsMultiplier).
  const campRegiments = Math.max(floorRegiments, ratio);
  const camp = { regiments: campRegiments, manpower: campRegiments * REGIMENT_SIZE, floorRegiments, defenders: undefined, inRegiments: true };
  // The same conditions as regimentBattleForAttack: settled land of a House, barbarians never fight battles.
  if (!defender || playerId.startsWith("barbarian") || defender.id.startsWith("barbarian")) return camp;
  const units = regimentBattleDefenders(input.tiles, defender, target.x, target.y, target.ownershipState === "SETTLED");
  const regiments = Math.max(floorRegiments, ratio * units.length);
  return { regiments, manpower: regiments * REGIMENT_SIZE, floorRegiments, defenders: units.length, inRegiments: true };
};

/**
 * What the attack commits from a flag holding `flagRegiments`: for a need in regiments, the strength of the
 * strongest N on the flag, so worn regiments still count as whole ones (review 2026-12-25: a flag whose regiment had
 * lost 15 on a frontier tile waited forever on "Needs 1 regiment"). Undefined when the flag holds fewer than N.
 */
export const commitFromFlag = (need: RegimentTileNeed, flagRegiments: readonly FlagRegiment[] | undefined): number | undefined =>
  need.inRegiments ? flagRegimentsStrength(flagRegiments, need.regiments) : need.manpower;

/**
 * The flag's effort as a ratio, saved over the generic MUSTER_ATTACK_COST (regimentEffortCommit). A march's used to be
 * measured against its target's own cost: a town last seen as frontier and garrisoned since turned "Double" into 1:1,
 * and three regiments went in one at a time at 1% (six-player playtest round 22, pt-predator).
 */
const flagEffortRatio = (musterTile: DomainTileState): number => regimentEffortRatio(musterTile.muster?.commitManpower);

const flagGround = (input: MusterTickInput, musterTile: DomainTileState, playerId: string): FlagGround => flagGroundFor(playerId, musterTile, input.tiles, input.isInReach(playerId, musterTile.x, musterTile.y));

/** Normal effort, 2:1: the least a march brings to a fight on its way. */
const DEFAULT_MARCH_RATIO = regimentEffortRatio(undefined);

/**
 * The effort a march falls back to at its target when it came with fewer regiments than ordered and no more can be had:
 * all it has at a House's land, as long as that outnumbers the defenders, and the most it can field at a camp. Two of three regiments stood beside a camp "Needs 3
 * regiments" until both were destroyed (six-player playtest 2027-01-01, pt-oldphone). While more are coming or can be
 * paid for it waits: one went in at 50% where the card had promised three at 75% (the next round, pt-grandparent).
 * At a House's land it used to go no lower than Normal: three whole regiments with an empty pool stood outside a town's
 * walls until their player called them home, "the attack button didn't attack" (round 11, pt-predator). The card says
 * the odds of the number that can be had.
 *
 * On land in the way it goes on too, but never below Normal: the card gave no odds for that fight. Six regiments stood on
 * "Needs 4–8 regiments, 6 here" a tile short of the town they were sent at, the seventh refilling at home with no
 * manpower, until the player's time was up (six-player playtest 2027-01-05, pt-warlord).
 */
const pressOnCommit = (input: RegimentSizingDeps, musterTile: DomainTileState, playerId: string, target: DomainTileState, ordered: number, fit: readonly FlagRegiment[] | undefined): number | undefined => {
  const muster = musterTile.muster;
  const player = input.players.get(playerId);
  if (!player || muster?.mode !== "MARCH" || muster.targetX === undefined || muster.targetY === undefined) return undefined;
  const inTheWay = muster.targetX !== target.x || muster.targetY !== target.y;
  const leastRatio = inTheWay ? DEFAULT_MARCH_RATIO : 1;
  const battle = isHouseBattleGround(target);
  const bound = (player.regiments ?? []).filter((r) => regimentBoundForFlag(r, musterTile.x, musterTile.y));
  const ready = (player.regiments ?? []).some((r) => r.status === "STATIONED" && r.forFlagX === undefined && r.size >= REGIMENT_SIZE && regimentHomeAt(input.tiles.get(simulationTileKey(r.homeX, r.homeY)), playerId)?.kind !== "fort");
  // A hurt one walks home, refills and walks back: nobody waits for that. Seven of eight stood a tile from a town while
  // the eighth did, and the player left thinking it was falling (six-player playtest 2027-01-01, pt-predator).
  const coming = bound.some((r) => !r.returning && (r.status !== "STATIONED" || r.size >= REGIMENT_SIZE));
  // The flag counts the hurt one as coming, so with it the number is full and none is trained in its place.
  const asksForMore = (muster.regiments?.length ?? 0) + bound.length < regimentTileNeed(input, target, playerId, ordered).regiments;
  if (ready || coming || (asksForMore && player.manpower >= REGIMENT_SIZE && muster.supplyFull !== true)) return undefined;
  if (battle) {
    const need = regimentTileNeed(input, target, playerId, leastRatio);
    const all = fit?.length ?? 0;
    return (inTheWay ? all >= need.regiments : all > need.regiments) ? flagRegimentsStrength(fit, all) : undefined;
  }
  for (let ratio = ordered - 1; ratio >= leastRatio; ratio -= 1) {
    const need = regimentTileNeed(input, target, playerId, ratio);
    const commit = need.inRegiments ? commitFromFlag(need, fit) : undefined;
    if (commit !== undefined && commit >= input.requiredMusterForTarget(target, playerId)) return commit;
  }
  return undefined;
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
  const ratio = flagEffortRatio(musterTile);
  const ground = flagGround(input, musterTile, playerId);
  return {
    ...input,
    // Fewer regiments than needed: the full N x 100, which a flag of fewer regiments can never hold.
    requiredMusterForTarget: (target, attackerId) => {
      const need = regimentTileNeed(input, target, attackerId ?? playerId, ratio);
      const fit = fitForBattle(musterTile.muster?.regiments, ground);
      return commitFromFlag(need, fit) ?? pressOnCommit(input, musterTile, playerId, target, ratio, fit) ?? need.manpower;
    }
  };
};

/**
 * Why a regiment-sized flag waits on `target`: the regiments it needs, with only the rough size of a defence. An AI
 * flag waits for them only where a battle is fought; that wait is what its planner sends them for
 * (ai-regiment-defence-view.ts).
 */
export const regimentWaitForTile = (input: RegimentWaitDeps, musterTile: DomainTileState, playerId: string, target: DomainTileState): RegimentWait | undefined => {
  const ai = aiBattleSizingActive(input, playerId);
  if (!ai && !regimentSizingActive(input, playerId)) return undefined;
  const ratio = ai ? AI_REGIMENT_ATTACK_RATIO : flagEffortRatio(musterTile);
  const need = regimentTileNeed(input, target, playerId, ratio);
  if (ai && need.defenders === undefined) return undefined;
  return regimentWaitFor(target.x, target.y, need.defenders === undefined ? need.regiments : need.floorRegiments, ratio, need.defenders);
};

/**
 * What a human's march with nothing to send waits for: the regiments its target takes, so the flag asks for them
 * (regiment-flag-supply.ts). It used to report only "not enough manpower", and an empty flag's march never began.
 */
export const emptyMarchWait = (input: RegimentWaitDeps, musterTile: DomainTileState, playerId: string, target: DomainTileState | undefined): RegimentWait | undefined =>
  target && regimentSizingActive(input, playerId) ? regimentWaitForTile(input, musterTile, playerId, target) : undefined;

/** A march's effort as a number of regiments per defending unit, 1 to 4. */
export const marchTileEffort = (musterTile: DomainTileState): number => flagEffortRatio(musterTile);

/** The whole number a march's effort takes at `target`, as its card counts it: for the server's own supply, never told to the player. */
export const marchTileNeed = (input: RegimentSizingDeps, musterTile: DomainTileState, playerId: string, target: DomainTileState): number =>
  regimentTileNeed(input, target, playerId, flagEffortRatio(musterTile)).regiments;
