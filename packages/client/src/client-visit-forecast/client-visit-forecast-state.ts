// Reads ClientState into the forecast's input (client-visit-forecast.ts). Every figure comes from a helper
// another screen already uses, so the forecast never disagrees with the orb, the tracker or the town screen.

import { DEV_QUEUE_SERVER_CAP, MANPOWER_REFILL_WINDOW_MS } from "@border-empires/shared";
import { empireCoinIncome } from "../client-coin-income/client-coin-income.js";
import { manifestNodeState } from "../client-hud-v2/client-hud-v2-manifest.js";
import { msUntilCoin } from "../client-hud-v2/client-hud-v2-next-step.js";
import { deriveDevelopmentPanelData } from "../client-development-panel/client-development-html.js";
import { freshNextBatchAmount, msUntilManpowerFull, nextBatchGain, nextManpowerRefillForPlayer } from "../client-manpower-gauge/client-manpower-refill.js";
import type { ClientState } from "../client-state/client-state.js";
import { displayTownPopulationTierLabel, isTownGrowthPaused } from "../client-town-growth/client-town-growth.js";
import type { Tile } from "../client-types.js";
import type { ForecastInput } from "./client-visit-forecast.js";

type ForecastState = Pick<
  ClientState,
  | "me" | "tiles" | "settleProgressByTile" | "developmentQueue" | "activeDevelopmentProcessCount" | "developmentProcessLimit" | "waypoint"
  | "manpower" | "manpowerCap" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt" | "seasonVictory" | "activeTruces"
> & Partial<Pick<ClientState, "capture" | "outgoingMusterAttacksByTile" | "detachedAttacksByCommandId" | "pendingMusterAttacks" | "gold" | "techCatalog" | "techIds" | "techChoices" | "pendingTechUnlockId" | "incomePerMinute" | "upkeepPerMinute" | "economyBreakdown">>;

/** Further off than this, today's income says too little to promise a time. */
const MANIFEST_FORECAST_MAX_MS = 3 * 86_400_000;

/** Time until the player can pay for the next Manifest, one that is open to them (fast playtest run 3: "the thing I'd come back for"). */
export const manifestAffordableInMs = (state: ForecastState): number | undefined => {
  const { gold, techCatalog, incomePerMinute, upkeepPerMinute } = state;
  if (gold === undefined || !techCatalog || incomePerMinute === undefined || !upkeepPerMinute || state.pendingTechUnlockId) return undefined;
  const owned = new Set(state.techIds);
  const choices = new Set(state.techChoices);
  const costs = techCatalog.filter((tech) => manifestNodeState(tech, owned, choices) === "available").map((tech) => tech.requirements.gold);
  if (costs.length === 0) return undefined;
  const net = empireCoinIncome({ incomePerMinute, upkeepPerMinute, economyBreakdown: state.economyBreakdown }).netPerMinute;
  const inMs = msUntilCoin(gold, Math.min(...costs), net);
  return inMs !== undefined && inMs > 0 && inMs <= MANIFEST_FORECAST_MAX_MS ? inMs : undefined;
};

/** The player's marching or advancing flags (a HOLD flag only waits). */
export const activeFlagsForForecast = (tiles: Iterable<Tile>, me: string): NonNullable<ForecastInput["flags"]> => {
  const flags: NonNullable<ForecastInput["flags"]>[number][] = [];
  for (const tile of tiles) {
    const muster = tile.muster;
    if (!muster || muster.ownerId !== me || tile.ownerId !== me || muster.mode === "HOLD") continue;
    flags.push({
      x: tile.x, y: tile.y, mode: muster.mode, targetX: muster.targetX, targetY: muster.targetY,
      ...(muster.inFlight ? { fightX: muster.fightX, fightY: muster.fightY } : {})
    });
  }
  return flags.sort((a, b) => a.x - b.x || a.y - b.y);
};

/** Own attacks already sent and not yet resolved, each counted once by its target tile. */
export const ownAttacksUnderway = (state: ForecastState, nowMs: number): number => {
  const targets = new Set<string>();
  const capture = state.capture;
  if (capture && capture.actionType !== "EXPAND" && capture.resolvesAt > nowMs) targets.add(`${capture.target.x},${capture.target.y}`);
  for (const [key, attack] of state.outgoingMusterAttacksByTile ?? []) if (!attack.isExpand && attack.resolvesAt > nowMs) targets.add(key);
  for (const attack of state.detachedAttacksByCommandId?.values() ?? []) if (attack.resolvesAt > nowMs) targets.add(`${attack.targetX},${attack.targetY}`);
  for (const parked of state.pendingMusterAttacks ?? []) targets.add(`${parked.targetX},${parked.targetY}`);
  return targets.size;
};

/** A town the player owns that is still growing toward a tier it can't buy yet; undefined otherwise. */
export const townReadyForecast = (tile: Tile, me: string, nowMs: number): ForecastInput["towns"][number] | undefined => {
  const town = tile.town;
  if (!town || tile.ownerId !== me || tile.ownershipState !== "SETTLED" || tile.fogged) return undefined;
  // Only the tier steps the server says are bought (Town to City and up) are forecast: it sends the population
  // each needs. A Settlement carries no such step, so nothing is promised about it.
  const upgrade = town.nextPopulationTierUpgrade;
  if (!upgrade || upgrade.available) return undefined;
  const required = upgrade.requiredPopulation;
  const nextTier = displayTownPopulationTierLabel(upgrade.targetTier);
  // Unfed, recently captured, nearby war or no growth: the town screen says "growth paused", so no time is promised.
  if (isTownGrowthPaused(town, { explainUnfed: true, nowMs })) return undefined;
  const growth = town.populationGrowthPerMinute ?? 0;
  const remaining = required - town.population;
  if (!(growth > 0) || !(remaining > 0)) return undefined;
  return { name: town.name ?? tile.townName ?? `Town ${tile.x}, ${tile.y}`, x: tile.x, y: tile.y, nextTier, readyInMs: (remaining / growth) * 60_000 };
};

/**
 * Time until the pool is full. The server says what the next batch adds (less than a full window of regen
 * when manpower was spent after sitting at the cap), so that figure is used for the first batch and a full
 * window of regen for each one after it. Without the server's figure every batch is assumed full.
 */
export const manpowerFullInMs = (
  state: Pick<ForecastState, "manpower" | "manpowerCap" | "manpowerRegenPerMinute">, nextRefillAt: number, nextBatchAmount: number | undefined, nowMs: number
): number | undefined => {
  if (nextBatchAmount === undefined) return msUntilManpowerFull(state.manpower, state.manpowerCap, state.manpowerRegenPerMinute, nextRefillAt, nowMs);
  const room = state.manpowerCap - state.manpower;
  if (room <= 0) return 0;
  const untilBatch = Math.max(0, nextRefillAt - nowMs);
  if (nextBatchAmount >= room) return untilBatch;
  const perRefill = state.manpowerRegenPerMinute * (MANPOWER_REFILL_WINDOW_MS / 60_000);
  if (!(perRefill > 0)) return undefined;
  return untilBatch + Math.ceil((room - nextBatchAmount) / perRefill) * MANPOWER_REFILL_WINDOW_MS;
};

/** `towns` is the player's town tiles (the HUD keeps that list; passing it avoids a scan of every tile). */
export const forecastInputForState = (state: ForecastState, towns: Iterable<Tile>, nowMs: number): ForecastInput => {
  // The busy count is not read here, so the tile scan that refines it is skipped.
  const development = deriveDevelopmentPanelData(state.tiles, state.me, state.settleProgressByTile, state.developmentQueue, state.activeDevelopmentProcessCount, state.developmentProcessLimit);
  const nextRefillAt = nextManpowerRefillForPlayer(state.me, nowMs);
  const batch = freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, nowMs);
  const townRows: ForecastInput["towns"][number][] = [];
  for (const tile of towns) {
    const row = townReadyForecast(tile, state.me, nowMs);
    if (row) townRows.push(row);
  }
  return {
    flags: activeFlagsForForecast(state.tiles.values(), state.me),
    attacks: ownAttacksUnderway(state, nowMs),
    active: development.activeSlots.map((slot) => ({ label: slot.label, x: slot.x, y: slot.y, remainingMs: slot.remainingMs, ...(slot.paused ? { paused: true } : {}) })),
    // Only the first DEV_QUEUE_SERVER_CAP entries are held by the server; the rest wait in this browser.
    queued: Math.min(development.queue.length, DEV_QUEUE_SERVER_CAP),
    planned: Math.max(0, development.queue.length - DEV_QUEUE_SERVER_CAP),
    expansions: {
      total: state.waypoint.length,
      paused: state.waypoint.filter((waypoint) => Boolean(waypoint.pausedForManpower)).length,
      held: state.waypoint.filter((waypoint) => !waypoint.pausedForManpower && Boolean(waypoint.pausedForAttack || waypoint.pausedForPrice || waypoint.blockedReason || waypoint.stalledKey)).length
    },
    manpower: {
      current: state.manpower,
      cap: state.manpowerCap,
      fullInMs: nextRefillAt === undefined ? undefined : manpowerFullInMs(state, nextRefillAt, batch, nowMs),
      nextBatchInMs: nextRefillAt === undefined ? undefined : Math.max(0, nextRefillAt - nowMs),
      nextBatchGain: batch === undefined ? undefined : nextBatchGain(state.manpower, state.manpowerCap, batch)
    },
    towns: townRows,
    manifestInMs: manifestAffordableInMs(state),
    holds: state.seasonVictory
      .filter((objective) => objective.conditionMet && typeof objective.holdRemainingSeconds === "number" && objective.holdRemainingSeconds > 0)
      .map((objective) => ({ pathName: objective.name, holderName: objective.leaderName || "A rival", mine: objective.leaderPlayerId === state.me, remainingMs: (objective.holdRemainingSeconds ?? 0) * 1000 })),
    truces: state.activeTruces.filter((truce) => truce.endsAt > nowMs).map((truce) => ({ name: truce.otherPlayerName, endsInMs: truce.endsAt - nowMs }))
  };
};
