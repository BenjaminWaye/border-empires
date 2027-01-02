// Per-flag tallies of a MARCH's strikes, for the summary announced when the march ends (client-march-summary.ts).
// A strike counts only toward the flag that sent it, matched exactly (client-march-strike-flags.ts): a guess could
// credit one march with another's steps, or a MARCH flag with an ADVANCE flag's approach steps (which share the
// commandId prefix). A strike whose flag is not marching (cancelled, re-aimed away, an ADVANCE flag) is dropped.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { combatResultLostOrigin } from "../client-alerts/client-alerts.js";
import { dropHeldMarchEnds, heldMarchEndFor, settleHeldStrike } from "./client-march-held-end.js";
import { forgetMarchStrikeStarts, isMarchStrikeCommandId, takeMarchStrikeStart, type MarchStrikeStart } from "./client-march-strike-flags.js";

export type MarchTally = {
  targetX: number | undefined;
  targetY: number | undefined;
  won: number;
  /** The tiles won, to tell at the end which can be garrisoned. */
  wonKeys?: Set<string> | undefined;
  lost: number;
  manpowerSpent: number;
  towns: number;
  afcs: number;
  /** A failed strike launched from the flag tile itself handed the flag to the defender. */
  flagLost: boolean;
  strikeIds: Set<string>;
  /** The camp, town or AFC a strike took, by tile ("Camp taken · +35 coin"): the march's own marker must not hide it. */
  prizes?: Map<string, string> | undefined;
};

/** The marker label of the prize a won strike took, given its target tile as it stood before; undefined for plain land. */
export type PrizeLabelFor = (targetBefore: Tile | undefined) => string | undefined;

export type TallyState = Pick<ClientState, "me" | "tiles">;
const talliesByState = new WeakMap<object, Map<string, MarchTally>>();

export const talliesFor = (state: object): Map<string, MarchTally> => {
  let tallies = talliesByState.get(state);
  if (!tallies) talliesByState.set(state, (tallies = new Map()));
  return tallies;
};

const point = (value: unknown): { x: number; y: number } | undefined => {
  if (!value || typeof value !== "object" || !("x" in value) || !("y" in value)) return undefined;
  return typeof value.x === "number" && typeof value.y === "number" ? { x: value.x, y: value.y } : undefined;
};

/**
 * Tiles a won strike took: the tiles the result hands this player, the launch tile aside (breakthrough tiles
 * included). Only a result with no changes list at all is credited its target.
 */
const tilesWon = (msg: Record<string, unknown>, me: string): Array<{ x: number; y: number } | undefined> => {
  if (!Array.isArray(msg.changes)) return [point(msg.target)];
  const origin = point(msg.origin);
  return (msg.changes as unknown[]).flatMap((change) => {
    const at = point(change);
    if (!at || (origin && at.x === origin.x && at.y === origin.y)) return [];
    return typeof change === "object" && change !== null && "ownerId" in change && change.ownerId === me ? [at] : [];
  });
};

const isMarchingFlag = (state: TallyState, key: string): boolean => {
  const muster = state.tiles.get(key)?.muster;
  return muster?.ownerId === state.me && muster.mode === "MARCH";
};

/**
 * The flag a MARCH strike came from: the one its start message named, else its launch tile (a step with no travel
 * time launches from the flag tile). With no start seen, `knownFlagKey`; with neither, only a player with exactly
 * one marching flag can be sure, otherwise the strike is not counted.
 */
const marchFlagForStrike = (state: TallyState, knownFlagKey: string | undefined, start: MarchStrikeStart | undefined): string | undefined => {
  const named = start?.flagKey ?? start?.launchKey ?? knownFlagKey;
  if (named !== undefined) return named;
  let only: string | undefined;
  for (const [key, tile] of state.tiles) {
    if (tile.muster?.ownerId !== state.me || tile.muster.mode !== "MARCH") continue;
    if (only !== undefined) return undefined;
    only = key;
  }
  return only;
};

export const newMarchTally = (targetX: number | undefined, targetY: number | undefined): MarchTally =>
  ({ targetX, targetY, won: 0, lost: 0, manpowerSpent: 0, towns: 0, afcs: 0, flagLost: false, strikeIds: new Set() });

/** Each commandId counts once (a reconnect may resend it). */
const addStrike = (state: TallyState, tally: MarchTally, flagKey: string, commandId: string, msg: Record<string, unknown>, targetBefore: Tile | undefined, prizeLabelFor?: PrizeLabelFor): void => {
  if (tally.strikeIds.has(commandId)) return;
  tally.strikeIds.add(commandId);
  if (msg.attackerWon === true) {
    const took = tilesWon(msg, state.me);
    tally.won += took.length;
    for (const at of took) if (at) (tally.wonKeys ??= new Set()).add(`${at.x},${at.y}`);
    const at = point(msg.target), prize = prizeLabelFor?.(targetBefore);
    if (at && prize) (tally.prizes ??= new Map()).set(`${at.x},${at.y}`, prize);
    if (targetBefore?.town && targetBefore.ownerId !== state.me) tally.towns += 1;
    if (targetBefore?.afc && targetBefore.afc.ownerId !== state.me) tally.afcs += 1;
  }
  if (combatResultLostOrigin(msg)) {
    tally.lost += 1;
    // COMBAT_RESULT hands the launch tile over before any tile update, so the end cannot see the flag change hands.
    const origin = point(msg.origin);
    if (origin && `${origin.x},${origin.y}` === flagKey) tally.flagLost = true;
  }
  if (typeof msg.manpowerDelta === "number" && msg.manpowerDelta < 0) tally.manpowerSpent += -msg.manpowerDelta;
};

/** Adds one MARCH strike's result to its flag's tally, or to its march's held end (client-march-held-end.ts). */
export const recordMarchStrike = (
  state: TallyState,
  knownFlagKey: string | undefined,
  msg: Record<string, unknown>,
  targetTileBefore: Tile | undefined,
  prizeLabelFor?: PrizeLabelFor
): void => {
  if (!isMarchStrikeCommandId(msg.commandId)) return;
  const start = takeMarchStrikeStart(state, msg.commandId);
  // The capture's tile update can beat this result: the target then already reads as ours, its town no prize.
  const targetBefore = targetTileBefore && targetTileBefore.ownerId !== state.me ? targetTileBefore : start?.targetBefore ?? targetTileBefore;
  const held = heldMarchEndFor(state, msg.commandId);
  if (held) {
    addStrike(state, held.tally, held.flagKey, msg.commandId, msg, targetBefore, prizeLabelFor);
    settleHeldStrike(held, msg.commandId);
    return;
  }
  // Its march was reported without it: too late to count, and not the flag's next march's.
  if (start?.claimed) return;
  const flagKey = marchFlagForStrike(state, knownFlagKey, start);
  // Its flag stopped marching (or never was): the result belongs to no march, and never to another flag's.
  if (!flagKey || !isMarchingFlag(state, flagKey)) return;
  const muster = state.tiles.get(flagKey)?.muster;
  const tallies = talliesFor(state);
  let tally = tallies.get(flagKey);
  // A new order on the same flag starts a new march.
  if (tally && (tally.targetX !== muster?.targetX || tally.targetY !== muster?.targetY)) tally = undefined;
  if (!tally) tallies.set(flagKey, (tally = newMarchTally(muster?.targetX, muster?.targetY)));
  addStrike(state, tally, flagKey, msg.commandId, msg, targetBefore, prizeLabelFor);
};

/** A camp that fell to its own failed strike on the marching army: no strike of the march took it. */
export const noteMarchPrize = (state: TallyState, flagKey: string, at: { x: number; y: number }, label: string): void => {
  if (!isMarchingFlag(state, flagKey)) return;
  const muster = state.tiles.get(flagKey)?.muster;
  const tallies = talliesFor(state);
  let tally = tallies.get(flagKey);
  if (!tally || tally.targetX !== muster?.targetX || tally.targetY !== muster?.targetY) tallies.set(flagKey, (tally = newMarchTally(muster?.targetX, muster?.targetY)));
  (tally.prizes ??= new Map()).set(`${at.x},${at.y}`, label);
  tally.won += 1;
  (tally.wonKeys ??= new Set()).add(`${at.x},${at.y}`);
};

/**
 * A FRONTIER_RESULT: a march step that claimed open ground. The gateway answers those with this and no
 * COMBAT_RESULT, and only when they land (combat-resolved-payloads.ts). Any other claim is ignored.
 */
export const recordMarchClaim = (state: TallyState, msg: Record<string, unknown>): void => {
  const target = point(msg.target);
  recordMarchStrike(state, undefined, { ...msg, attackerWon: true }, target && state.tiles.get(`${target.x},${target.y}`));
};

/** A new season: nothing of the old one's marches may be counted or announced. */
export const resetMarchTracking = (state: object): void => {
  dropHeldMarchEnds(state);
  forgetMarchStrikeStarts(state);
  talliesByState.delete(state);
};
