import type { DomainTileState } from "@border-empires/game-domain";
import { chebyshevDistanceToroidal, coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import { flagCommitForTarget, isCommitOddsEligibleTarget, marchCommitAfterStep, marchStepCommit } from "@border-empires/shared";
import type { MusterTickInput } from "./runtime-muster-tick.js";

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
 * True when a march target is an enemy town or structure: something the
 * player picked to take, not just ground to cross. Those marches set up
 * attack vectors next to the target and then focus on capturing it.
 */
export const isMarchSiegeTarget = (
  target: DomainTileState | undefined,
  playerId: string,
  actor: Parameters<typeof isAlliedOrTruced>[0] | undefined
): target is DomainTileState => {
  if (!target || target.terrain !== "LAND" || !target.ownerId || target.ownerId === playerId) return false;
  if (actor && isAlliedOrTruced(actor, target.ownerId)) return false;
  return Boolean(target.town || target.fort || target.observatory || target.siegeBattery || target.afc || target.economicStructure);
};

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

/**
 * Whether a tile next to the target is worth taking as one more front. The first front is always worth it; the
 * second only when it costs no fight and the pool can pay the claim: a march short of manpower spent on it what it
 * was sent to the target with, or stood before a claim it could not pay.
 */
export const widensSiegeFoothold = (input: MusterTickInput, playerId: string, tile: DomainTileState, siegeVectors: number): boolean => {
  if (siegeVectors === 0) return true;
  return tile.ownerId ? !isCommitOddsEligibleTarget(tile, input.nowMs) : input.canPayExpand?.(playerId, tile.x, tile.y) ?? true;
};

type FlagMarch = { target: { x: number; y: number }; to: DomainTileState; commit: number | undefined };

/** What the march's attack on `to` commits: all of it at the target, a capped share on the way (march-budget.ts). */
export const marchAttackCommit = (input: MusterTickInput, playerId: string, { target, to, commit }: FlagMarch): number | undefined =>
  to.x === target.x && to.y === target.y
    ? flagCommitForTarget(to, commit, input.nowMs)
    : marchStepCommit(to, commit, input.requiredMusterForTarget(to, playerId), input.nowMs);

/** After an accepted fight on the way: the flag keeps for its target what the pool can't put back (marchCommitAfterStep). */
export const chargeMarchStep = (input: MusterTickInput, originKey: string, playerId: string, march: FlagMarch, held: number, spent: number | undefined): void => {
  const { target, to, commit } = march;
  const tile = input.tiles.get(originKey);
  if (!commit || !tile?.muster || (to.x === target.x && to.y === target.y)) return;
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
