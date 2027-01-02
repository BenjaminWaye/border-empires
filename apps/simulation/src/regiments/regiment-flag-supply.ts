// A player's flag keeps its regiments up while they are away (owner 2026-12-28: "This is a game where you set and
// leave so make sure that works with regiments"). Flags fill only from regiments, so before this a flag left on its
// orders used up the ones it was given within minutes, then stood idle while the pool sat at its cap.
//
// A flag remembers how many regiments it was given (MusterState.keepRegiments) and stays at that number:
//  - a lost regiment is replaced: one trains for the flag at the nearest town or AFC with room, paid from the pool;
//    with no room anywhere, a waiting regiment is called from a town or AFC that keeps at least one at home;
//  - outside the House's reach a worn regiment walks home, refills there and comes back by itself; inside it heals on
//    the flag (regiment-flag-rest.ts, regiment-flag-heal.ts);
//  - a flag waiting for more regiments than it has (MusterState.regimentWait) asks for one more at a time, up to the
//    spending limit on its orders. That raises what it keeps. When the homes are full it skips to a target it can take.
//  - a flag marching on a target asks for every regiment that target takes, as its card counted them, at
//    once, waiting ones first and the last one too: the player named the fight. The ready ones set off when the march
//    is ordered (regiment-march-call.ts) and the rest train then too, as far as the pool covers the land on the way;
//    otherwise once it is beside its target. It works from an empty flag as well
//    (six-player playtest 2026-12-29: a march from a new flag was accepted and nobody ever came).
// Forts are never emptied or used as a base for it. A flag awaiting orders, or whose House can't pay its regiments,
// asks for nothing. AI Houses send regiments with their own planner (ai-regiment-send-planner.ts).
// Cost: each player's few flags once a second; the search for a home (all its tiles) runs only for a flag that is
// short with the pool able to pay, and not again for NO_HOME_RETRY_MS once none was found.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { EXPAND_MANPOWER_COST, nextRegimentNumber, MUSTER_STALE_MS, REGIMENT_PLAYER_MAX, REGIMENT_SIZE, REGIMENT_TRAIN_MS, regimentHomeAt, regimentMarchMs, regimentQueueEnd, regimentsAtTown, wrappedChebyshevDistance, type FlagRegiment, type MusterState, type RegimentState } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { noteAwayFlagDraw } from "../welcome-back/welcome-back-ledger.js";
import { takeRegimentOffFlag } from "./flag-regiments-home.js";
import { flagGroundFor, needsRest, regimentDueRest } from "./regiment-flag-rest.js";
import { nearestHomeWithRoom } from "./regiment-rehome.js";

const NO_HOME_RETRY_MS = 30_000;

/** True for a march that waits at a tile for regiments it can still ask for. */
const marchAsks = (muster: MusterState): boolean => muster.mode === "MARCH" && muster.supplyFull !== true && muster.regimentWait !== undefined;

/** What the open land to the march's end can cost at most: a tile a step. */
const marchLandCost = (muster: MusterState, x: number, y: number): number =>
  wrappedChebyshevDistance(x, y, muster.targetX ?? x, muster.targetY ?? y) * EXPAND_MANPOWER_COST;

const outcomes = { trained: 0, called: 0, called_early: 0, called_training: 0, rested: 0, no_manpower: 0, no_home: 0, unpaid: 0 };

export type FlagSupplyDeps = {
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly flagTileKeys: (playerId: string) => string[];
  readonly territoryTileKeys: (playerId: string) => Iterable<string>;
  readonly flagRegiments: (playerId: string) => FlagRegiment[];
  readonly isInReach: (playerId: string, x: number, y: number) => boolean;
  readonly flagAttacking: (tileKey: string) => boolean;
  readonly applyManpowerRegen: (player: DomainPlayer) => void;
  readonly unpaid: (player: DomainPlayer) => boolean;
  /** Regiments the tile a march waits at takes, or the end of it before the flag is beside that (regiment-march-call.ts); `ready`: how many of the ready ones come along. */
  readonly marchTargetRegiments: (playerId: string, flag: DomainTileState, ready?: boolean) => number;
  /** Writes the flag's tile and tells its House. */
  readonly writeFlag: (playerId: string, tileKey: string, tile: DomainTileState) => void;
};

/** True for a regiment on its way to this flag, training for it, or refilling before it goes back. */
export const regimentBoundForFlag = (regiment: RegimentState, x: number, y: number): boolean =>
  (regiment.forFlagX === x && regiment.forFlagY === y) || (regiment.status === "MARCHING" && !regiment.returning && regiment.targetX === x && regiment.targetY === y);

const wantsSupply = (muster: MusterState, nowMs: number): boolean =>
  muster.awaitingOrders === undefined && muster.marchStopped === undefined && !(muster.setAt != null && nowMs - muster.setAt > MUSTER_STALE_MS);

/** True when the flag is short of what its next target takes and its spending limit has room for one regiment more. */
const asksForMore = (muster: MusterState, held: number): boolean =>
  (muster.regimentWait !== undefined || (muster.supplyFull === true && muster.unfundableTarget !== undefined)) && (muster.mode === "MARCH" || muster.spendCap === undefined || (held + 1) * REGIMENT_SIZE <= muster.spendCap);

export const createFlagSupply = (deps: FlagSupplyDeps) => {
  /** When each House may search for a home again. Bounded by the players; cleared once a search finds one. */
  const nextSearchAt = new Map<string, number>();

  /** How many regiments each of a House's flags held a second ago. Rebuilt from its flags on every pass. */
  const heldBefore = new Map<string, ReadonlyMap<string, number>>();

  /** The nearest full regiment waiting in a town or AFC; without `anyLast`, only where another one waits too. */
  const spareRegiment = (player: DomainPlayer, x: number, y: number, anyLast = false): RegimentState | undefined => {
    const waiting = (player.regiments ?? []).filter((r) => r.status === "STATIONED" && r.forFlagX === undefined);
    return waiting
      .filter((r) => r.size >= REGIMENT_SIZE && regimentHomeAt(deps.tiles().get(simulationTileKey(r.homeX, r.homeY)), player.id)?.kind !== "fort")
      .filter((r) => anyLast || waiting.some((other) => other !== r && other.homeX === r.homeX && other.homeY === r.homeY))
      .sort((a, b) => regimentMarchMs(a.homeX, a.homeY, x, y) - regimentMarchMs(b.homeX, b.homeY, x, y))[0];
  };

  /** Sends ready regiments to a flag still walking to its target, up to `count`; true when one set off. */
  const callReady = (player: DomainPlayer, x: number, y: number, count: number): boolean => {
    let called = 0;
    while (called < count) {
      const ready = spareRegiment(player, x, y, true);
      if (!ready) break;
      Object.assign(ready, { forFlagX: x, forFlagY: y });
      called += 1;
    }
    outcomes.called_early += called;
    return called > 0;
  };

  /**
   * Bespeaks a regiment in training for no flag yet, the first one done, as the card counts it: "calls 1, 2 in training"
   * and two more trained for 200 manpower (round 20, pt-oldphone).
   */
  const callTraining = (player: DomainPlayer, x: number, y: number): boolean => {
    const trainee = (player.regiments ?? [])
      .filter((r) => r.status === "TRAINING" && r.forFlagX === undefined && regimentHomeAt(deps.tiles().get(simulationTileKey(r.homeX, r.homeY)), player.id)?.kind !== "fort")
      .sort((a, b) => (a.readyAt ?? 0) + regimentMarchMs(a.homeX, a.homeY, x, y) - (b.readyAt ?? 0) - regimentMarchMs(b.homeX, b.homeY, x, y))[0];
    if (!trainee) return false;
    Object.assign(trainee, { forFlagX: x, forFlagY: y });
    outcomes.called_training += 1;
    return true;
  };

  /** Gets one more regiment on its way to the flag; true when it did. */
  const sendOneMore = (player: DomainPlayer, x: number, y: number, nowMs: number, forMarch: boolean): boolean => {
    const waitingNow = forMarch ? spareRegiment(player, x, y, true) : undefined;
    if (waitingNow) {
      Object.assign(waitingNow, { forFlagX: x, forFlagY: y });
      outcomes.called += 1;
      return true;
    }
    if (forMarch && callTraining(player, x, y)) return true;
    if (player.manpower < REGIMENT_SIZE) {
      outcomes.no_manpower += 1;
      return false;
    }
    if ((nextSearchAt.get(player.id) ?? 0) > nowMs) return false;
    const onFlags = deps.flagRegiments(player.id);
    const regiments = player.regiments ?? [];
    const room = regiments.length + onFlags.length < REGIMENT_PLAYER_MAX
      ? nearestHomeWithRoom({ playerId: player.id, tiles: deps.tiles(), tileKeys: deps.territoryTileKeys(player.id), regiments, onFlags }, x, y, "base")
      : undefined;
    if (room) {
      nextSearchAt.delete(player.id);
      player.manpower -= REGIMENT_SIZE;
      noteAwayFlagDraw(player, REGIMENT_SIZE, nowMs);
      player.regiments = [...regiments, {
        id: `rs-${nowMs.toString(36)}-${regiments.length}`, homeX: room.x, homeY: room.y, size: REGIMENT_SIZE, status: "TRAINING",
        readyAt: regimentQueueEnd(regimentsAtTown(regiments, room.x, room.y), nowMs) + REGIMENT_TRAIN_MS, no: nextRegimentNumber([...regiments, ...onFlags]), forFlagX: x, forFlagY: y
      }];
      outcomes.trained += 1;
      return true;
    }
    const spare = spareRegiment(player, x, y);
    if (!spare) {
      nextSearchAt.set(player.id, nowMs + NO_HOME_RETRY_MS);
      outcomes.no_home += 1;
      return false;
    }
    spare.forFlagX = x;
    spare.forFlagY = y;
    outcomes.called += 1;
    return true;
  };

  /** Sends the flag's most worn regiment home to refill, to come back; true when it did. */
  const rest = (player: DomainPlayer, key: string, tile: DomainTileState, muster: MusterState, weakest: FlagRegiment, nowMs: number): boolean => {
    // Its share of a fight under way is still to be paid.
    if (deps.flagAttacking(key)) return false;
    const left = takeRegimentOffFlag(player, muster, weakest.id, tile.x, tile.y, nowMs);
    for (const regiment of player.regiments ?? []) if (regiment.id === weakest.id) Object.assign(regiment, { forFlagX: tile.x, forFlagY: tile.y });
    deps.writeFlag(player.id, key, { ...tile, muster: { ...muster, ...left, updatedAt: nowMs } });
    outcomes.rested += 1;
    return true;
  };

  /** One second of supply for a player's flags. `regiments`: its regiments changed; `paid`: the pool did too. */
  return (player: DomainPlayer, nowMs: number): { regiments: boolean; paid: boolean } => {
    const done = { regiments: false, paid: false };
    if (player.isAi) return done;
    const before = heldBefore.get(player.id);
    const heldNow = new Map<string, number>();
    heldBefore.set(player.id, heldNow);
    for (const key of deps.flagTileKeys(player.id)) {
      let tile = deps.tiles().get(key);
      let muster = tile?.muster;
      if (!tile || !muster || muster.ownerId !== player.id || !wantsSupply(muster, nowMs)) continue;
      const held = muster.regiments?.length ?? 0;
      const { x, y } = tile;
      heldNow.set(key, held);
      // One arrived since the flag last looked at its target, so what it said it needs is out of date: it asks for
      // nothing until it has looked again. It used to train one regiment more than the march called (2026-12-29).
      if (muster.regimentWait && held > (before?.get(key) ?? held)) {
        muster = { ...muster, regimentWait: undefined, insufficientManpower: undefined };
        tile = { ...tile, muster };
        deps.writeFlag(player.id, key, tile);
      }
      if (held > (muster.keepRegiments ?? 0)) {
        muster = { ...muster, keepRegiments: held };
        tile = { ...tile, muster };
        deps.writeFlag(player.id, key, tile);
      }
      const keep = muster.keepRegiments ?? 0;
      const wanted = marchAsks(muster) ? deps.marchTargetRegiments(player.id, tile) : 0;
      const bound = (player.regiments ?? []).filter((r) => regimentBoundForFlag(r, x, y)).length;
      // An empty flag says at once that it waits at the march's end, nobody's land too: the ready ones still go along.
      const waitsAt = muster.regimentWait && deps.tiles().get(simulationTileKey(muster.regimentWait.x, muster.regimentWait.y));
      const walking = wanted === 0 && muster.mode === "MARCH" && (!waitsAt || waitsAt.ownerId === undefined);
      const early = walking ? deps.marchTargetRegiments(player.id, tile) - held - bound : 0;
      const alongToo = walking ? deps.marchTargetRegiments(player.id, tile, true) - held - bound : 0;
      if (alongToo > 0 && !deps.unpaid(player) && callReady(player, x, y, alongToo)) {
        done.regiments = true;
        continue;
      }
      if (early > 0 && !deps.unpaid(player) && callTraining(player, x, y)) {
        done.regiments = true;
        continue;
      }
      // The missing ones train while the army walks, once the pool covers the land on the way too.
      if (early > 0 && !deps.unpaid(player)) {
        deps.applyManpowerRegen(player);
        if (player.manpower - marchLandCost(muster, x, y) >= REGIMENT_SIZE && sendOneMore(player, x, y, nowMs, true)) {
          done.regiments = done.paid = true;
          continue;
        }
      }
      if (keep === 0 && wanted === 0) continue;
      const ground = flagGroundFor(player.id, tile, deps.tiles(), deps.isInReach(player.id, x, y));
      const worn = muster.regiments?.some((r) => needsRest(r, ground)) === true;
      // A march takes a resting regiment along, so it stops resting.
      if (muster.regiments?.some((r) => (needsRest(r, ground) ? !r.resting : r.resting && ground.marching))) {
        muster = { ...muster, regiments: muster.regiments.map((r) => {
          if (needsRest(r, ground)) return { ...r, resting: true as const };
          if (!r.resting || !ground.marching) return r;
          const { resting: _resting, ...fit } = r;
          return fit;
        }) };
        tile = { ...tile, muster };
        deps.writeFlag(player.id, key, tile);
      }
      const forMarch = held + bound < wanted;
      const short = held + bound < keep || forMarch || (bound === 0 && !worn && !deps.flagAttacking(key) && asksForMore(muster, held));
      if (!short && !worn) continue;
      if (deps.unpaid(player)) {
        outcomes.unpaid += 1;
        continue;
      }
      deps.applyManpowerRegen(player);
      // The last one stays until another is back, so the flag isn't left empty.
      // On ground the army took (MusterState.movedFrom) it waits for a relief called or trained first: nobody else holds it.
      const needsRelief = worn && !ground.inReach && held === 1 && bound === 0 && muster.movedFrom !== undefined && sendOneMore(player, x, y, nowMs, true);
      if (needsRelief) {
        done.regiments = done.paid = true;
        continue;
      }
      const resting = worn && !ground.inReach && (held > 1 || bound === 0) ? regimentDueRest(muster, player.manpower, ground) : undefined;
      if (resting && rest(player, key, tile, muster, resting, nowMs)) done.regiments = true;
      if (resting || !short) continue;
      if (!forMarch && player.manpower < REGIMENT_SIZE) {
        outcomes.no_manpower += 1;
        continue;
      }
      const manpowerBefore = player.manpower;
      const searched = (nextSearchAt.get(player.id) ?? 0) <= nowMs;
      const sent = sendOneMore(player, x, y, nowMs, forMarch);
      if (sent) done.regiments = true;
      // Its homes can give no more: it takes what it can instead of waiting on this target for good.
      // A march is told so within the pause between two searches too: the last one found no room for anybody.
      if ((searched || (forMarch && !sent)) && held + bound >= keep && (muster.supplyFull ?? false) === sent) deps.writeFlag(player.id, key, { ...tile, muster: { ...muster, supplyFull: sent ? undefined : true } });
      if (player.manpower !== manpowerBefore) done.paid = true;
    }
    return done;
  };
};

export const renderFlagSupplyPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_flag_supply_total counter",
  ...Object.entries(outcomes).map(([outcome, count]) => `sim_regiment_flag_supply_total{outcome="${outcome}"} ${count}`)
];
