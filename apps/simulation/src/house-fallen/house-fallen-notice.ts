// Tells a player that their action took a House's last land (shared house-fallen.ts).
import { HOUSE_FALLEN_MESSAGE_TYPE, type HouseFallenPayload } from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { isAiControlledActor } from "../runtime-player-factory.js";
import type { RuntimePlayer } from "../runtime-types.js";

/** Whose action took the land, and the tile it took. */
export type HouseTakenBy = { captorId: string; x: number; y: number };

/**
 * One capture can run the elimination check more than once for the same landless House (its
 * Breakthrough tiles, the capture itself, then the land it unsettled), so a repeat inside this
 * window is the same fall. A House has to land again before it can really fall a second time.
 */
export const HOUSE_FALLEN_REPEAT_MS = 5_000;

type HouseFallenContext = {
  players: ReadonlyMap<string, RuntimePlayer>;
  now: () => number;
  emitEvent: (event: SimulationEvent) => void;
};

// Keyed by the runtime's player map, so it is dropped with the runtime; at most one number per House.
const announcedAt = new WeakMap<object, Map<string, number>>();

export const takenByTile = (captorId: string | undefined, tileKey: string | undefined): HouseTakenBy | undefined => {
  const [x, y] = (tileKey ?? "").split(",").map(Number);
  return captorId && x !== undefined && y !== undefined && Number.isInteger(x) && Number.isInteger(y) ? { captorId, x, y } : undefined;
};

export const announceHouseFallen = (context: HouseFallenContext, fallenPlayerId: string, commandId: string, takenBy: HouseTakenBy | undefined): void => {
  if (!takenBy || takenBy.captorId === fallenPlayerId || fallenPlayerId.startsWith("barbarian-")) return;
  const captor = context.players.get(takenBy.captorId);
  if (!captor || isAiControlledActor(captor.id, captor.isAi)) return;
  let announced = announcedAt.get(context.players);
  if (!announced) announcedAt.set(context.players, (announced = new Map()));
  const now = context.now();
  const last = announced.get(fallenPlayerId);
  if (last !== undefined && now - last < HOUSE_FALLEN_REPEAT_MS) return;
  announced.set(fallenPlayerId, now);
  const payload: HouseFallenPayload = { type: HOUSE_FALLEN_MESSAGE_TYPE, fallenPlayerId, x: takenBy.x, y: takenBy.y };
  context.emitEvent({
    eventType: "PLAYER_MESSAGE",
    commandId: `house-fallen:${commandId}:${fallenPlayerId}`,
    playerId: captor.id,
    messageType: payload.type,
    payloadJson: JSON.stringify(payload)
  });
};
