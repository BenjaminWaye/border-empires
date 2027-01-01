// Moves an army across its own House's land: a flag of regiments ordered to march to land the House holds. Its regiments
// walk there and the flag is planted at the end, or they join the flag that stands there. Before, the flag had to be
// disbanded, its regiments walked all the way home and were called to a new one (six-player playtest 2027-01-01,
// pt-predator: "let me tap any of my flags, tap a tile of mine, and move the whole army there").
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { flagRegimentsTotal, regimentMarchMs, regimentsEnabled, type MusterState, type RegimentState } from "@border-empires/shared";
import type { LockRecord, SimulationTileWireDelta } from "../runtime-types.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { announceFlagMoved, regimentsFollowFlag } from "./regiment-march-move.js";

export type ArmyMoveContext = {
  readonly locksByTile: { values: () => Iterable<LockRecord> };
  readonly now: () => number;
  readonly replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  readonly emitEvent: (event: SimulationEvent) => void;
  readonly tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
};
export type ArmyMoveResult = "not-a-move" | "moved" | { code: string; message: string };

const outcomes = { moved: 0, joined: 0, fighting: 0 };

export const moveArmy = (context: ArmyMoveContext, player: DomainPlayer, from: DomainTileState, to: DomainTileState, commandId: string): ArmyMoveResult => {
  const muster = from.muster;
  if (!regimentsEnabled() || player.isAi !== false || muster?.ownerId !== player.id || !muster.regiments?.length || to.ownerId !== player.id || to.terrain !== "LAND") return "not-a-move";
  if (to.muster && to.muster.ownerId !== player.id) return { code: "MUSTER_INVALID", message: "another House's muster flag already stands there" };
  const fromKey = simulationTileKey(from.x, from.y);
  for (const lock of context.locksByTile.values()) {
    if (lock.musterSourceKey !== fromKey && !(lock.originKey === fromKey && lock.playerId === player.id)) continue;
    outcomes.fighting += 1;
    return { code: "MUSTER_IN_FIGHT", message: "this flag's attack is still being fought; move it once it resolves" };
  }
  const now = context.now();
  const arrivesAt = now + regimentMarchMs(from.x, from.y, to.x, to.y);
  const walking = muster.regiments.map(({ id, homeX, homeY, size, wins, no }): RegimentState => ({
    id, homeX, homeY, size, ...(wins ? { wins } : {}), ...(no ? { no } : {}),
    status: "MARCHING", targetX: to.x, targetY: to.y, departedAt: now, arrivesAt, fromX: from.x, fromY: from.y, pushPending: true
  }));
  regimentsFollowFlag(player, from, to);
  player.regiments = [...(player.regiments ?? []), ...walking];
  const loose = Math.max(0, muster.amount - flagRegimentsTotal(muster.regiments));
  const there = to.muster;
  const kept = Math.max(muster.keepRegiments ?? 0, walking.length);
  const planted: MusterState = there
    ? { ...there, amount: there.amount + loose, keepRegiments: Math.max(there.keepRegiments ?? 0, there.regiments?.length ?? 0) + kept, updatedAt: now }
    : { ownerId: player.id, amount: loose, mode: "HOLD", setAt: now, updatedAt: now, keepRegiments: kept, ...(muster.commitManpower !== undefined ? { commitManpower: muster.commitManpower } : {}), ...(muster.capLevel !== undefined ? { capLevel: muster.capLevel } : {}) };
  const left: DomainTileState = { ...from, muster: undefined };
  const reached: DomainTileState = { ...to, muster: planted };
  context.replaceTileState(fromKey, left, commandId);
  context.replaceTileState(simulationTileKey(to.x, to.y), reached, commandId);
  announceFlagMoved(context, player.id, reached, left, commandId, now);
  outcomes[there ? "joined" : "moved"] += 1;
  return "moved";
};

export const renderArmyMovePrometheusLines = (): string[] => [
  "# TYPE sim_regiment_army_move_total counter",
  ...Object.entries(outcomes).map(([outcome, count]) => `sim_regiment_army_move_total{outcome="${outcome}"} ${count}`)
];
