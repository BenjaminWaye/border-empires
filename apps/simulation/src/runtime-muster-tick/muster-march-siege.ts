import { MUSTER_MAX_CONCURRENT_ACTIONS, isNewcomerProtected } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { chebyshevDistanceToroidal, coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import { flagCommitForTarget, isCommitOddsEligibleTarget, marchCommitAfterStep, marchStepCommit } from "@border-empires/shared";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { regimentSizingActive } from "./muster-regiment-sizing.js";

/**
 * How much longer than the straightest flag -> target route a MARCH may walk
 * or fight. Both the owned-territory walk and the candidates it fires on are
 * held inside this corridor, so a march stays a spear pointed at its target.
 * Without it, a flag whose front was busy (or out of search range) took any
 * tile a single step closer to the target than the flag itself, and a long
 * march spread sideways over everything between the flag and the target
 * instead of heading for it.
 */
export const MARCH_ROUTE_CORRIDOR_SLACK = 3;

/**
 * How many of our own tiles must touch a hostile town/structure target before
 * a march stops widening its foothold and throws everything at the target
 * itself. More than one so losing a single border tile doesn't strand the
 * attack; the flag still attacks with fewer once no other neighbouring tile
 * can be taken.
 */
export const MARCH_SIEGE_ATTACK_VECTORS = 2;

/**
 * A flag of regiments strikes from the first tile it holds beside the target. Every open hostile tile takes 15 off a
 * regiment, so winning a second front wore one of two below 70: it left to rest, the Insurgents took the ground back,
 * and the march won the same tiles for good without ever attacking the camp (six-player playtest 2026-12-31,
 * pt-warlord: 20 of 21 fights won, one tile short).
 */
export const siegeFrontsWanted = (input: MusterTickInput, playerId: string): number => (regimentSizingActive(input, playerId) ? 1 : MARCH_SIEGE_ATTACK_VECTORS);

/**
 * True when a march target is an enemy town or structure: something the
 * player picked to take, not just ground to cross. Those marches set up
 * attack vectors next to the target and then focus on capturing it.
 */
export const isMarchSiegeTarget = (
  target: DomainTileState | undefined,
  playerId: string,
  actor: Parameters<typeof isAlliedOrTruced>[0] | undefined,
  nowMs: number
): target is DomainTileState => {
  if (!target || target.terrain !== "LAND" || !target.ownerId || target.ownerId === playerId) return false;
  if ((actor && isAlliedOrTruced(actor, target.ownerId)) || isNewcomerProtected(target, nowMs)) return false;
  return Boolean(target.town || target.fort || target.observatory || target.siegeBattery || target.afc || target.economicStructure);
};

/**
 * How many tiles a march fights at once. An army of regiments goes down its route one tile at a time: the tiles beside
 * it cost 15 strength each too, and took a regiment from 100 to 25 in the 20 seconds before a town two tiles away.
 * `approach`: an ADVANCE flag closing on a hostile, whose other fights count as well.
 */
export const marchFightsAtOnce = (input: MusterTickInput, playerId: string, approach: boolean): number =>
  !approach && regimentSizingActive(input, playerId) ? 1 : MUSTER_MAX_CONCURRENT_ACTIONS;

/** Tiles we own next to the target: each is a front an attack on it can launch from. */
export const countSiegeAttackVectors = (
  target: DomainTileState,
  playerId: string,
  getTile: (x: number, y: number) => DomainTileState | undefined
): number => {
  let vectors = 0;
  for (const { x, y } of coordsInChebyshevRadius(target.x, target.y, 1)) {
    const tile = getTile(x, y);
    if (tile?.terrain === "LAND" && tile.ownerId === playerId) vectors += 1;
  }
  return vectors;
};

/** True for the eight tiles around the target (not the target itself). */
export const touchesSiegeTarget = (tile: Pick<DomainTileState, "x" | "y">, target: Pick<DomainTileState, "x" | "y">): boolean =>
  chebyshevDistanceToroidal(tile.x, tile.y, target.x, target.y) === 1;

/** How much manpower the pool lacks for an EXPAND onto this tile. */
const claimShortfall = (input: MusterTickInput, playerId: string, tile: DomainTileState): number =>
  Math.max(0, (input.expandPriceAt?.(playerId, tile.x, tile.y) ?? 0) - (input.players.get(playerId)?.manpower ?? 0));

/**
 * What a march's flag holds beyond what its target is to get: its commitment, or the target's floor when that is more.
 * Nothing on a flag of regiments: its strength is its regiments, which never go back into the pool.
 */
export const marchSpareManpower = (input: MusterTickInput, playerId: string, target: DomainTileState | undefined, commit: number | undefined, available: number): number =>
  regimentSizingActive(input, playerId) ? 0 : Math.max(0, available - Math.max(commit ?? 0, target?.ownerId && target.ownerId !== playerId ? input.requiredMusterForTarget(target, playerId) : 0));

/**
 * Before a claim on the way: what the pool lacks for it comes back from the flag's spare manpower. The flag fills
 * first, so a march stood one tile short of its target with 636 in the flag, 407 of it for the target, and nothing
 * in the pool for an 80 manpower claim (fast playtest run 7, pt-oldphone). The target's share is never touched.
 */
export const fundMarchClaim = (input: MusterTickInput, originKey: string, playerId: string, to: DomainTileState, spare: number): number => {
  const short = claimShortfall(input, playerId, to);
  const tile = input.tiles.get(originKey);
  const player = input.players.get(playerId);
  if (short <= 0 || short > spare || !tile?.muster || !player) return 0;
  moveFlagToPool(input, originKey, playerId, short, "funded");
  return short;
};

/** The claim was refused: the flag gets back what fundMarchClaim drew for it. */
export const returnMarchClaimFunds = (input: MusterTickInput, originKey: string, playerId: string, drawn: number): void => {
  if (drawn > 0) moveFlagToPool(input, originKey, playerId, -drawn, "returned");
};

const moveFlagToPool = (input: MusterTickInput, originKey: string, playerId: string, amount: number, reason: "funded" | "returned"): void => {
  const tile = input.tiles.get(originKey);
  const player = input.players.get(playerId);
  if (!tile?.muster || !player) return;
  player.manpower += amount;
  const drawn: DomainTileState = { ...tile, muster: { ...tile.muster, amount: tile.muster.amount - amount } };
  input.replaceTileState(originKey, drawn);
  input.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-march-claim-${reason}:${playerId}:${originKey}:${input.nowMs}`,
    playerId,
    tileDeltas: [input.tileDeltaFromState(drawn)]
  });
};

/**
 * Whether a tile next to the target is worth taking as one more front. The first front is always worth it; the
 * second only when it costs no fight and the march can pay the claim: a march short of manpower spent on it what it
 * was sent to the target with, or stood before a claim it could not pay.
 */
export const widensSiegeFoothold = (input: MusterTickInput, playerId: string, tile: DomainTileState, siegeVectors: number, spare = 0): boolean => {
  if (siegeVectors === 0) return true;
  return tile.ownerId ? !isCommitOddsEligibleTarget(tile, input.nowMs) : claimShortfall(input, playerId, tile) <= spare;
};

type FlagMarch = { target: { x: number; y: number }; to: DomainTileState; commit: number | undefined };

/**
 * What the march's attack on `to` commits: all of it at the target, a capped share on the way (march-budget.ts). A flag
 * of regiments sends its effort's worth per defending unit at every tile instead, which `input` already sizes.
 */
export const marchAttackCommit = (input: MusterTickInput, playerId: string, { target, to, commit }: FlagMarch): number | undefined =>
  regimentSizingActive(input, playerId)
    ? input.requiredMusterForTarget(to, playerId)
    : to.x === target.x && to.y === target.y
    ? flagCommitForTarget(to, commit, input.nowMs)
    : marchStepCommit(to, commit, input.requiredMusterForTarget(to, playerId), input.nowMs);

/**
 * After an accepted fight on the way: the flag keeps for its target what the pool can't put back (marchCommitAfterStep).
 * On a flag of regiments the commitment is its effort ratio, not manpower to use up, so it stays.
 */
export const chargeMarchStep = (input: MusterTickInput, originKey: string, playerId: string, march: FlagMarch, held: number, spent: number | undefined): void => {
  const { target, to, commit } = march;
  const tile = input.tiles.get(originKey);
  if (!commit || regimentSizingActive(input, playerId) || !tile?.muster || (to.x === target.x && to.y === target.y)) return;
  const targetTile = input.tiles.get(`${target.x},${target.y}`);
  const left = marchCommitAfterStep({
    commit,
    spent: spent ?? input.requiredMusterForTarget(to, playerId),
    held,
    pool: input.players.get(playerId)?.manpower ?? 0,
    targetFloor: targetTile ? input.requiredMusterForTarget(targetTile, playerId) : 0
  });
  if (left >= commit) return;
  const charged: DomainTileState = { ...tile, muster: { ...tile.muster, commitManpower: left } };
  input.replaceTileState(originKey, charged);
  input.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-march-charged:${playerId}:${originKey}:${input.nowMs}`,
    playerId,
    tileDeltas: [input.tileDeltaFromState(charged)]
  });
};
