// Standing regiments, MVP (docs/standing-regiments-plan.md; shared regiments/regiments.ts).
//   TRAIN_REGIMENT: a House spends REGIMENT_SIZE manpower at one of its towns or AFCs (regimentHomeAt);
//     the regiment trains for REGIMENT_TRAIN_MS, then waits there and never goes stale.
//     Training queues: a home trains one at a time, so a regiment ordered while
//     another trains there starts when that one is ready (its readyAt says when).
//     Its manpower is taken when it is ordered.
//   SEND_REGIMENT: a waiting regiment marches to one of the House's muster flags
//     (REGIMENT_MARCH_MS_PER_TILE a tile); on arrival it joins the flag: its manpower adds to the flag's, and it
//     stays a regiment there (MusterState.regiments, shared regiments/flag-regiments.ts) so its strength shows.
//     SEND_REGIMENT naming a regiment already on that flag sends it home instead (flag-regiments-home.ts).
// Regiments live on the player (DomainPlayer.regiments) and are snapshotted with
// it like houseCharges. A regiment waiting or training in a town or AFC that is lost
// falls with it; one that was away walks to the nearest town with room (regiment-rehome.ts). Bounded per House by REGIMENT_PLAYER_MAX.
// The runtime drives `tick` from the 1s side ticker; it is a no-op while
// REGIMENTS_ENABLED was off when the runtime was built, and the House is never sent a REGIMENTS push then.
import { noteAwayRegimentsLost } from "../welcome-back/welcome-back-ledger.js";
import type { DomainPlayer, DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import { regimentSizedManualAttack, type RegimentManualAttackDeps } from "./regiment-manual-attack.js";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import {
  nextRegimentNumber,
  withBattleWon,
  REGIMENTS_MESSAGE_TYPE,
  REGIMENT_BATTLE_REPORTS_KEPT,
  REGIMENT_PLAYER_MAX,
  REGIMENT_SIZE,
  REGIMENT_TRAIN_MS,
  regimentHomeAt,
  regimentHomeIdleReason,
  regimentHomePlace,
  regimentMarchMs,
  regimentQueueEnd,
  regimentsAtTown,
  type RegimentBattleReport,
  homedRegimentCount,
  type FlagRegiment,
  type RegimentState,
  type RegimentsPayload
} from "@border-empires/shared";
import { fittedCapLevelField } from "../runtime-muster-cap-upgrade-command.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { createRegimentCoinUpkeep, type EconomyRates, type RegimentCoinUpkeep } from "./regiment-coin-upkeep-runtime.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import type { RegimentBattleResult } from "./regiment-battle-attack.js";
import { refillRegimentAtHome } from "./regiment-refill.js";
import { nearestHomeWithRoom, rehomeRegiment, type RegimentRehomeInput } from "./regiment-rehome.js";
import { aiBuildManpowerFloor } from "../ai-build-manpower-floor.js";
import { flagRegimentAt, takeRegimentOffFlag } from "./flag-regiments-home.js";
export { regimentFightQueries } from "./regiment-fights.js";
import { createFlagHeal } from "./regiment-flag-heal.js";
import { createNearestRivals } from "./regiment-nearest-rival.js";
import { createFlagSupply } from "./regiment-flag-supply.js";

export type RegimentsRuntimeDeps = {
  readonly enabled: boolean;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly now: () => number;
  readonly applyManpowerRegen: (player: DomainPlayer) => void;
  readonly playerManpowerCap: (player: DomainPlayer) => number;
  readonly replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  readonly tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  readonly emitEvent: (event: SimulationEvent) => void;
  readonly emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  readonly emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  readonly isPlayerSubscribed: (playerId: string) => boolean;
  /** Re-stamps the player's flags after a regiment's manpower joined one (musterTicker.tickMusterForPlayer). */
  readonly afterFlagReinforced: (playerId: string) => void;
  /** True inside the House's own reach. */
  readonly isInReach: (playerId: string, x: number, y: number) => boolean;
  /** Regiments the end of a flag's march takes (regiment-march-call.ts). */
  readonly marchTargetRegiments: (playerId: string, flag: DomainTileState, ready?: boolean) => number;
  /** The House's regiments defending in battles still being fought. */
  readonly defendingRegiments: (playerId: string) => ReadonlySet<string>;
  /** True while an attack this flag launched or paid for is still being fought. */
  readonly flagAttacking: (tileKey: string) => boolean;
  /** The tiles of the House's muster flags (ownerIndexes.musterTilesByOwner). */
  readonly flagTileKeys: (playerId: string) => string[];
  /** The House's tiles (summaryForPlayer.territoryTileKeys): searched for a home with room (regiment-rehome.ts). */
  readonly territoryTileKeys: (playerId: string) => Iterable<string>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
  readonly dockLandings?: (dockTileKey: string) => readonly string[] | undefined;
  /** The House's Coin rates, regiments' upkeep included: whether it can pay them. Absent, it always can. */
  readonly economy?: (player: DomainPlayer) => EconomyRates;
};

export type RegimentsRuntime = {
  /** The Coin the House's regiments cost (regiment-coin-upkeep-runtime.ts). */
  readonly coin: RegimentCoinUpkeep;
  /** True while the House can't pay its regiments: they defend but don't attack. */
  readonly unpaid: (player: DomainPlayer) => boolean;
  readonly handleTrainCommand: (command: CommandEnvelope) => void;
  readonly handleSendCommand: (command: CommandEnvelope) => void;
  readonly tick: (nowMs: number) => void;
  /** A battle between regiments resolved (runtime-lock-resolution.ts): the defender's regiments lose strength, both Houses get a report. */
  readonly applyBattle: (input: { attackerId: string; defenderId: string; x: number; y: number; at: number; battle: RegimentBattleResult; attackerWon: boolean }) => void;
  /** Live-subscribe push of the House's regiments. */
  readonly sendTo: (playerId: string) => void;
  /** A player's own ATTACK in whole regiments (regiment-manual-attack.ts); undefined when it was refused. */
  readonly sizeManualAttack: (ctx: RegimentManualAttackDeps, command: CommandEnvelope, actionType: FrontierCommandType) => CommandEnvelope | undefined;
};

type TrainPayload = { x: number; y: number };

type SendPayload = TrainPayload & { regimentId: string };

const parseJson = (payloadJson: string): Record<string, unknown> | undefined => {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};

const parseTrainPayload = (payloadJson: string): TrainPayload | undefined => {
  const p = parseJson(payloadJson);
  return p && Number.isInteger(p.x) && Number.isInteger(p.y) ? { x: p.x as number, y: p.y as number } : undefined;
};

/** A training order from a flag: the regiment marches to it once trained. */
const parseForFlag = (payloadJson: string): { x: number; y: number } | undefined => {
  const p = parseJson(payloadJson);
  return p && Number.isInteger(p.flagX) && Number.isInteger(p.flagY) ? { x: p.flagX as number, y: p.flagY as number } : undefined;
};

const parseSendPayload = (payloadJson: string): SendPayload | undefined => {
  const p = parseJson(payloadJson);
  const at = parseTrainPayload(payloadJson);
  return p && at && typeof p.regimentId === "string" ? { ...at, regimentId: p.regimentId } : undefined;
};

const homeAt = (tiles: ReadonlyMap<string, DomainTileState>, playerId: string, x: number, y: number) => regimentHomeAt(tiles.get(simulationTileKey(x, y)), playerId);

export const createRegimentsRuntime = (deps: RegimentsRuntimeDeps): RegimentsRuntime => {
  const coin = createRegimentCoinUpkeep(deps);
  const { economy } = deps;
  const isUnpaid = (player: DomainPlayer): boolean => economy !== undefined && coin.unpaid(player, () => economy(player));
  const reject = (command: CommandEnvelope, code: string, message: string): void =>
    deps.emitEvent({ eventType: "COMMAND_REJECTED", commandId: command.commandId, playerId: command.playerId, code, message });
  const resolve = (command: CommandEnvelope): void => deps.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });

  // Each House's latest battle reports, newest first. Memory only (not snapshotted): a report is news, and a
  // restart only loses the last few. Bounded by REGIMENT_BATTLE_REPORTS_KEPT per House.
  const battlesByPlayer = new Map<string, RegimentBattleReport[]>();
  // Players last told their regiments are unpaid; memory only, the live-subscribe push says it again after a restart.
  const toldUnpaid = new Set<string>();
  const rivals = createNearestRivals(deps);
  /** Each House's regiments and what they were doing when last looked at. One short string per House. */
  const loggedRosters = new Map<string, string>();
  const rosterOf = (player: DomainPlayer): string => (player.regiments ?? []).map((r) => `${r.id}:${r.status}:${r.targetX ?? ""},${r.targetY ?? ""}:${r.forFlagX ?? ""},${r.forFlagY ?? ""}`).join("|");
  const push = (player: DomainPlayer, commandId: string): void => {
    if (!deps.enabled || player.isAi) return;
    const battles = battlesByPlayer.get(player.id);
    const unpaid = isUnpaid(player);
    if (unpaid) toldUnpaid.add(player.id);
    else toldUnpaid.delete(player.id);
    const rival = deps.isPlayerSubscribed(player.id) ? rivals.of(player, deps.now()) : undefined;
    const payload: RegimentsPayload = { type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: deps.now(), regiments: structuredClone(player.regiments ?? []), ...(unpaid ? { unpaid: true as const } : {}), ...(battles?.length ? { battles: structuredClone(battles) } : {}), ...(rival ? { nearestRival: rival } : {}), manpower: { amount: player.manpower, ...(player.manpowerUpdatedAt !== undefined ? { updatedAt: player.manpowerUpdatedAt } : {}) } };
    deps.emitPlayerMessage({ commandId, playerId: player.id }, payload);
  };

  /** The regiments standing on the House's flags (MusterState.regiments). */
  const flagRegiments = (playerId: string): FlagRegiment[] =>
    deps.flagTileKeys(playerId).flatMap((key) => {
      const muster = deps.tiles().get(key)?.muster;
      return muster?.ownerId === playerId ? (muster.regiments ?? []) : [];
    });

  /**
   * A battle's losses for defending regiments that have since joined one of the House's flags (it was rolled at
   * launch, so a defender could otherwise pull a regiment out and dodge them; review 2026-12-25).
   */
  const applyLossesOnFlags = (defender: DomainPlayer, losses: Readonly<Record<string, number>>, won: ReadonlySet<string>, commandId: string): number => {
    let lost = 0;
    for (const key of deps.flagTileKeys(defender.id)) {
      const tile = deps.tiles().get(key);
      const muster = tile?.muster;
      if (!tile || muster?.ownerId !== defender.id || !muster.regiments?.some((r) => (losses[r.id] ?? 0) > 0 || won.has(r.id))) continue;
      let taken = 0;
      const regiments = withBattleWon(muster.regiments, won).flatMap((regiment) => {
        const loss = Math.min(regiment.size, losses[regiment.id] ?? 0);
        taken += loss;
        const size = Math.round((regiment.size - loss) * 10) / 10;
        if (size < 1) lost += 1;
        return size >= 1 ? [{ ...regiment, size }] : [];
      });
      const updated: DomainTileState = { ...tile, muster: { ...muster, amount: Math.max(0, muster.amount - taken), regiments: regiments.length ? regiments : undefined, updatedAt: deps.now() } };
      deps.replaceTileState(key, updated, commandId);
      deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: defender.id, tileDeltas: [deps.tileDeltaFromState(updated)] });
    }
    return lost;
  };

  const flagDeps = {
    tiles: deps.tiles, flagTileKeys: deps.flagTileKeys, isInReach: deps.isInReach, flagAttacking: deps.flagAttacking, applyManpowerRegen: deps.applyManpowerRegen,
    writeFlag: (playerId: string, key: string, tile: DomainTileState) => {
      const commandId = `regiment-supply:${key}:${deps.now()}`;
      deps.replaceTileState(key, tile, commandId);
      deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [deps.tileDeltaFromState(tile)] });
    }
  };
  const supplyFlags = createFlagSupply({ ...flagDeps, territoryTileKeys: deps.territoryTileKeys, flagRegiments, unpaid: isUnpaid, marchTargetRegiments: deps.marchTargetRegiments });
  const healFlags = createFlagHeal({ ...flagDeps, defendingRegiments: deps.defendingRegiments });

  const actorFor = (command: CommandEnvelope): DomainPlayer | undefined => {
    if (!deps.enabled) {
      reject(command, "REGIMENTS_DISABLED", "Regiments are not enabled on this server");
      return undefined;
    }
    const actor = deps.players().get(command.playerId);
    if (!actor) reject(command, "UNKNOWN_PLAYER", "player not found");
    return actor;
  };

  /** The flag a training order names, when it is one of the House's. */
  const forFlagFields = (playerId: string, flag: { x: number; y: number } | undefined): Pick<RegimentState, "forFlagX" | "forFlagY"> =>
    flag && deps.tiles().get(simulationTileKey(flag.x, flag.y))?.muster?.ownerId === playerId ? { forFlagX: flag.x, forFlagY: flag.y } : {};

  /** A trained regiment ordered for a flag sets off for it; false when that flag is gone or no longer the House's. */
  const marchToOrderedFlag = (player: DomainPlayer, regiment: RegimentState, departedAt: number): boolean => {
    const { forFlagX: x, forFlagY: y } = regiment;
    delete regiment.forFlagX;
    delete regiment.forFlagY;
    if (x === undefined || y === undefined || deps.tiles().get(simulationTileKey(x, y))?.muster?.ownerId !== player.id) return false;
    regiment.status = "MARCHING";
    regiment.targetX = x;
    regiment.targetY = y;
    regiment.departedAt = departedAt;
    regiment.arrivesAt = departedAt + regimentMarchMs(regiment.homeX, regiment.homeY, x, y);
    return true;
  };

  /**
   * Where a flag's Train Regiment trains: the home the client chose, or, when that one is full (two taps before the
   * first was heard back), the nearest home with room to the flag. A full home with no other room is refused as before.
   */
  const flagOrderHome = (actor: DomainPlayer, requested: TrainPayload, flag: { x: number; y: number }): TrainPayload => {
    const input = { playerId: actor.id, tiles: deps.tiles(), tileKeys: deps.territoryTileKeys(actor.id), regiments: actor.regiments ?? [], onFlags: flagRegiments(actor.id) };
    const home = homeAt(input.tiles, actor.id, requested.x, requested.y);
    if (home?.active && homedRegimentCount(input.regiments, input.onFlags, requested.x, requested.y) < home.capacity) return requested;
    return nearestHomeWithRoom(input, flag.x, flag.y, "any") ?? requested;
  };

  const handleTrainCommand = (command: CommandEnvelope): void => {
    const actor = actorFor(command);
    if (!actor) return;
    const requested = parseTrainPayload(command.payloadJson);
    if (!requested) return reject(command, "BAD_COMMAND", "invalid command payload");
    const forFlag = parseForFlag(command.payloadJson);
    const payload = forFlag ? flagOrderHome(actor, requested, forFlag) : requested;
    const home = homeAt(deps.tiles(), actor.id, payload.x, payload.y);
    if (!home) return reject(command, "REGIMENT_INVALID", "Train regiments in one of your garrisoned towns, AFCs or forts");
    const place = regimentHomePlace(home.kind);
    if (home.capacity <= 0) return reject(command, "REGIMENT_INVALID", "A Settlement can't hold a regiment; grow it into a Town");
    if (!home.active) return reject(command, "REGIMENT_INVALID", home.kind === "fort" ? regimentHomeIdleReason("fort") : "This AFC is inactive");
    const here = regimentsAtTown(actor.regiments, payload.x, payload.y);
    // Its regiments on flags count too: they come home on Disband.
    const onFlags = flagRegiments(actor.id);
    const away = homedRegimentCount([], onFlags, payload.x, payload.y);
    if (here.length + away >= home.capacity) {
      const onFlagsNote = away > 0 ? `; ${away} of them ${away === 1 ? "is" : "are"} on flags` : "";
      return reject(command, "REGIMENT_INVALID", `This ${place} holds ${home.capacity} regiment${home.capacity === 1 ? "" : "s"} at most${onFlagsNote}`);
    }
    if ((actor.regiments?.length ?? 0) + onFlags.length >= REGIMENT_PLAYER_MAX) return reject(command, "REGIMENT_INVALID", "Your House has too many regiments");
    deps.applyManpowerRegen(actor);
    if (actor.manpower < REGIMENT_SIZE) return reject(command, "INSUFFICIENT_MANPOWER", `A regiment needs ${REGIMENT_SIZE} manpower`);
    const now = deps.now();
    actor.manpower -= REGIMENT_SIZE;
    const regiment: RegimentState = {
      id: `rg-${now.toString(36)}-${actor.regiments?.length ?? 0}`,
      homeX: payload.x,
      homeY: payload.y,
      size: REGIMENT_SIZE,
      status: "TRAINING",
      readyAt: regimentQueueEnd(here, now) + REGIMENT_TRAIN_MS,
      no: nextRegimentNumber([...(actor.regiments ?? []), ...onFlags]),
      ...forFlagFields(actor.id, forFlag)
    };
    actor.regiments = [...(actor.regiments ?? []), regiment];
    deps.emitPlayerStateUpdate(command);
    push(actor, command.commandId);
    resolve(command);
  };

  const handleSendCommand = (command: CommandEnvelope): void => {
    const actor = actorFor(command);
    if (!actor) return;
    const payload = parseSendPayload(command.payloadJson);
    if (!payload) return reject(command, "BAD_COMMAND", "invalid command payload");
    const regiment = actor.regiments?.find((r) => r.id === payload.regimentId);
    if (!regiment && flagRegimentAt(deps.tiles(), actor.id, payload)) return sendHomeFromFlag(command, actor, payload);
    if (!regiment) return reject(command, "REGIMENT_INVALID", "That regiment no longer exists");
    if (regiment.status !== "STATIONED") return reject(command, "REGIMENT_INVALID", regiment.status === "TRAINING" ? "That regiment is still training" : "That regiment is already marching");
    if (regiment.size < 1) return reject(command, "REGIMENT_INVALID", "That regiment is still refilling");
    const flag = deps.tiles().get(simulationTileKey(payload.x, payload.y));
    if (flag?.muster?.ownerId !== actor.id) return reject(command, "REGIMENT_INVALID", "Send a regiment to one of your muster flags");
    const now = deps.now();
    delete regiment.forFlagX;
    delete regiment.forFlagY;
    regiment.status = "MARCHING";
    regiment.targetX = payload.x;
    regiment.targetY = payload.y;
    regiment.departedAt = now;
    regiment.arrivesAt = now + regimentMarchMs(regiment.homeX, regiment.homeY, payload.x, payload.y);
    push(actor, command.commandId);
    resolve(command);
  };

  const sendHomeFromFlag = (command: CommandEnvelope, actor: DomainPlayer, payload: SendPayload): void => {
    const key = simulationTileKey(payload.x, payload.y);
    if (deps.flagAttacking(key)) return reject(command, "MUSTER_IN_FIGHT", "This flag's attack is still being fought; send it home once it resolves");
    const tile = deps.tiles().get(key);
    if (!tile?.muster) return reject(command, "REGIMENT_INVALID", "That regiment is no longer on this flag");
    const left = takeRegimentOffFlag(actor, tile.muster, payload.regimentId, payload.x, payload.y, deps.now());
    // Its player wants fewer here, so the flag doesn't replace it (regiment-flag-supply.ts).
    const keepRegiments = Math.max(0, (tile.muster.keepRegiments ?? tile.muster.regiments?.length ?? 1) - 1);
    const updated: DomainTileState = { ...tile, muster: { ...tile.muster, ...left, keepRegiments, updatedAt: deps.now() } };
    deps.replaceTileState(key, updated, command.commandId);
    deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: actor.id, tileDeltas: [deps.tileDeltaFromState(updated)] });
    push(actor, command.commandId);
    resolve(command);
  };

  /** The regiment joins its target flag; false when the flag is gone or no longer this House's, or it is going home. */
  const reinforceFlag = (player: DomainPlayer, regiment: RegimentState): boolean => {
    if (regiment.returning || regiment.targetX === undefined || regiment.targetY === undefined) return false;
    const key = simulationTileKey(regiment.targetX, regiment.targetY);
    const tile = deps.tiles().get(key);
    const muster = tile?.muster;
    if (!tile || muster?.ownerId !== player.id) return false;
    const amount = muster.amount + regiment.size;
    // Raise the flag's cap to hold the regiment, as committing manpower to it does, so the client shows the full amount.
    const { capLevel: _old, ...rest } = muster;
    const regiments = [...(muster.regiments ?? []), { id: regiment.id, homeX: regiment.homeX, homeY: regiment.homeY, size: regiment.size, ...(regiment.wins ? { wins: regiment.wins } : {}), ...(regiment.no ? { no: regiment.no } : {}) }];
    const updated: DomainTileState = { ...tile, muster: { ...rest, amount, regiments, updatedAt: deps.now(), ...fittedCapLevelField(deps.playerManpowerCap(player), muster.capLevel, amount) } };
    const commandId = `regiment-arrive:${regiment.id}`;
    deps.replaceTileState(key, updated, commandId);
    deps.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: player.id, tileDeltas: [deps.tileDeltaFromState(updated)] });
    deps.afterFlagReinforced(player.id);
    return true;
  };

  const stationAtHome = (regiment: RegimentState): void => {
    regiment.status = "STATIONED";
    delete regiment.targetX;
    delete regiment.targetY;
    delete regiment.departedAt;
    delete regiment.arrivesAt;
    delete regiment.returning;
    delete regiment.fromX;
    delete regiment.fromY;
  };

  /** Advances one House's regiments; true when any changed. */
  const tickPlayer = (player: DomainPlayer, nowMs: number): boolean => {
    const regiments = player.regiments;
    if (!regiments?.length) return false;
    const tiles = deps.tiles();
    let changed = false;
    let refilled = false;
    const kept: RegimentState[] = [];
    let rehome: RegimentRehomeInput | undefined;
    const rehomed = (regiment: RegimentState): boolean => {
      rehome ??= { playerId: player.id, tiles, tileKeys: [...deps.territoryTileKeys(player.id)], regiments, onFlags: flagRegiments(player.id), now: nowMs };
      return rehomeRegiment(regiment, rehome);
    };
    for (const regiment of regiments) {
      const homeHeld = homeAt(tiles, player.id, regiment.homeX, regiment.homeY) !== undefined;
      if (regiment.pushPending) {
        delete regiment.pushPending;
        changed = true;
      }
      if (regiment.status === "MARCHING") {
        if ((regiment.arrivesAt ?? 0) > nowMs) {
          kept.push(regiment);
          continue;
        }
        changed = true;
        if (reinforceFlag(player, regiment)) continue;
        // The flag was taken down or lost on the way: the regiment goes back to its town or AFC, or, with
        // that home gone, walks on to the nearest town with room; it is lost only when there is none (regiment-rehome.ts).
        if (homeHeld) {
          stationAtHome(regiment);
          kept.push(regiment);
        } else if (rehomed(regiment)) kept.push(regiment);
        continue;
      }
      if (!homeHeld) {
        changed = true;
        if (rehomed(regiment)) kept.push(regiment);
        continue;
      }
      if (regiment.status === "TRAINING" && (regiment.readyAt ?? 0) <= nowMs) {
        const readyAt = regiment.readyAt ?? nowMs;
        regiment.status = "STATIONED";
        delete regiment.readyAt;
        // Ordered from a flag: it sets off when it was ready, not at this tick.
        marchToOrderedFlag(player, regiment, readyAt);
        changed = true;
      }
      if (regiment.status === "STATIONED" && regiment.size < REGIMENT_SIZE && regiment.refilledAt !== undefined) deps.applyManpowerRegen(player);
      // The ones resting from flags refill one at a time, the fullest first: sharing a short pool, none got fit for hours.
      const turn = regiment.forFlagX === undefined || !regiments.some((other) => other !== regiment && other.status === "STATIONED" && other.forFlagX !== undefined && (other.size > regiment.size || (other.size === regiment.size && other.id < regiment.id)));
      if (!turn) regiment.refilledAt = nowMs;
      else if (refillRegimentAtHome(player, regiment, nowMs, player.isAi ? aiBuildManpowerFloor() : 0) > 0) refilled = changed = true;
      // Refilled: back to the flag it came from, or that called it (regiment-flag-supply.ts).
      if (regiment.status === "STATIONED" && regiment.size >= REGIMENT_SIZE && regiment.forFlagX !== undefined) {
        marchToOrderedFlag(player, regiment, nowMs);
        changed = true;
      }
      kept.push(regiment);
    }
    // The pool paid for a refill: the House's manpower changed too.
    if (refilled) deps.emitPlayerStateUpdate({ commandId: `regiment-refill:${player.id}:${nowMs}`, playerId: player.id });
    if (!changed) return false;
    if (kept.length > 0) player.regiments = kept;
    else delete player.regiments;
    return true;
  };

  return {
    coin,
    unpaid: isUnpaid,
    handleTrainCommand,
    handleSendCommand,
    tick: (nowMs) => {
      if (!deps.enabled) return;
      for (const [playerId, player] of deps.players()) {
        const moved = tickPlayer(player, nowMs);
        const supplied = supplyFlags(player, nowMs);
        const healed = healFlags(player, nowMs, player.isAi ? aiBuildManpowerFloor() : 0);
        if (supplied.paid || healed) deps.emitPlayerStateUpdate({ commandId: `regiment-supply:${playerId}:${nowMs}`, playerId });
        const changed = moved || supplied.regiments;
        // The list is also what a restart brings back (event-recovery-player-messages.ts), so one that gained, lost or
        // moved a regiment is logged for a House that is away too. Sizes alone aren't: a refill would log every step.
        const roster = rosterOf(player);
        const logged = loggedRosters.get(playerId);
        loggedRosters.set(playerId, roster);
        const moves = logged !== undefined && logged !== roster;
        if (!deps.isPlayerSubscribed(playerId)) {
          if (moves) push(player, `regiments:${playerId}:${nowMs}`);
          continue;
        }
        if (changed || moves || (!player.isAi && rivals.changed(player, nowMs)) || isUnpaid(player) !== toldUnpaid.has(playerId)) push(player, `regiments:${playerId}:${nowMs}`);
      }
    },
    applyBattle: ({ attackerId, defenderId, x, y, at, battle, attackerWon }) => {
      if (!deps.enabled) return;
      const defender = deps.players().get(defenderId);
      let regimentsLost = 0;
      let refilling = 0;
      // Regiments that held their ground count a won battle too (shared regiment-tactics.ts).
      const held = new Set(attackerWon ? [] : battle.regimentIds);
      if (defender?.regiments) {
        const kept: RegimentState[] = [];
        for (const regiment of defender.regiments) {
          const loss = battle.regimentLosses[regiment.id] ?? 0;
          if (loss > 0) regiment.size = Math.round((regiment.size - loss) * 10) / 10;
          if (regiment.size >= 1) {
            if (held.has(regiment.id)) regiment.wins = (regiment.wins ?? 0) + 1;
            kept.push(regiment);
            continue;
          }
          regimentsLost += 1;
          // A player's regiment that fell guarding its home fills up again there, for what training one costs, so a
          // fort isn't emptied while they are away (owner 2026-12-28). AI Houses train theirs (their own planner).
          if (defender.isAi === false && regiment.status === "STATIONED") {
            const { wins: _lost, ...recruits } = regiment;
            kept.push({ ...recruits, size: 0 });
            refilling += 1;
          }
        }
        if (kept.length > 0) defender.regiments = kept;
        else delete defender.regiments;
      }
      if (defender) regimentsLost += applyLossesOnFlags(defender, battle.regimentLosses, held, `regiment-battle:${x},${y}:${at}`);
      if (defender) noteAwayRegimentsLost(defender, regimentsLost, at);
      const defenderLoss = Math.round((battle.militiaLoss + Object.values(battle.regimentLosses).reduce((sum, loss) => sum + loss, 0)) * 10) / 10;
      const shared = { at, x, y, rounds: battle.rounds, attackerStart: battle.attackerStart, attackerLoss: battle.attackerLoss, defenderStart: battle.defenderStart, defenderLoss, militia: battle.militia, regiments: battle.regimentIds.length, why: battle.why };
      const record = (playerId: string, report: RegimentBattleReport): void => {
        battlesByPlayer.set(playerId, [report, ...(battlesByPlayer.get(playerId) ?? [])].slice(0, REGIMENT_BATTLE_REPORTS_KEPT));
        const player = deps.players().get(playerId);
        if (player && deps.isPlayerSubscribed(playerId)) push(player, `regiment-battle:${playerId}:${at}`);
      };
      const id = `battle:${x},${y}:${at}`;
      record(attackerId, { id, side: "ATTACKER", foeId: defenderId, won: attackerWon, regimentsLost: 0, ...shared });
      record(defenderId, { id, side: "DEFENDER", foeId: attackerId, won: !attackerWon, regimentsLost, ...(refilling > 0 ? { refilling } : {}), ...shared });
    },
    sendTo: (playerId) => {
      const player = deps.players().get(playerId);
      if (player) push(player, `regiments:${playerId}`);
    },
    sizeManualAttack: (ctx, command, actionType) => regimentSizedManualAttack({ ...ctx, enabled: deps.enabled, unpaid: isUnpaid }, command, actionType)
  };
};
