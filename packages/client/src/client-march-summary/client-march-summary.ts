// One result for a whole march (Run 7 playtest, PR 2). A MARCH flag's strikes are quiet one by one
// (client-combat-result-notifications.ts): each gets only its map marker, so a won march ended on "Reached (x, y)"
// in the tracker with no word of what it took or cost. The client tallies each march's strikes per flag and,
// when the flag leaves MARCH (target taken, stopped short, cancelled or lost), announces the totals once.
// Good news follows the owner's call of 2026-11-27 (never the alert card): a marker on the target and a feed
// line. A march that stopped short, lost ground or lost its flag is bad news and takes the warn card. A tally that
// saw no strikes (a reload, a missed connection) reports no numbers.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { settleIgnoresReach } from "@border-empires/shared";
import { rivalReachOverMyTile } from "../client-reach-incursion/client-reach-incursion.js";
import { pushFeedEntry, showCaptureAlert, type FeedMutableState } from "../client-alerts/client-alerts.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { holdMarchEnd } from "./client-march-held-end.js";
import { claimAwaitedMarchStrikes } from "./client-march-strike-flags.js";
import { newMarchTally, talliesFor, type MarchTally, type TallyState } from "./client-march-tally.js";

export { recordMarchStrike, type MarchTally } from "./client-march-tally.js";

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
  /** An army lost with its flag has its own notice (client-army-notice.ts), so no card covers it. */
  army?: boolean;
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
      stoppedAt: muster.marchStopped?.at, reachedAt: muster.awaitingOrders?.at, tileOwnerBefore: tile.ownerId, ...(muster.regiments?.length ? { army: true } : {})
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
  /** The march ended by taking a camp, a town or an AFC, and the label leads with it. */
  prize?: boolean;
  tone: "success" | "warn";
  manpowerSpent: number;
  focus: { x: number; y: number };
};

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** What taken land does for the standings: one point a tile, but only once garrisoned (leaderboard-score.ts). */
const worthText = (tiles: number): string => `+${tiles} score once garrisoned`;

/**
 * How many of the tiles won can be garrisoned: those a rival's reach still holds can't, and promising their score
 * sent a player round every tile he had won (fast playtest run 5, pt-warlord). Land lost on the way counts against it.
 */
export const garrisonableWon = (state: TallyState, tally: MarchTally | undefined): number => {
  if (!tally) return 0;
  const held = [...(tally.wonKeys ?? [])].filter((key) => {
    const tile = state.tiles.get(key);
    return tile !== undefined && !settleIgnoresReach(tile) && rivalReachOverMyTile(tile, state.me) !== undefined;
  });
  return Math.max(0, tally.won - held.length - tally.lost);
};

/** Totals of a tally that saw strikes; undefined when it saw none (a reload or a missed connection). */
const tallyParts = (tally: MarchTally | undefined, garrisonable: number): string[] | undefined => {
  if (!tally?.strikeIds.size) return undefined;
  const parts = [`+${plural(tally.won, "tile")}`];
  if (tally.towns) parts.push(`${plural(tally.towns, "town")} taken`);
  if (tally.afcs) parts.push(`${plural(tally.afcs, "AFC")} taken`);
  if (tally.lost > 0) parts.push(`${plural(tally.lost, "tile")} lost`);
  parts.push(`−${Math.round(tally.manpowerSpent)} manpower`);
  if (garrisonable > 0) parts.push(worthText(garrisonable));
  return parts;
};

/** What to do differently, when the flag fell before its march got anywhere (playtest 2026-12-29: it "reads like good news"). */
const waitingFlagLost = (): string => (flagsFillFromRegimentsOnly() ? " Raise the next one further from the enemy." : "");

/** The text for a finished march. Pure, for tests and copy review. */
export const marchSummaryFor = (flag: MarchingFlag, tally: MarchTally | undefined, end: MarchEnd, garrisonable = Math.max(0, (tally?.won ?? 0) - (tally?.lost ?? 0))): MarchSummary => {
  const target = flag.targetX !== undefined && flag.targetY !== undefined ? `(${flag.targetX}, ${flag.targetY})` : "its target";
  const parts = tallyParts(tally, garrisonable);
  const spent = parts ? Math.round(tally?.manpowerSpent ?? 0) : 0;
  const flagAt = `(${flag.x}, ${flag.y})`;
  const title = end === "reached" ? "March complete" : end === "stopped" ? "March stopped short" : end === "flagLost" ? `Lost your flag at ${flagAt}` : "March ended";
  const lead = end === "reached" ? `Took ${target}.${flag.x === flag.targetX && flag.y === flag.targetY ? " Your regiments hold it." : ""}` : end === "stopped" ? `Couldn't reach ${target}.` : end === "flagLost" ? `Its march on ${target} is over.${tally && tally.strikeIds.size > 0 && tally.won > tally.lost ? "" : waitingFlagLost()}` : "";
  const totals = parts ? parts.join(" · ") : "";
  const plainLabel = end === "reached" ? "March reached" : end === "stopped" ? "Stopped short" : end === "flagLost" ? "Flag lost" : "March ended";
  const focus = end === "reached" && flag.targetX !== undefined && flag.targetY !== undefined ? { x: flag.targetX, y: flag.targetY } : { x: flag.x, y: flag.y };
  const prize = tally?.prizes?.get(`${focus.x},${focus.y}`);
  const won = `+${plural(tally?.won ?? 0, "tile")}`;
  const took = `${won}, −${spent} MP`;
  // With regiments the battle banner over it says what the fight cost: "lost 60" above "−160 MP" read as two bills
  // (six-player playtest 2027-01-06, pt-oldphone).
  const prizeTook = flag.army && flagsFillFromRegimentsOnly() ? won : took;
  return {
    title,
    ...(prize ? { prize: true } : {}),
    detail: [lead, totals].filter(Boolean).join(" "),
    // What was won comes first: this marker lands on the tile of the last fight and replaces that fight's own.
    label: prize ? `${prize} · ${prizeTook}` : parts ? `March: ${took}${garrisonable > 0 ? ` · ${worthText(garrisonable)}` : ""}` : plainLabel,
    tone: end === "stopped" || end === "flagLost" || (tally?.lost ?? 0) > 0 ? "warn" : "success",
    manpowerSpent: spent,
    focus
  };
};

const marchEndFor = (tile: Tile | undefined, me: string, flag: MarchingFlag, tally: MarchTally | undefined): MarchEnd | "marching" => {
  if (tally?.flagLost) return "flagLost";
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

/** Writes an ended march's feed line and marker; returns its summary, or undefined when it has nothing to say. */
const reportMarch = (state: AnnounceState, flag: MarchingFlag, tally: MarchTally | undefined, end: MarchEnd, nowMs: number): MarchSummary | undefined => {
  if (end === "ended" && !tally?.strikeIds.size) return undefined;
  const summary = marchSummaryFor(flag, tally, end, garrisonableWon(state, tally));
  pushFeedEntry(state, {
    title: summary.title, text: summary.detail, type: "combat", severity: summary.tone, at: nowMs,
    focusX: summary.focus.x, focusY: summary.focus.y, actionLabel: "Center", ...(summary.tone === "warn" ? { feedOnly: true } : {})
  });
  showActionMarker(summary.focus.x, summary.focus.y, summary.label, nowMs, 0, summary.prize === true);
  return summary;
};

/**
 * After a tile update: one result for each flag in `before` that is no longer marching. A march the player cancelled
 * before it struck anything says nothing; one that reached, stopped or lost its flag always reports. A march with a
 * strike's result still on its way waits for it (client-march-held-end.ts); `afterHeld` then redraws the HUD.
 */
export const announceEndedMarches = (
  state: AnnounceState,
  before: ReadonlyMap<string, MarchingFlag>,
  nowMs = Date.now(),
  afterHeld?: () => void
): void => {
  const tallies = talliesFor(state);
  const bad: MarchSummary[] = [];
  for (const [key, flag] of before) {
    const end = marchEndFor(state.tiles.get(key), state.me, flag, tallies.get(key));
    if (end === "marching") {
      const muster = state.tiles.get(key)?.muster;
      // Re-aimed while marching: the old march is over, but it reports nothing (the player just gave the order).
      if (muster && (muster.targetX !== flag.targetX || muster.targetY !== flag.targetY)) tallies.delete(key);
      continue;
    }
    const tally = tallies.get(key);
    tallies.delete(key);
    const awaited = claimAwaitedMarchStrikes(state, key, nowMs);
    if (awaited.length > 0) {
      const heldTally = tally ?? newMarchTally(flag.targetX, flag.targetY);
      const finish = (): void => {
        const at = Date.now();
        const late = reportMarch(state, flag, heldTally, heldTally.flagLost ? "flagLost" : end, at);
        if (late?.tone === "warn" && !(flag.army && heldTally.flagLost)) showOneMarchCard(state, [late], at);
        // Once the message being handled is fully applied, so the redraw never shows half of it.
        if (afterHeld) queueMicrotask(afterHeld);
      };
      holdMarchEnd(state, { flagKey: key, tally: heldTally, finish }, awaited);
      continue;
    }
    const summary = reportMarch(state, flag, tally, end, nowMs);
    // "Lost your flag · +4 tiles · +4 score" in gold read as good news over a lost army (playtest 2027-01-01, pt-grandparent).
    if (summary?.tone === "warn" && !(flag.army && end === "flagLost")) bad.push(summary);
  }
  showOneMarchCard(state, bad, nowMs);
};

/**
 * One card for however many marches went badly in an update; each keeps its own feed line. It never covers an
 * error card still showing (a lost AFC or town matters more than a march).
 */
const showOneMarchCard = (state: AnnounceState, bad: readonly MarchSummary[], nowMs: number): void => {
  const first = bad[0];
  if (!first) return;
  if (state.captureAlert?.tone === "error" && state.captureAlert.until > nowMs) return;
  const title = bad.length > 1 ? `${first.title} (+${bad.length - 1} more)` : first.title;
  showCaptureAlert(state, title, first.detail, "warn", first.manpowerSpent > 0 ? first.manpowerSpent : undefined, first.focus);
};
