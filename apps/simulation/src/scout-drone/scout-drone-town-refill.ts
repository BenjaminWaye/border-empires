import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { SCOUT_CHARGE_GRANTED_MESSAGE_TYPE, SCOUT_DRONE_MAX_CHARGES, type ScoutChargeGrantedPayload } from "@border-empires/shared";
import { isAiControlledActor } from "../runtime-player-factory.js";
import { isPlanetaryDefenseId } from "./scout-drone-worlds.js";
import type { ScoutChargeLedger } from "./scout-drone-charge-ledger.js";

// Finding a town gives back one scout drone charge (owner decision 2026-11-30, after the first-15-minute
// playtests: the 8 charges ran dry in ~6 minutes, then the player waited hours for the next).
//
// "Found" is the town tile's first sighting this season: the explored-tile memory's 0→1 edge
// (ExploredTilesStore.mark, fed by VisibilityCoverageCache's onFirstSeen), so every coverage-tracked
// reveal counts -- the drone, territory and reach sight, waystation and watchtower looks -- and the
// "paid once" record is the explored memory itself, already saved in every snapshot. A town seen again
// (re-reveal, restart) is already explored and pays nothing; no new persisted state.
//
// Not paid:
// - before the runtime is armed (boot): rebuilding coverage at boot fires the edge for everything in
//   sight before the saved memory is restored, and the worldgen landings happen then too;
// - while the player is landing (a first landing, a redeploy or a recovery landing all hold a pending
//   respawn notice until the AFC is down), so towns in sight at spawn never pay;
// - to AI Houses and barbarians: they never fly scout drones (no EXPLORE planner);
// - for a town another House holds: since the drone flies over rival land (2026-12-05), one flight
//   over a big House would pass many towns and land with more charges than it left with. Unclaimed
//   and Insurgent towns still pay;
// - above SCOUT_DRONE_MAX_CHARGES: the charge is lost, not banked.
// The grant gives back the most recent spend (ScoutChargeLedger.refund), so the next-refill clock
// the player is watching does not move.

export const SCOUT_TOWN_REFILL_OUTCOMES = ["granted", "capped", "already_paid", "landing", "house_town"] as const;
export type ScoutTownRefillOutcome = (typeof SCOUT_TOWN_REFILL_OUTCOMES)[number];

/** Every outcome on a town tile is counted (sim_scout_town_refill_total), the skips included. */
export const createScoutTownRefillCounters = () => {
  const totals = Object.fromEntries(SCOUT_TOWN_REFILL_OUTCOMES.map((outcome) => [outcome, 0])) as Record<ScoutTownRefillOutcome, number>;
  return {
    increment: (outcome: ScoutTownRefillOutcome): void => { totals[outcome] += 1; },
    snapshot: (): Readonly<Record<ScoutTownRefillOutcome, number>> => ({ ...totals })
  };
};
export type ScoutTownRefillCounters = ReturnType<typeof createScoutTownRefillCounters>;
/** The process's counters, read by the Prometheus output (metrics-prometheus.ts). */
export const scoutTownRefillCounters = createScoutTownRefillCounters();

/** Lines for /metrics; monotonic, so surviving a runtime rebuild (season rollover) is harmless. */
export const renderScoutTownRefillPrometheusLines = (counters: ScoutTownRefillCounters = scoutTownRefillCounters): string[] => {
  const totals = counters.snapshot();
  return ["# TYPE sim_scout_town_refill_total counter", ...SCOUT_TOWN_REFILL_OUTCOMES.map((outcome) => `sim_scout_town_refill_total{outcome="${outcome}"} ${totals[outcome]}`)];
};

export type ScoutTownRefillDeps = {
  readonly now: () => number;
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly charges: Pick<ScoutChargeLedger, "available" | "refund" | "wire">;
  readonly emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  /** SCOUT_CHARGE_GRANTED is transient UI: the charges ride on every SCOUT_DRONE resend anyway. */
  readonly isPlayerSubscribed?: (playerId: string) => boolean;
  /** The player's House is landing right now (a pending respawn notice): towns in sight at spawn don't pay. */
  readonly isLanding?: (playerId: string) => boolean;
  readonly counters?: ScoutTownRefillCounters;
};

export type ScoutTownRefill = {
  /** Called once the runtime has booted (the first scout tick): before that, nothing pays. */
  readonly arm: () => void;
  /** A tile entered `playerId`'s coverage; `firstSighting` when it was not explored before this season. */
  readonly onTileSighted: (playerId: string, tileKey: string, firstSighting: boolean) => void;
};

export const createScoutTownRefill = (deps: ScoutTownRefillDeps): ScoutTownRefill => {
  const counters = deps.counters ?? scoutTownRefillCounters;
  let armed = false;
  return {
    arm: () => { armed = true; },
    onTileSighted: (playerId, tileKey, firstSighting) => {
      if (!armed) return;
      // Hot path (every coverage 0→1 edge): the cheap player check comes before the tile lookup.
      const player = deps.players().get(playerId);
      if (!player || isAiControlledActor(playerId, player.isAi)) return;
      const tile = deps.tiles().get(tileKey);
      if (!tile?.town) return;
      if (!firstSighting) return counters.increment("already_paid");
      if (tile.ownerId && !isPlanetaryDefenseId(tile.ownerId)) return counters.increment("house_town");
      if (deps.isLanding?.(playerId)) return counters.increment("landing");
      const now = deps.now();
      if (deps.charges.available(playerId, now) >= SCOUT_DRONE_MAX_CHARGES) return counters.increment("capped");
      deps.charges.refund(playerId, 1, now);
      counters.increment("granted");
      if (!(deps.isPlayerSubscribed?.(playerId) ?? true)) return;
      const payload: ScoutChargeGrantedPayload = { type: SCOUT_CHARGE_GRANTED_MESSAGE_TYPE, reason: "TOWN_FOUND", x: tile.x, y: tile.y, charges: deps.charges.wire(playerId, now) };
      deps.emitPlayerMessage({ commandId: `scout-town-refill:${playerId}:${tileKey}`, playerId }, payload);
    }
  };
};
