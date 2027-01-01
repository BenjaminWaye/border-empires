// What an army has to tell its player that no battle's end says: that it was destroyed, and that it stands waiting
// (standing regiments, staging only). Shown where a battle's end is (client-battle-banner.ts).
// Six-player playtest 2027-01-01: pt-warlord's three regiments were destroyed overseas in a two-minute break, and only a
// line far down the Chronicle said so; pt-predator's eight stopped a tile from a town, and only the tracker knew.
//
// Bounded: one notice of each kind, and one remembered wait per flag that still stands.
import { regimentNeedText, type MusterState } from "@border-empires/shared";
import { regimentsComing } from "../client-regiments/client-regiments-flag-actions.js";

export type ArmyLoss = { x: number; y: number; regiments: number; by: string; cutOff: boolean };
export type ArmyNotice = { x: number; y: number; title: string; line: string; detail: string; tone: "won" | "lost" };

/** A waiting army's notice goes by itself: the tracker keeps its row. */
export const ARMY_WAITING_MS = 15_000;
/** How long the Regiments row still says what happened to the last of them. */
const LOSS_TOLD_MS = 24 * 60 * 60_000;

let losses: ArmyLoss[] = [];
let lastLoss: (ArmyLoss & { at: number }) | undefined;
let waiting: { notice: ArmyNotice; until: number | undefined } | undefined;
const toldWaits = new Map<string, string>();

const count = (n: number): string => `${n} regiment${n === 1 ? "" : "s"}`;

/** Stays up until tapped: the player may be away from the phone. */
export const noteArmyLost = (loss: ArmyLoss, nowMs = Date.now()): void => {
  if (loss.regiments <= 0) return;
  losses = [...losses, loss].slice(-20);
  lastLoss = { ...loss, at: nowMs };
};

/** "None left · 3 lost to Insurgents", for a House whose last regiments were destroyed lately. */
export const noRegimentsLeftText = (nowMs = Date.now()): string | undefined =>
  lastLoss && nowMs - lastLoss.at < LOSS_TOLD_MS ? `None left · ${lastLoss.regiments} ${lastLoss.cutOff ? "cut off" : "lost"}${lastLoss.by ? ` ${lastLoss.cutOff ? "by" : "to"} ${lastLoss.by}` : ""}` : undefined;

const lossNotice = (): ArmyNotice | undefined => {
  const last = losses[losses.length - 1];
  if (!last) return undefined;
  const total = losses.reduce((sum, loss) => sum + loss.regiments, 0);
  return {
    x: last.x, y: last.y, title: losses.length > 1 ? `${losses.length} armies destroyed` : "Army destroyed",
    line: `${count(total)} ${last.cutOff ? "cut off" : "lost"}${last.by ? ` ${last.cutOff ? "by" : "to"} ${last.by}` : ""}`,
    detail: last.cutOff ? `At (${last.x}, ${last.y}) · tap to see where` : `They struck it at (${last.x}, ${last.y}) · a bigger army holds better`, tone: "lost"
  };
};

type FlagTile = { x: number; y: number; muster?: MusterState | undefined };

/** Notices a march that stands at its target short of regiments with none on the way; each such stop is told once. */
export const watchWaitingArmies = (state: { me: string; tiles: ReadonlyMap<string, FlagTile> }): void => {
  const still = new Set<string>();
  for (const tile of state.tiles.values()) {
    const muster = tile.muster;
    if (muster?.ownerId !== state.me || muster.mode !== "MARCH" || !muster.insufficientManpower || !muster.regimentWait || !muster.regiments?.length) continue;
    const here = muster.regiments.length;
    if (here + regimentsComing(tile) >= muster.regimentWait.regiments) continue;
    const key = `${tile.x},${tile.y}`;
    const target = `${muster.regimentWait.x},${muster.regimentWait.y}`;
    still.add(key);
    if (toldWaits.get(key) === target) continue;
    toldWaits.set(key, target);
    waiting = {
      until: undefined,
      notice: { x: tile.x, y: tile.y, title: "Army waiting", line: `Needs ${regimentNeedText(muster.regimentWait)} regiments, ${here} here`, detail: "Tap to call more or change its effort", tone: "lost" }
    };
  }
  for (const key of toldWaits.keys()) if (!still.has(key)) toldWaits.delete(key);
  if (waiting && !still.has(`${waiting.notice.x},${waiting.notice.y}`)) waiting = undefined;
};

/** The notice to show now, a loss before a wait. */
export const armyNotice = (nowMs: number, canSee: boolean): ArmyNotice | undefined => {
  if (!canSee) return undefined;
  const lost = lossNotice();
  if (lost) return lost;
  if (!waiting) return undefined;
  waiting.until ??= nowMs + ARMY_WAITING_MS;
  if (nowMs < waiting.until) return waiting.notice;
  waiting = undefined;
  return undefined;
};

/** A tap on it. */
export const dismissArmyNotice = (): void => {
  if (losses.length > 0) losses = [];
  else waiting = undefined;
};

/** Test seam. */
export const resetArmyNotices = (): void => {
  losses = [];
  lastLoss = undefined;
  waiting = undefined;
  toldWaits.clear();
};
