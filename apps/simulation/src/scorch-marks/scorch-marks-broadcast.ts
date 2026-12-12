import { SCORCH_MARKS_MESSAGE_TYPE, type ScorchMarkSource, type ScorchMarksMessage } from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";

// Announces burnt ground to every connected player (the "__broadcast__"
// sentinel bypasses per-player fog routing, like the Sovereign Siege Engine
// strike announcement). Cosmetic only: no world state changes, nothing goes
// into snapshots. The gateway keeps the marks for their 24 h lifetime
// (apps/realtime-gateway/src/scorch-marks/) so later arrivals see them too.

export type EmitPlayerMessage = (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;

export const scorchMarksMessage = (
  commandId: string,
  occurredAt: number,
  source: ScorchMarkSource,
  tiles: ReadonlyArray<{ readonly x: number; readonly y: number }>
): ScorchMarksMessage => ({
  type: SCORCH_MARKS_MESSAGE_TYPE,
  burnId: `${commandId}:scorch`,
  marks: tiles.map((tile) => ({ x: tile.x, y: tile.y, occurredAt, source }))
});

export const emitScorchMarks = (
  emitPlayerMessage: EmitPlayerMessage,
  commandId: string,
  occurredAt: number,
  source: ScorchMarkSource,
  tiles: ReadonlyArray<{ readonly x: number; readonly y: number }>
): void => {
  if (tiles.length === 0) return;
  const message = scorchMarksMessage(commandId, occurredAt, source, tiles);
  emitPlayerMessage({ commandId: message.burnId, playerId: "__broadcast__" }, { ...message, marks: [...message.marks] });
};
