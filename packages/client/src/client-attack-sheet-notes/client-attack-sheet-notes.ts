// The notes under an attack's or march's win chance. Eight amber lines of equal weight read as "a wall of orange
// small print", so nobody read them (fast playtest run 9, pt-warlord). Now: the price first, then only what can cost
// the player something, marked and amber, then the rest on one quiet line.
//
// Two of those costs were never said before Go (same run):
// - A region attack emptied a flag that was saving up for a beacon (480 of 594 down to 49). The sim takes from a
//   marching flag last (resolveMusterSource), so the warning shows only when the others can't cover the attack.
// - 61 fights won gave 2 tiles that count: land inside a rival's reach can't be garrisoned while an anchor of
//   theirs there stands.
import { flagSavesForStrike, garrisonExemptionTile, settleIgnoresReach } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { MUSTER_REMOTE_FUNDING_RADIUS_TILES } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { musterAvailableAt } from "../client-muster-transit/client-muster-transit.js";
import { chebyshevDistanceClient } from "../client-tile-action-support/client-tile-action-support.js";

/** Marks a line that warns; the sheet and the battle screen colour the lines that carry it. */
export const WARNING_MARK = "⚠ ";
export const isWarningNote = (line: string): boolean => line.startsWith(WARNING_MARK);

const linesOf = (texts: readonly string[]): string[] => texts.flatMap((text) => text.split("\n")).filter(Boolean);

/** One note per line: `lead` as given, each warning marked, then `facts` together on one line. */
export const attackSheetNotes = (notes: { lead?: readonly string[]; warnings?: readonly string[]; facts?: readonly string[] }): string =>
  [
    ...linesOf(notes.lead ?? []),
    ...linesOf(notes.warnings ?? []).map((line) => (isWarningNote(line) ? line : `${WARNING_MARK}${line}`)),
    linesOf(notes.facts ?? []).join(" · ")
  ].filter(Boolean).join("\n");

/**
 * Watches the attack's launch tiles while its sheet is open: a counter-attack that takes the last one leaves the win
 * chance on screen but nothing to attack from (fast playtest run 10, pt-predator: "100%", then "Attack failed").
 * Only targets that had a launch tile when the sheet opened count; the rest are reached by sea or in a later wave.
 */
export const launchLandWatch = (
  targets: readonly Tile[],
  pickOriginForTarget: (x: number, y: number) => Tile | undefined
): (() => string) => {
  const reachable = targets.filter((tile) => pickOriginForTarget(tile.x, tile.y));
  return () =>
    reachable.length > 0 && !reachable.some((tile) => pickOriginForTarget(tile.x, tile.y))
      ? "Out of reach: you lost the land you would attack from"
      : "";
};

type DrainState = Pick<ClientState, "tiles" | "me" | "musterTransitByCommand">;
type Strike = { target: Pick<Tile, "x" | "y">; origin: Pick<Tile, "x" | "y"> | undefined; commit: number };

/** "May draw on your flag marching to (12, 40)" when the other flags in range can't pay for every strike; else "". */
export const marchingFlagDrainNote = (state: DrainState, strikes: readonly Strike[]): string => {
  const need = strikes.reduce((sum, strike) => sum + Math.max(0, strike.commit), 0);
  let others = 0;
  let saving: Tile | undefined;
  for (const tile of state.tiles.values()) {
    const muster = tile.muster;
    if (!muster || muster.ownerId !== state.me) continue;
    if (!strikes.some(({ origin }) => origin && chebyshevDistanceClient(tile.x, tile.y, origin.x, origin.y) <= MUSTER_REMOTE_FUNDING_RADIUS_TILES)) continue;
    if (!flagSavesForStrike(muster)) others += musterAvailableAt(state, tile);
    else if (musterAvailableAt(state, tile) >= 1 && !strikes.some(({ target }) => target.x === muster.targetX && target.y === muster.targetY)) saving ??= tile;
  }
  if (!saving || others >= need) return "";
  const { targetX, targetY } = saving.muster!;
  return `May draw on your flag marching${targetX === undefined || targetY === undefined ? "" : ` to (${targetX}, ${targetY})`}`;
};

/**
 * "Can't be garrisoned until House Kettleford's towns and beacons there fall", counted when only
 * some of the targets are. Towns, docks, AFCs, relics and beacons garrison anywhere, so they never count.
 */
export const rivalReachLandNote = (state: Pick<ClientState, "tiles" | "me" | "playerNames">, targets: readonly Tile[]): string => {
  const held = targets.filter((tile) => tile.reachOwnerId && tile.reachOwnerId !== state.me && !tile.reachOwnerId.startsWith("barbarian") && !settleIgnoresReach(garrisonExemptionTile(state.tiles, tile)));
  if (held.length === 0) return "";
  const owners = new Set(held.map((tile) => tile.reachOwnerId!));
  const name = owners.size === 1 ? state.playerNames.get([...owners][0]!) : undefined;
  const which = held.length === targets.length ? "Can't" : `${held.length} of ${targets.length} tiles can't`;
  return `${which} be garrisoned until ${name ? `${name}'s` : "rival"} towns and beacons there fall`;
};
