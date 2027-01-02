import type { SimulationEvent } from "@border-empires/sim-protocol";
import { REGIMENTS_MESSAGE_TYPE, type RegimentsPayload } from "@border-empires/shared";
import { applyRecoveredKnockOut } from "../knock-out-record/knock-out-record.js";
import { applyRecoveredSurveyBounty } from "../scout-drone/scout-drone-survey-bounty.js";
import { applyRecoveredDiplomacy } from "./event-recovery-diplomacy.js";
import type { RecoveredPlayerState } from "./event-recovery-player-state.js";

/** Event replay: the House a player reveals after this toggle, or none. */
const applyRecoveredEmpireReveal = (players: RecoveredPlayerState[], playerId: string, payloadJson: string): void => {
  const player = players.find((entry) => entry.id === playerId);
  if (!player) return;
  const { activeTargets } = JSON.parse(payloadJson) as { activeTargets?: unknown };
  const target = Array.isArray(activeTargets) ? activeTargets[0] : undefined;
  if (typeof target === "string") player.revealedEmpireId = target;
  else delete player.revealedEmpireId;
};

/**
 * Event replay: the House's regiments and its pool as of this message. They were only in the snapshot, so a server that
 * stopped without saving lost every regiment trained or sent home since (six-player playtest 2027-01-01: two players
 * came back to "0 of 8" and "1 of 8"). The ones on flags come back with their tiles (regiments-recovery.ts).
 */
const applyRecoveredRegiments = (players: RecoveredPlayerState[], playerId: string, payloadJson: string): void => {
  const player = players.find((entry) => entry.id === playerId);
  if (!player) return;
  const { regiments, manpower } = JSON.parse(payloadJson) as Partial<RegimentsPayload>;
  if (!Array.isArray(regiments)) return;
  if (regiments.length > 0) player.regiments = regiments;
  else delete player.regiments;
  if (typeof manpower?.amount !== "number") return;
  player.manpower = manpower.amount;
  if (typeof manpower.updatedAt === "number") player.manpowerUpdatedAt = manpower.updatedAt;
};

/** Replays the player messages that carry durable player state. Returns whether this event was one of them. */
export const applyRecoveredPlayerMessage = (players: RecoveredPlayerState[], event: Extract<SimulationEvent, { eventType: "PLAYER_MESSAGE" }>): boolean => {
  if (event.messageType === "SOCIAL_STATE_SYNCED") applyRecoveredDiplomacy(players, event.playerId, event.payloadJson);
  else if (event.messageType === "PLAYER_RESPAWNED") applyRecoveredKnockOut(players, event.playerId, event.payloadJson);
  else if (event.messageType === "REVEAL_EMPIRE_UPDATE") applyRecoveredEmpireReveal(players, event.playerId, event.payloadJson);
  else if (event.messageType === "SCOUT_DRONE") applyRecoveredSurveyBounty(players, event.playerId, event.payloadJson);
  else if (event.messageType === REGIMENTS_MESSAGE_TYPE) applyRecoveredRegiments(players, event.playerId, event.payloadJson);
  else return false;
  return true;
};
