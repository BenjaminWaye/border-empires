// One result for a whole march (Run 7 playtest, PR 2). A MARCH flag's strikes are quiet one by one
// (client-combat-result-notifications.ts): each gets only its map marker, so a won march ended on "Reached (x, y)"
// in the tracker with no word of what it took or cost. The client tallies each march's strikes per flag and,
// when the flag leaves MARCH (target taken, stopped short, cancelled or lost), announces the totals once.
// Good news follows the owner's call of 2026-11-27 (never the alert card): a marker on the target and a feed
// line. A march that stopped short, lost ground or lost its flag is bad news and takes the warn card. A tally that
// saw no strikes (a reload, a missed connection) reports no numbers.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { combatResultLostOrigin, pushFeedEntry, showCaptureAlert, type FeedMutableState } from "../client-alerts/client-alerts.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";

/** The server's commandId prefix for a MARCH flag's own strikes (runtime-muster-march.ts). */
const MARCH_STRIKE_PREFIX = "territory-auto:muster-march:";

export type MarchTally = {
  targetX: number | undefined;
  targetY: number | undefined;
  won: number;
  lost: number;
  manpowerSpent: number;
  towns: number;
  afcs: number;
  strikeIds: Set<string>;
};

/** A flag that was marching before a tile update, with where it was headed. */
export type MarchingFlag = {
  x: number;
  y: number;
  targetX: number | undefined;
  targetY: number | undefined;
  /** The flag's end stamps before the update: the server keeps old ones (endMarch spreads the muster), so only a new stamp ends this march. */
  stoppedAt: number | undefined;
  reachedAt: number | undefined;
  /** Who held the flag's tile: a flag may stand on an ally's land, so a change of hands, not "not mine", loses it. */
  tileOwnerBefore: string | undefined;
};

type TallyState = Pick<ClientState, "me" | "tiles">;
const talliesByState = new WeakMap<object, Map<string, MarchTally>>();

const talliesFor = (state: object): Map<string, MarchTally> => {
  let tallies = talliesByState.get(state);
  if (!tallies) talliesByState.set(state, (tallies = new Map()));
  return tallies;
};

const point = (value: unknown): { x: number; y: number } | undefined => {
  if (!value || typeof value !== "object" || !("x" in value) || !("y" in value)) return undefined;
  return typeof value.x === "number" && typeof value.y === "number" ? { x: value.x, y: value.y } : undefined;
};

export const isMarchStrikeCommandId = (commandId: unknown): commandId is string =>
  typeof commandId === "string" && commandId.startsWith(MARCH_STRIKE_PREFIX);

/**
 * Tiles a won strike took: the tiles the result hands this player, the launch tile aside (breakthrough tiles
 * included). Only a result with no changes list at all is credited its target.
 */
const tilesWon = (msg: Record<string, unknown>, me: string): number => {
  if (!Array.isArray(msg.changes)) return 1;
  const origin = point(msg.origin);
  return (msg.changes as unknown[]).filter((change) => {
    const at = point(change);
    if (!at || (origin && at.x === origin.x && at.y === origin.y)) return false;
    return typeof change === "object" && change !== null && "ownerId" in change && change.ownerId === me;
  }).length;
};

const wrappedGap = (a: number, b: number, size: number): number => {
  const gap = Math.abs(a - b) % size;
  return Math.min(gap, size - gap);
};

/**
 * The flag a MARCH strike belongs to. The server's commandId names the target tile, not the flag
 * (territory-automation-command-id.ts), and only an ATTACK gets a COMBAT_START naming its flag; an EXPAND step
 * launches from the march's own frontier, not the flag tile. So a strike with no marching flag of its own goes to
 * this player's marching flag whose target is nearest the struck tile.
 */
export const marchFlagForStrike = (state: TallyState, knownFlagKey: string | undefined, msg: Record<string, unknown>): string | undefined => {
  const known = knownFlagKey ? state.tiles.get(knownFlagKey)?.muster : undefined;
  if (knownFlagKey && known?.ownerId === state.me && known.mode === "MARCH") return knownFlagKey;
  const struck = point(msg.target);
  let best: { key: string; gap: number } | undefined;
  for (const [key, tile] of state.tiles) {
    const muster = tile.muster;
    if (muster?.ownerId !== state.me || muster.mode !== "MARCH") continue;
    const gap = struck && muster.targetX !== undefined && muster.targetY !== undefined
      ? Math.max(wrappedGap(struck.x, muster.targetX, WORLD_WIDTH), wrappedGap(struck.y, muster.targetY, WORLD_HEIGHT))
      : Number.POSITIVE_INFINITY;
    if (!best || gap < best.gap) best = { key, gap };
  }
  return best?.key;
};

/** Adds one MARCH strike's result to its flag's tally. Each commandId counts once (a reconnect may resend it). */
export const recordMarchStrike = (
  state: TallyState,
  knownFlagKey: string | undefined,
  msg: Record<string, unknown>,
  targetTileBefore: Tile | undefined
): void => {
  if (!isMarchStrikeCommandId(msg.commandId)) return;
  const flagKey = marchFlagForStrike(state, knownFlagKey, msg);
  if (!flagKey) return;
  const muster = state.tiles.get(flagKey)?.muster;
  const tallies = talliesFor(state);
  let tally = tallies.get(flagKey);
  // A new order on the same flag starts a new march.
  if (tally && muster?.mode === "MARCH" && (tally.targetX !== muster.targetX || tally.targetY !== muster.targetY)) tally = undefined;
  if (!tally) {
    tally = { targetX: muster?.targetX, targetY: muster?.targetY, won: 0, lost: 0, manpowerSpent: 0, towns: 0, afcs: 0, strikeIds: new Set() };
    tallies.set(flagKey, tally);
  }
  if (tally.strikeIds.has(msg.commandId)) return;
  tally.strikeIds.add(msg.commandId);
  if (msg.attackerWon === true) {
    tally.won += tilesWon(msg, state.me);
    if (targetTileBefore?.town && targetTileBefore.ownerId !== state.me) tally.towns += 1;
    if (targetTileBefore?.afc && targetTileBefore.afc.ownerId !== state.me) tally.afcs += 1;
  }
  if (combatResultLostOrigin(msg)) tally.lost += 1;
  if (typeof msg.manpowerDelta === "number" && msg.manpowerDelta < 0) tally.manpowerSpent += -msg.manpowerDelta;
};

/** The player's flags marching on any of `tileKeys`, read before a tile update is applied. */
export const marchingFlagsAmong = (state: TallyState, tileKeys: Iterable<string>): Map<string, MarchingFlag> => {
  const marching = new Map<string, MarchingFlag>();
  for (const key of tileKeys) {
    const tile = state.tiles.get(key);
    const muster = tile?.muster;
    if (!tile || muster?.ownerId !== state.me || muster.mode !== "MARCH") continue;
    marching.set(key, {
      x: tile.x, y: tile.y, targetX: muster.targetX, targetY: muster.targetY,
      stoppedAt: muster.marchStopped?.at, reachedAt: muster.awaitingOrders?.at, tileOwnerBefore: tile.ownerId
    });
  }
  return marching;
};

/** reached/stopped: the server ended it (endMarch); flagLost: the flag's tile was taken; ended: cancelled or disbanded. */
export type MarchEnd = "reached" | "stopped" | "flagLost" | "ended";

export type MarchSummary = {
  title: string;
  detail: string;
  /** The short marker label on the map. */
  label: string;
  tone: "success" | "warn";
  manpowerSpent: number;
  focus: { x: number; y: number };
};

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** Totals of a tally that saw strikes; undefined when it saw none (a reload or a missed connection). */
const tallyParts = (tally: MarchTally | undefined): string[] | undefined => {
  if (!tally?.strikeIds.size) return undefined;
  const parts = [`+${plural(tally.won, "tile")}`];
  if (tally.towns) parts.push(`${plural(tally.towns, "town")} taken`);
  if (tally.afcs) parts.push(`${plural(tally.afcs, "AFC")} taken`);
  if (tally.lost > 0) parts.push(`${plural(tally.lost, "tile")} lost`);
  parts.push(`−${Math.round(tally.manpowerSpent)} manpower`);
  return parts;
};

/** The text for a finished march. Pure, for tests and copy review. */
export const marchSummaryFor = (flag: MarchingFlag, tally: MarchTally | undefined, end: MarchEnd): MarchSummary => {
  const target = flag.targetX !== undefined && flag.targetY !== undefined ? `(${flag.targetX}, ${flag.targetY})` : "its target";
  const parts = tallyParts(tally);
  const spent = parts ? Math.round(tally?.manpowerSpent ?? 0) : 0;
  const flagAt = `(${flag.x}, ${flag.y})`;
  const title = end === "reached" ? "March complete" : end === "stopped" ? "March stopped short" : end === "flagLost" ? `Lost your flag at ${flagAt}` : "March ended";
  const lead = end === "reached" ? `Took ${target}.` : end === "stopped" ? `Couldn't reach ${target}.` : end === "flagLost" ? `Its march on ${target} is over.` : "";
  const totals = parts ? parts.join(" · ") : "";
  const plainLabel = end === "reached" ? "March reached" : end === "stopped" ? "Stopped short" : end === "flagLost" ? "Flag lost" : "March ended";
  const focus = end === "reached" && flag.targetX !== undefined && flag.targetY !== undefined ? { x: flag.targetX, y: flag.targetY } : { x: flag.x, y: flag.y };
  return {
    title,
    detail: [lead, totals].filter(Boolean).join(" "),
    label: parts ? `March: +${plural(tally?.won ?? 0, "tile")}, −${spent} MP` : plainLabel,
    tone: end === "stopped" || end === "flagLost" || (tally?.lost ?? 0) > 0 ? "warn" : "success",
    manpowerSpent: spent,
    focus
  };
};

const marchEndFor = (tile: Tile | undefined, me: string, flag: MarchingFlag): MarchEnd | "marching" => {
  // The tile changed hands: the flag went with it, whether or not this update says so.
  if (tile && tile.ownerId !== flag.tileOwnerBefore) return "flagLost";
  const muster = tile?.muster;
  if (muster?.ownerId !== me) return "ended";
  if (muster.mode === "MARCH") return "marching";
  const stoppedAt = muster.marchStopped?.at;
  const reachedAt = muster.awaitingOrders?.at;
  const stopped = stoppedAt !== undefined && stoppedAt !== flag.stoppedAt ? stoppedAt : undefined;
  const reached = reachedAt !== undefined && reachedAt !== flag.reachedAt ? reachedAt : undefined;
  if (stopped !== undefined && (reached === undefined || stopped >= reached)) return "stopped";
  if (reached !== undefined) return "reached";
  return "ended";
};

type AnnounceState = TallyState & FeedMutableState & Pick<ClientState, "captureAlert"> & Partial<Pick<ClientState, "offCardAlert">>;

/**
 * After a tile update: one result for each flag in `before` that is no longer marching. A march the player cancelled
 * before it struck anything says nothing; one that reached, stopped or lost its flag always reports.
 */
export const announceEndedMarches = (state: AnnounceState, before: ReadonlyMap<string, MarchingFlag>, nowMs = Date.now()): void => {
  const tallies = talliesFor(state);
  for (const [key, flag] of before) {
    const end = marchEndFor(state.tiles.get(key), state.me, flag);
    if (end === "marching") {
      const muster = state.tiles.get(key)?.muster;
      // Re-aimed while marching: the old march is over, but it reports nothing (the player just gave the order).
      if (muster && (muster.targetX !== flag.targetX || muster.targetY !== flag.targetY)) tallies.delete(key);
      continue;
    }
    const tally = tallies.get(key);
    tallies.delete(key);
    if (end === "ended" && !tally?.strikeIds.size) continue;
    const summary = marchSummaryFor(flag, tally, end);
    const card = summary.tone === "warn";
    pushFeedEntry(state, {
      title: summary.title, text: summary.detail, type: "combat", severity: summary.tone, at: nowMs,
      focusX: summary.focus.x, focusY: summary.focus.y, actionLabel: "Center", ...(card ? { feedOnly: true } : {})
    });
    if (card) showCaptureAlert(state, summary.title, summary.detail, "warn", summary.manpowerSpent > 0 ? summary.manpowerSpent : undefined, summary.focus);
    showActionMarker(summary.focus.x, summary.focus.y, summary.label, nowMs);
  }
};
