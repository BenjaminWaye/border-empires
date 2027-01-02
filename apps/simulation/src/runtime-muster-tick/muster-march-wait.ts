// What a MARCH flag with nothing to fire reports, split out of runtime-muster-march.ts (line cap). In order:
//  - its next step is being fought over: wait for that fight (blockedByFight);
//  - friendly land lies between: an army walks through it;
//  - the only way on is through a House other than the one it was sent against: stop and say so
//    (routeBlockedBy) rather than pick a fight with them (first-15 round 2, pt-predator: a march on House
//    Galewright attacked House Vanecliff on the way, twice, then stalled);
//  - otherwise the old "not enough manpower" / "no target within range" cooldown.
import type { DomainTileState } from "@border-empires/game-domain";
import type { RegimentWait } from "@border-empires/shared";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_EMPTY_COOLDOWN_MS, ADVANCE_FAR_COOLDOWN_MS, syncMusterStatus } from "./muster-auto-fire-shared.js";
import { crossFriendlyLand } from "../regiments/regiment-friendly-crossing.js";
import { incrementMusterMarchCounter } from "./muster-march-metrics.js";

export type MarchWait = {
  distanceToTarget: (x: number, y: number) => number;
  blockedBy: { resolvesAt: number; x: number; y: number } | undefined;
  routeBlockedBy: { x: number; y: number; ownerId: string } | undefined;
  foundUnaffordable: boolean;
  /** Regiments on: what the tile it can't afford needs, so the flag asks for regiments, not manpower. */
  regimentWait?: RegimentWait | undefined;
  inFlightCount: number;
  /** When the flag's own soonest claim or fight resolves: the wait ends there, not a full cooldown later. */
  ownNextResolvesAt?: number | undefined;
};

export const reportMarchWait = (input: MusterTickInput, musterTile: DomainTileState, originKey: string, playerId: string, wait: MarchWait): void => {
  const { blockedBy, routeBlockedBy, foundUnaffordable, inFlightCount } = wait;
  if (blockedBy && !foundUnaffordable && inFlightCount === 0) {
    // Verbatim resolvesAt (see the in-flight branch in maybeMarchFire): the status stays put until the fight ends.
    incrementMusterMarchCounter("blockedByFight");
    input.advanceCooldowns.set(originKey, blockedBy.resolvesAt);
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
      inFlight: false,
      nextActionAt: blockedBy.resolvesAt,
      blockedByFight: { x: blockedBy.x, y: blockedBy.y }
    });
    return;
  }
  // Friendly land is walked through, never waited at (regiments/regiment-friendly-crossing.ts).
  if (inFlightCount === 0 && crossFriendlyLand(input, musterTile, playerId, wait.distanceToTarget)) return;
  // The next step opens the moment the flag's own claim lands. Waiting out the whole cooldown left the army standing
  // for up to ten seconds between tiles (playtest 2026-12-29, pt-warlord).
  const cooldownEndsAt = input.nowMs + ADVANCE_EMPTY_COOLDOWN_MS;
  const own = wait.ownNextResolvesAt;
  const nextActionAt = own !== undefined && own > input.nowMs ? Math.min(own, cooldownEndsAt) : cooldownEndsAt;
  input.advanceCooldowns.set(originKey, nextActionAt);
  if (routeBlockedBy && !foundUnaffordable && inFlightCount === 0) {
    incrementMusterMarchCounter("routeBlocked");
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, { inFlight: false, nextActionAt, routeBlockedBy });
    return;
  }
  syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
    inFlight: inFlightCount > 0,
    inFlightCount,
    nextActionAt,
    insufficientManpower: foundUnaffordable,
    regimentWait: wait.regimentWait,
    // Only with nothing under way: a search made while a claim or fight resolves finds nothing because it waits for
    // it, and this reason is carried into the cooldown after it (playtest 2026-12-29: "stalled" while marching).
    noTargetInRange: !foundUnaffordable && inFlightCount === 0
  });
};

export type SiegeWait = {
  target: DomainTileState;
  /** Someone else is fighting over the target right now. */
  locked: boolean;
  affordable: boolean;
  required: number;
  flagCap: number;
  regimentWait: RegimentWait | undefined;
  inFlightCount: number;
};

/** A march that has its foothold beside an enemy town or structure and saves up for the target itself. */
export const reportSiegeWait = (input: MusterTickInput, musterTile: DomainTileState, originKey: string, playerId: string, wait: SiegeWait): void => {
  const nextActionAt = input.nowMs + (wait.locked ? ADVANCE_FAR_COOLDOWN_MS : ADVANCE_EMPTY_COOLDOWN_MS);
  input.advanceCooldowns.set(originKey, nextActionAt);
  syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
    inFlight: wait.inFlightCount > 0,
    inFlightCount: wait.inFlightCount,
    nextActionAt,
    insufficientManpower: !wait.affordable,
    regimentWait: wait.regimentWait,
    // More than the flag can ever hold: say so (the client offers Expand
    // Capacity) rather than wait silently forever.
    unfundableTarget: !wait.affordable && wait.required > wait.flagCap ? { x: wait.target.x, y: wait.target.y, required: wait.required } : undefined
  });
};

/**
 * True while the army regroups on the tile it took (regiments/regiment-march-move.ts): the march waits. An ADVANCE
 * flag closing on a hostile (`approaching`) is no march of its own and never regroups.
 */
export const marchRegroups = (input: MusterTickInput, musterTile: DomainTileState, originKey: string, playerId: string, inFlightCount: number, approaching: boolean): boolean => {
  const regroupUntil = musterTile.muster?.regroupUntil;
  if (approaching || regroupUntil === undefined || regroupUntil <= input.nowMs) return false;
  syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, { inFlight: inFlightCount > 0, inFlightCount, nextActionAt: regroupUntil });
  return true;
};

/**
 * The tile a march waits for is the one nearest its target: an army at (209, 77) sent at (209, 78) said it waited "for
 * (208, 76)", a tile its player had not picked (six-player playtest 2027-01-01, pt-predator).
 */
export const nearerTheTarget = (held: DomainTileState | undefined, tile: DomainTileState, distanceToTarget: (x: number, y: number) => number): DomainTileState =>
  held && distanceToTarget(held.x, held.y) <= distanceToTarget(tile.x, tile.y) ? held : tile;
