import type { RecoveredPlayerState } from "./event-recovery-player-state.js";
import { applyRecoveredAllianceLiege } from "../fealty-lieges/fealty-lieges.js";

/** Apply the durable social sync event to a checkpoint's two-sided relationship. */
export const applyRecoveredDiplomacy = (players: RecoveredPlayerState[], playerId: string, payloadJson: string): void => {
  let payload: { targetPlayerId?: unknown; truced?: unknown; allied?: unknown; endsAt?: unknown; liegePlayerId?: unknown };
  try { payload = JSON.parse(payloadJson); } catch { return; }
  if (!payload || typeof payload.targetPlayerId !== "string" || payload.targetPlayerId === playerId) return;
  const actor = players.find(player => player.id === playerId);
  const target = players.find(player => player.id === payload.targetPlayerId);
  if (!actor || !target) return;
  for (const [key, active] of [["truces", payload.truced], ["allies", payload.allied]] as const) {
    if (typeof active !== "boolean") continue;
    for (const [player, partner] of [[actor, target], [target, actor]] as const) {
      const members = new Set(player[key] ?? []);
      if (active) members.add(partner.id);
      else members.delete(partner.id);
      player[key] = [...members].sort();
    }
  }
  if (typeof payload.allied === "boolean") {
    applyRecoveredAllianceLiege(actor, target, payload.allied, typeof payload.liegePlayerId === "string" ? payload.liegePlayerId : undefined);
  }
  if (typeof payload.truced !== "boolean") return;
  const endsAt = payload.truced && typeof payload.endsAt === "number" && Number.isFinite(payload.endsAt) ? payload.endsAt : undefined;
  for (const [player, partner] of [[actor, target], [target, actor]] as const) {
    const ends = { ...player.truceEndsAt };
    if (endsAt === undefined) delete ends[partner.id];
    else ends[partner.id] = endsAt;
    if (Object.keys(ends).length > 0) player.truceEndsAt = ends;
    else delete player.truceEndsAt;
  }
};
