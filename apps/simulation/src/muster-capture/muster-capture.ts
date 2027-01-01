import { noteAwayRegimentsLost } from "../welcome-back/welcome-back-ledger.js";
import { armyFallsBack } from "../regiments/regiment-fall-back.js";
import { returnFlagToHouse } from "../regiments/flag-regiments-home.js";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  MUSTER_CAPTURED_MESSAGE_TYPE,
  MUSTER_LOST_MESSAGE_TYPE,
  flagRegimentsTotal,
  type MusterCapturedPayload,
  type MusterLostPayload
} from "@border-empires/shared";

import type { PersonalImpactMuster } from "../personal-impact-log/personal-impact-log.js";
import { isAiControlledActor } from "../runtime-player-factory.js";
import { manpowerCeiling } from "../runtime-manpower-ceiling.js";

type PlayerMessageEvent = {
  eventType: "PLAYER_MESSAGE";
  commandId: string;
  playerId: string;
  messageType: string;
  payloadJson: string;
};

export type MusterCaptureContext = {
  players: ReadonlyMap<string, DomainPlayer>;
  playerManpowerCap: (player: DomainPlayer) => number;
  now: () => number;
  emitEvent: (event: PlayerMessageEvent) => void;
  recordPersonalImpact?: (event: PersonalImpactMuster) => void;
};

export type MusterCaptureInput = {
  commandId: string;
  captorId: string;
  x: number;
  y: number;
  muster: DomainTileState["muster"];
  /** The flag's regiments that fought the battle for its tile: they have paid their losses. */
  fought?: readonly string[] | undefined;
};

export type MusterCaptureResult = { amount: number; gained: number; flagOwnerId: string };

/**
 * A muster flag falls with the tile it stands on. Its staged manpower moves to
 * the captor, clamped to their manpower ceiling (cap plus any unspent reserve
 * overflow); the remainder is lost.
 * Regiments on the flag are never taken: the survivors fall back to their homes
 * (regiments/regiment-fall-back.ts) and the lost ones bring the captor nothing. Barbarians have no manpower pool, so a
 * flag they take is simply destroyed. A captor already at or above their
 * ceiling (e.g. a cap that dropped and is not yet settled) gains nothing and
 * is never pushed down. Human players on either side get a PLAYER_MESSAGE
 * (map label and feed) and a Chronicle entry; AI empires get neither, since
 * nobody reads them and the impact log is shared and bounded. The flag itself is already gone:
 * the captured tile never carries `muster` forward (runtime-winning-capture.ts).
 */
export const applyMusterFlagCapture = (context: MusterCaptureContext, input: MusterCaptureInput): MusterCaptureResult | undefined => {
  const { muster, captorId } = input;
  if (!muster || muster.ownerId === captorId) return undefined;
  const amount = Math.max(0, Math.floor(muster.amount));
  // All of it can be reserved by the flag's own fights; its regiments still fall back.
  if (amount <= 0 && !muster.regiments?.length) return undefined;
  const flagOwnerId = muster.ownerId;
  const captor = captorId === "barbarian-1" ? undefined : context.players.get(captorId);
  // A flag raised on an ally's land (muster-allied-ground) can fall to one of
  // its owner's other allies: those troops go home, not to a friend's pool.
  const flagOwnerPlayer = context.players.get(flagOwnerId);
  if (captor?.allies.has(flagOwnerId) && flagOwnerPlayer) {
    returnFlagToHouse(flagOwnerPlayer, { amount, regiments: muster.regiments }, input.x, input.y, context.now(), (owner, returned) => {
      const before = Math.max(0, owner.manpower);
      owner.manpower = before + Math.floor(Math.min(returned, Math.max(0, manpowerCeiling(owner, context.playerManpowerCap(owner)) - before)));
    });
    return undefined;
  }
  const occurredAt = context.now();
  const { destroyed, fellBack, strength } = flagOwnerPlayer
    ? armyFallsBack(flagOwnerPlayer, muster.regiments, input, occurredAt, new Set(input.fought))
    : { destroyed: muster.regiments?.length ?? 0, fellBack: 0, strength: 0 };
  const taken = Math.max(0, Math.floor(amount - flagRegimentsTotal(muster.regiments)));
  const regimentsField = { ...(destroyed > 0 ? { regiments: destroyed } : {}), ...(fellBack > 0 ? { fellBack } : {}) };
  // What the owner is out of: the survivors' strength walks home.
  const lost = Math.max(0, Math.floor(amount - strength));
  let gained = 0;
  if (captor) {
    const before = Math.max(0, captor.manpower);
    const room = Math.max(0, manpowerCeiling(captor, context.playerManpowerCap(captor)) - before);
    gained = Math.floor(Math.min(taken, room));
    captor.manpower = before + gained;
  }
  const at = { x: input.x, y: input.y };
  if (captor && !isAiControlledActor(captorId, captor.isAi)) {
    context.recordPersonalImpact?.({ id: `muster-captured:${input.commandId}`, kind: "MUSTER_CAPTURED", playerId: captorId, occurredAt, ...at, amount: taken, gained, ...regimentsField, counterpartyPlayerId: flagOwnerId });
    const payload: MusterCapturedPayload = { type: MUSTER_CAPTURED_MESSAGE_TYPE, ...at, amount: taken, gained, fromPlayerId: flagOwnerId, ...regimentsField };
    context.emitEvent({ eventType: "PLAYER_MESSAGE", commandId: `muster-captured:${input.commandId}`, playerId: captorId, messageType: payload.type, payloadJson: JSON.stringify(payload) });
  }
  if (flagOwnerPlayer) noteAwayRegimentsLost(flagOwnerPlayer, destroyed, occurredAt);
  if (flagOwnerPlayer && !isAiControlledActor(flagOwnerId, flagOwnerPlayer.isAi)) {
    context.recordPersonalImpact?.({ id: `muster-lost:${input.commandId}`, kind: "MUSTER_LOST", playerId: flagOwnerId, occurredAt, ...at, amount: lost, ...regimentsField, counterpartyPlayerId: captorId });
    const payload: MusterLostPayload = { type: MUSTER_LOST_MESSAGE_TYPE, ...at, amount: lost, byPlayerId: captorId, ...regimentsField };
    context.emitEvent({ eventType: "PLAYER_MESSAGE", commandId: `muster-lost:${input.commandId}`, playerId: flagOwnerId, messageType: payload.type, payloadJson: JSON.stringify(payload) });
  }
  return { amount, gained, flagOwnerId };
};

/**
 * A flag whose land was cut off from supply; `takenBy` is the House that got the land, absent when nobody did. `purged`:
 * an Aether Purge by `takenBy` struck it instead.
 */
export type CutOffFlag = { commandId: string; x: number; y: number; muster: NonNullable<DomainTileState["muster"]>; takenBy?: string; purged?: true };

/**
 * Cut-off frontier is lost with everything on it, its flag and regiments included, and nobody gains the manpower.
 * The owner is told as for a captured flag: until 2026-12-31 two regiments at the tip of a cut corridor were gone
 * without a word (playtest round 7, pt-predator). A purged flag goes the same way: four regiments that had won a rival's
 * beacon were gone by morning, in no list of losses (six-player playtest 2027-01-05, pt-predator).
 */
export const reportFlagCutOff = (context: Omit<MusterCaptureContext, "playerManpowerCap">, cut: CutOffFlag): void => {
  const flagOwnerId = cut.muster.ownerId;
  const flagOwner = context.players.get(flagOwnerId);
  const amount = Math.max(0, Math.floor(cut.muster.amount));
  if (!flagOwner || amount <= 0) return;
  const destroyed = cut.muster.regiments?.length ?? 0;
  const occurredAt = context.now();
  noteAwayRegimentsLost(flagOwner, destroyed, occurredAt);
  if (isAiControlledActor(flagOwnerId, flagOwner.isAi)) return;
  const id = `muster-${cut.purged ? "purged" : "cut-off"}:${cut.commandId}:${cut.x},${cut.y}`;
  const lost = { x: cut.x, y: cut.y, amount, ...(cut.purged ? { purged: true as const } : { cutOff: true as const }), ...(destroyed > 0 ? { regiments: destroyed } : {}) };
  context.recordPersonalImpact?.({ id, kind: "MUSTER_LOST", playerId: flagOwnerId, occurredAt, ...lost, ...(cut.takenBy ? { counterpartyPlayerId: cut.takenBy } : {}) });
  const payload: MusterLostPayload = { type: MUSTER_LOST_MESSAGE_TYPE, ...lost, ...(cut.takenBy ? { byPlayerId: cut.takenBy } : {}) };
  context.emitEvent({ eventType: "PLAYER_MESSAGE", commandId: id, playerId: flagOwnerId, messageType: payload.type, payloadJson: JSON.stringify(payload) });
};
