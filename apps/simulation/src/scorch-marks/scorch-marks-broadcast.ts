import { SCORCH_MARKS_MESSAGE_TYPE, WORLD_HEIGHT, WORLD_WIDTH, type ScorchMarkSource, type ScorchMarksMessage } from "@border-empires/shared";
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
  // A strike's target comes straight from the command payload; a burn off the map would be stored and served for 24 h.
  const onMap = tiles.filter((tile) => Number.isInteger(tile.x) && Number.isInteger(tile.y) && tile.x >= 0 && tile.y >= 0 && tile.x < WORLD_WIDTH && tile.y < WORLD_HEIGHT);
  if (onMap.length === 0) return;
  const message = scorchMarksMessage(commandId, occurredAt, source, onMap);
  emitPlayerMessage({ commandId: message.burnId, playerId: "__broadcast__" }, { ...message, marks: [...message.marks] });
};
