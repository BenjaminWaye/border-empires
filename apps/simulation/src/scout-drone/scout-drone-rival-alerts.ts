import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { SCOUT_SIGHTED_ALERT_COOLDOWN_MS, SCOUT_SIGHTED_MESSAGE_TYPE, type ScoutSightedPayload } from "@border-empires/shared";
import type { PersonalImpactEvent } from "../personal-impact-log/personal-impact-log.js";
import type { ScoutSighting } from "./scout-drone-borders.js";

// "Foreign scouts sighted": a House is told when a rival's scout drone crosses its land
// (docs/explore-scout-plan.md §14, owner 2026-12-05). Each House once per flight, where the drone
// first entered its land, and at most once per SCOUT_SIGHTED_ALERT_COOLDOWN_MS per scouting House,
// so repeated flights don't spam it. Every send and every crossing the cooldown keeps quiet is counted.

/** Hard bound on the cooldown map (docs/agents/state-and-persistence-discipline.md); evictions are counted. */
export const SCOUT_SIGHTED_MAX_COOLDOWN_ENTRIES = 20_000;

/** The parts of a flight in the air an alert reads and marks. */
export type ScoutAlertFlight = { readonly playerId: string; readonly commandId: string; readonly alertedRivals: Set<string> };

export type ScoutRivalAlertsDeps = {
  readonly emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  readonly recordPersonalImpact: (event: PersonalImpactEvent) => void;
  /** Called when the cooldown map is full and its oldest entry is dropped. */
  readonly onEviction: () => void;
};

export type ScoutRivalAlertsGauge = {
  alertCooldownEntries: number;
  /** SCOUT_SIGHTED alerts sent to a crossed House. */
  alertsSent: number;
  /** Crossings the hourly cooldown kept quiet (the House was told about this scout within the hour). */
  alertsCooldownSuppressed: number;
};

export const createScoutRivalAlerts = (deps: ScoutRivalAlertsDeps) => {
  const lastAlertAt = new Map<string, number>();
  let alertsSent = 0;
  let alertsCooldownSuppressed = 0;

  const alert = (flight: ScoutAlertFlight, sighting: ScoutSighting, nowMs: number): void => {
    if (flight.alertedRivals.has(sighting.rivalId)) return;
    flight.alertedRivals.add(sighting.rivalId);
    const cooldownKey = `${sighting.rivalId}|${flight.playerId}`;
    const last = lastAlertAt.get(cooldownKey);
    if (last !== undefined && nowMs - last < SCOUT_SIGHTED_ALERT_COOLDOWN_MS) {
      alertsCooldownSuppressed += 1;
      return;
    }
    if (!lastAlertAt.has(cooldownKey) && lastAlertAt.size >= SCOUT_SIGHTED_MAX_COOLDOWN_ENTRIES) {
      const oldest = lastAlertAt.keys().next().value;
      if (oldest !== undefined) lastAlertAt.delete(oldest);
      deps.onEviction();
    }
    lastAlertAt.delete(cooldownKey);
    lastAlertAt.set(cooldownKey, nowMs);
    const { rivalId, x, y } = sighting;
    const payload: ScoutSightedPayload = { type: SCOUT_SIGHTED_MESSAGE_TYPE, scoutPlayerId: flight.playerId, x, y };
    deps.emitPlayerMessage({ commandId: `scout-sighted:${flight.commandId}`, playerId: rivalId }, payload);
    deps.recordPersonalImpact({ kind: "SCOUT_SIGHTED", id: `scout-sighted:${flight.commandId}`, playerId: rivalId, occurredAt: nowMs, x, y, scoutPlayerId: flight.playerId });
    alertsSent += 1;
  };

  return {
    alert,
    /** Drops cooldowns that have run out. */
    prune: (nowMs: number): void => {
      for (const [key, at] of lastAlertAt) if (nowMs - at >= SCOUT_SIGHTED_ALERT_COOLDOWN_MS) lastAlertAt.delete(key);
    },
    gauge: (): ScoutRivalAlertsGauge => ({ alertCooldownEntries: lastAlertAt.size, alertsSent, alertsCooldownSuppressed })
  };
};
