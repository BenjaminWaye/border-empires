// Tile-menu progress cards for an in-progress attack -- split out of
// client-action-flow.ts (already over the repo's 500-line growth cap) so
// that file doesn't grow further. captureAttackProgressView covers the
// attacker's own outgoing attack (state.capture); incomingAttackProgressView
// covers a tile the viewer owns that's currently under attack.
import { trackedBattleProgressView } from "./client-tracked-battle-progress.js";
import { EXPAND_MANPOWER_COST, rushBuyPriceGold } from "@border-empires/shared";
import { battleOddsDetail, battleOddsView, defenderBattleOddsDetail, defenderBattleOddsView, liveBattleOdds, type LiveWinChance } from "./client-battle-odds.js";
import { attackOddsReason, defenceOddsReason } from "./client-odds-reason.js";
import { ownFightWatchedAt } from "../client-battle-banner/client-own-fight.js";
import type { WatchedFight } from "../client-battle-banner/client-battle-course.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuProgressView } from "../client-types.js";
import { incomingAttackCombatStartAt } from "../client-incoming-frontier-claim/client-incoming-frontier-claim.js";
import { frontierAttackIsUndefended } from "../client-capture-hold/client-capture-hold.js";

const fightField = (fight: WatchedFight | undefined): { fight?: WatchedFight } => (fight ? { fight } : {});

export const captureAttackProgressView = (
  state: ClientState,
  tile: Tile,
  formatCountdownClock: (ms: number) => string,
  liveWinChance?: LiveWinChance
): TileMenuProgressView | undefined => {
  if (!state.capture || state.capture.target.x !== tile.x || state.capture.target.y !== tile.y) return trackedBattleProgressView(state, tile, formatCountdownClock, Date.now(), liveWinChance);
  const nowMs = Date.now();
  const remainingMs = Math.max(0, state.capture.resolvesAt - nowMs);
  const totalMs = Math.max(1, state.capture.resolvesAt - state.capture.startAt);
  const progress = Math.max(0, Math.min(1, (nowMs - state.capture.startAt) / totalMs));
  if (state.capture.actionType === "ATTACK") {
    // The dispatch-time snapshot is stable; when none was cached at dispatch
    // (attack launched without opening the tile menu first) fall back to the
    // live attack preview so the card still shows the chance of winning.
    const snapshot = state.capture.combatSnapshot;
    const battle = snapshot
      ? battleOddsView(state, snapshot.defenderOwnerId, snapshot.winChance)
      : liveBattleOdds(state, tile, liveWinChance);
    return {
      title: "Battle in progress",
      detail: battle ? attackOddsReason(snapshot?.breakdown, battle.attackerShare) || battleOddsDetail(battle) : "",
      remainingLabel: formatCountdownClock(remainingMs),
      progress,
      note: "",
      cancelLabel: "Cancel attack",
      cancelActionId: "cancel_capture" as const,
      ...(battle ? { battle } : {}),
      ...fightField(ownFightWatchedAt(tile.x, tile.y, nowMs))
    };
  }
  return {
    title: "Frontier expansion in progress",
    detail: "",
    remainingLabel: formatCountdownClock(remainingMs),
    progress,
    note: "",
    cancelLabel: "Cancel expansion",
    cancelActionId: "cancel_capture" as const,
    rushBuyLabel: `Rush ◉${rushBuyPriceGold(remainingMs, totalMs, EXPAND_MANPOWER_COST)}`,
    rushBuyActionId: "rush_buy" as const
  };
};

// The defender sees the same locked odds the attacker does (ATTACK_ALERT
// carries the attacker's winChance -- the outcome itself is never sent). For
// FRONTIER ground there is no defending force (runtime-lock-resolution.ts's
// hasDefendingForce -- a guaranteed capture with no roll, unless Aegis Lock
// repels it), so that card says so instead of showing odds.
export const incomingAttackProgressView = (
  state: ClientState,
  tile: Tile,
  keyFor: (x: number, y: number) => string,
  formatCountdownClock: (ms: number) => string
): TileMenuProgressView | undefined => {
  if (tile.ownerId !== state.me) return undefined;
  const incoming = state.incomingAttacksByTile.get(keyFor(tile.x, tile.y));
  if (!incoming) return undefined;
  const nowMs = Date.now();
  const remainingMs = Math.max(0, incoming.resolvesAt - nowMs);
  const startAt = incomingAttackCombatStartAt(incoming);
  const totalMs = Math.max(1, incoming.resolvesAt - startAt);
  const progress = Math.max(0, Math.min(1, (nowMs - startAt) / totalMs));
  const name = incoming.attackerName;
  const marching = incoming.transitEndsAt !== undefined && incoming.transitEndsAt > nowMs;
  const undefended = frontierAttackIsUndefended(tile, incoming.winChance, nowMs);
  // A freshly captured FRONTIER tile whose troops are still holding it
  // (capture-hold) fights back like ordinary ground instead.
  const holdingGround = tile.ownershipState === "FRONTIER" && !undefended;
  const odds = typeof incoming.winChance === "number" ? defenderBattleOddsView(state, incoming.attackerId, incoming.attackerName, incoming.winChance) : undefined;
  const marchingDetail = marching
    ? `${name}'s company is marching here and arrives in ${formatCountdownClock(incoming.transitEndsAt! - nowMs)}. `
    : "";
  return undefended
    ? {
        title: marching ? "Attack incoming" : "Being captured",
        detail: `${marchingDetail}Undefended: ${name} takes it when the timer ends.`,
        remainingLabel: formatCountdownClock(remainingMs),
        progress,
        note: "Only Aegis Lock stops this."
      }
    : {
        title: marching ? "Attack incoming" : "Under attack",
        detail: odds ? `${marchingDetail}${defenceOddsReason(incoming.factors, incoming.winChance) || defenderBattleOddsDetail(odds)}` : `${marchingDetail}${name} is attacking this tile.`,
        remainingLabel: formatCountdownClock(remainingMs),
        progress,
        note: holdingGround
          ? "Your troops still hold it, so it fights back."
          : "",
        ...(odds ? { battle: odds } : {}),
        ...fightField(incoming.course ? { x: tile.x, y: tile.y, startsAt: incoming.transitEndsAt, endsAt: incoming.resolvesAt, course: incoming.course } : undefined)
      };
};
