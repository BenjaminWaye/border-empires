import type { SimulationEvent } from "@border-empires/sim-protocol";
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

/** Replays the player messages that carry durable player state. Returns whether this event was one of them. */
export const applyRecoveredPlayerMessage = (players: RecoveredPlayerState[], event: Extract<SimulationEvent, { eventType: "PLAYER_MESSAGE" }>): boolean => {
  if (event.messageType === "SOCIAL_STATE_SYNCED") applyRecoveredDiplomacy(players, event.playerId, event.payloadJson);
  else if (event.messageType === "PLAYER_RESPAWNED") applyRecoveredKnockOut(players, event.playerId, event.payloadJson);
  else if (event.messageType === "REVEAL_EMPIRE_UPDATE") applyRecoveredEmpireReveal(players, event.playerId, event.payloadJson);
  else if (event.messageType === "SCOUT_DRONE") applyRecoveredSurveyBounty(players, event.playerId, event.payloadJson);
  else return false;
  return true;
};
