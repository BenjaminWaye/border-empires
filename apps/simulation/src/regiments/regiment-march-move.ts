// A marching army stands on what it takes (owner 2026-12-31: "the regiments shouldnt start from the flag every time but
// instead spend some time regrouping on the tile they captured and then continue"). A flag used to stay where it was
// planted: every fight of a march was walked from there and the survivors were back on it at once, so an army could take
// a town 25 tiles away while it stood at home, and the town was lost again within the day (six-player playtest, Jay).
//
// When a player's MARCH flag with regiments wins a fight, the flag and everything on it move to the captured tile and
// regroup there for REGIMENT_REGROUP_MS before the march goes on (muster-march-wait.ts marchRegroups). Open land on the
// way is walked over without a stop, and the army goes along: while its flag stayed behind, the regiments walked out from
// it again for every tile, 40 seconds each, and a rival 16 tiles away was never reached in an evening's session
// (six-player playtest 2027-01-01, Jay). The end of the march is where the army stays, won or claimed. Regiments still on
// their way to the flag, or training or refilling for it, follow it. ADVANCE and HOLD flags stay on their post, and so
// do AI Houses' flags: their planner places them.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { REGIMENT_REGROUP_MS, regimentMarchMs, regimentsEnabled, type MusterState } from "@border-empires/shared";
import type { LockRecord, SimulationTileWireDelta } from "../runtime-types.js";
import { regimentBoundForFlag } from "./regiment-flag-supply.js";

export type MarchMoveContext = {
  readonly players: ReadonlyMap<string, DomainPlayer>;
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  readonly locksByTile: { values: () => Iterable<LockRecord> };
  readonly musterReservedByKey: Map<string, number>;
  readonly now: () => number;
  readonly replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  readonly emitEvent: (event: SimulationEvent) => void;
  readonly tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
};

const moves = { won: 0, walked: 0, arrived: 0 };

/** The flag's other fights are paid from it where it stands now. */
const fightsFollowFlag = (context: MarchMoveContext, fromKey: string, toKey: string): void => {
  for (const lock of context.locksByTile.values()) {
    if (lock.musterSourceKey !== fromKey) continue;
    lock.musterSourceKey = toKey;
    const momentum = lock.combatResolution?.momentumSource;
    if (momentum?.key === fromKey) momentum.key = toKey;
  }
  const reserved = context.musterReservedByKey.get(fromKey);
  if (reserved === undefined) return;
  context.musterReservedByKey.delete(fromKey);
  context.musterReservedByKey.set(toKey, (context.musterReservedByKey.get(toKey) ?? 0) + reserved);
};

/** Regiments bound for the flag head for its new tile; the ones already walking have the extra way to go. */
export const regimentsFollowFlag = (player: DomainPlayer, from: DomainTileState, to: DomainTileState): void => {
  const extraMs = regimentMarchMs(from.x, from.y, to.x, to.y);
  for (const regiment of player.regiments ?? []) {
    if (!regimentBoundForFlag(regiment, from.x, from.y)) continue;
    if (regiment.forFlagX !== undefined) Object.assign(regiment, { forFlagX: to.x, forFlagY: to.y });
    if (regiment.status === "MARCHING" && !regiment.returning) {
      Object.assign(regiment, { targetX: to.x, targetY: to.y, arrivesAt: (regiment.arrivesAt ?? 0) + extraMs });
    }
    regiment.pushPending = true;
  }
};

/** What the flag reported about its last search is about the tile it left. */
export const withoutSearchStatus = (muster: MusterState): MusterState => {
  const { inFlight: _i, inFlightCount: _c, fightX: _x, fightY: _y, noTargetInRange: _n, insufficientManpower: _m, unfundableTarget: _u, blockedByFight: _b, routeBlockedBy: _r, regimentWait: _w, supplyFull: _s, ...rest } = muster;
  return rest;
};

/** Tells the House its flag stands on `reached` now, and everyone else where it is. */
export const announceFlagMoved = (context: Pick<MarchMoveContext, "emitEvent" | "tileDeltaFromState">, playerId: string, reached: DomainTileState, left: DomainTileState, commandId: string, now: number): void => {
  // The new tile comes before the old one empties: the client follows the flag there (client-march-follow.ts).
  const own: SimulationTileWireDelta[] = [
    { ...context.tileDeltaFromState(reached), forceVisibleForPlayerId: playerId },
    { ...context.tileDeltaFromState(left), musterJson: "", forceVisibleForPlayerId: playerId }
  ];
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `${commandId}:flag-moved`, playerId, tileDeltas: own });
  // Everyone hears that a flag stands there, never what it holds (`glimpse`, as SET_MUSTER).
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH", commandId: `${commandId}:flag-moved:bc`, playerId: "__broadcast__",
    tileDeltas: [
      { x: reached.x, y: reached.y, ownerId: reached.ownerId, ownershipState: reached.ownershipState, musterJson: JSON.stringify({ ownerId: playerId, mode: reached.muster?.mode, amount: 0, updatedAt: now, glimpse: true }) },
      { x: left.x, y: left.y, ownerId: left.ownerId, ownershipState: left.ownershipState, musterJson: "" }
    ]
  });
};

/** Called once a capture is applied and the flag has paid for it. `fought`: somebody defended the tile. */
export const moveMarchToCapture = (context: MarchMoveContext, lock: LockRecord, fought: boolean): boolean => {
  const fromKey = lock.musterSourceKey;
  if (!regimentsEnabled() || !fromKey || fromKey === lock.targetKey) return false;
  const player = context.players.get(lock.playerId);
  const from = context.tiles.get(fromKey);
  const to = context.tiles.get(lock.targetKey);
  const muster = from?.muster;
  if (!player || player.isAi !== false || !from || !to || to.ownerId !== player.id || to.muster) return false;
  if (muster?.ownerId !== player.id || muster.mode !== "MARCH" || !muster.regiments?.length) return false;
  const now = context.now();
  const arrived = muster.targetX === to.x && muster.targetY === to.y;
  // Already regrouping: a second fight that ends meanwhile doesn't pull the army sideways.
  if (!arrived && (muster.regroupUntil ?? 0) > now) return false;

  const regroupUntil = fought ? now + REGIMENT_REGROUP_MS : undefined;
  const left: DomainTileState = { ...from, muster: undefined };
  const reached: DomainTileState = {
    ...to,
    muster: { ...withoutSearchStatus(muster), movedFrom: { x: from.x, y: from.y, at: now }, regroupUntil, nextActionAt: regroupUntil, updatedAt: now }
  };
  fightsFollowFlag(context, fromKey, lock.targetKey);
  regimentsFollowFlag(player, from, to);
  context.replaceTileState(fromKey, left, lock.commandId);
  context.replaceTileState(lock.targetKey, reached, lock.commandId);
  moves[arrived ? "arrived" : fought ? "won" : "walked"] += 1;
  announceFlagMoved(context, player.id, reached, left, lock.commandId, now);
  return true;
};

export const renderMarchMovePrometheusLines = (): string[] => [
  "# TYPE sim_regiment_march_moved_total counter",
  ...Object.entries(moves).map(([outcome, count]) => `sim_regiment_march_moved_total{outcome="${outcome}"} ${count}`)
];
