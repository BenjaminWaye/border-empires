import type { SimulationEvent } from "@border-empires/sim-protocol";

export const DEFAULT_MAX_TERMINAL_COMMAND_REPLAY_HISTORY = 4_096;
export const DEFAULT_MAX_PLAYER_SEQ_REPLAY_ENTRIES = 16_384;
// Hard backstop on the per-command recorded-events map. Once server-generated
// commands are excluded (below) this map only holds genuine client commands, so
// this cap is large headroom that should never evict under normal play — it
// exists purely so an unforeseen server prefix can never re-bloat the snapshot.
export const DEFAULT_MAX_RECORDED_COMMAND_HISTORY = 50_000;

// COMMAND_RESOLVED closes a gap found in production: instant commands with no
// combat lock (SET_MUSTER, CLEAR_MUSTER, the structure cancel/remove family)
// only emitted TILE_DELTA_BATCH on success, which isn't terminal here or in
// persistCommandStatus — so 5000+ SET_MUSTER commands stayed QUEUED forever,
// bloating the commands table past retention's reach and getting replayed on
// every restart. See runtime-structure-lifecycle-command-handlers.ts.
export const isTerminalCommandEvent = (event: SimulationEvent): boolean =>
  event.eventType === "COMMAND_REJECTED" ||
  event.eventType === "COMBAT_RESOLVED" ||
  event.eventType === "COMBAT_CANCELLED" ||
  event.eventType === "COMMAND_RESOLVED";

// commandId prefixes for server-generated commands. These are emitted by the
// simulation itself (AI/system planners, territory automation, economy accrual,
// recovery synthetics) and are NEVER re-submitted by a client, so they need no
// idempotency-replay tracking. Recording their events leaked unboundedly into
// `recordedEventsByCommandId` and bloated every checkpoint snapshot (122k entries
// / 37MB observed in prod). Real client/durable commands are UUIDs (optionally a
// `social:` prefix), which can never match these — so this denylist is fail-safe:
// the worst case of a missed prefix is that one prefix keeps leaking (caught by
// DEFAULT_MAX_RECORDED_COMMAND_HISTORY), never a dropped client command.
export const SERVER_GENERATED_COMMAND_ID_PREFIXES = [
  "ai-runtime",
  "system-runtime",
  "territory-auto:",
  "population-growth-tick:",
  "accrual:",
  "resource-supply:",
  "fort-attrition:",
  "muster-spend:",
  "ops-seed-barbs:",
  "recovered-build:",
  "recovered-settle:",
  "startup-gross-income-settlement:",
  "tile-owner-change:",
  "income-tick:",
  "breach:",
  "auto-fill:",
  "reach-update:",
  // ISLAND_NAMES pushes (island-names/island-names-ticker.ts): a full label
  // list per viewer, never client-resubmitted.
  "island-names:",
  // HOUSE_CHARGES pushes (side-tickers/runtime-side-tickers.ts), likewise.
  "house-charges:",
  // Scout drone pushes (scout-drone/scout-drone-runtime.ts): vision batches, landing/turn/speed-up/reroute flights,
  // reports, rival alerts, subscribe pushes and the mid-flight SCOUT_FINDS, none client-resubmitted. SCOUT_FINDS
  // (one id per flight, an event per find tick) leaked here until review 2026-11-21.
  "scout-drone-vision:",
  "scout-drone-landed:",
  "scout-drone-sped-up:",
  "scout-drone-turned:",
  "scout-drone-rerouted:",
  "scout-drone:",
  "scout-report:",
  "scout-sighted:",
  "scout-finds:",
  // A first-seen town's refilled drone charge (scout-drone/scout-drone-town-refill.ts).
  "scout-town-refill:",
  // A launch's camp lead look and its expiry flush (scout-drone/scout-drone-camp-lead.ts).
  "scout-camp-lead:",
  // AI Houses' own launches (scout-drone/ai-scout-flights.ts) and who-has-seen-you pushes (scout-drone/house-sightings.ts).
  "ai-scout:",
  "houses-saw-you:",
  "scout-camp-lead-expire:",
  // Waystation VISION look expiry flush (temporary-reveal-tick/temporary-reveal-tick.ts).
  "waystation-vision-expire:",
  // AI envoy look expiry flush (ai-envoy-reveal/ai-envoy-reveal.ts); the look itself is "system-runtime:ai-envoy:".
  "envoy-contact-expire:",
  // Worldbreaker Shot target look expiry flush (sovereign-siege-engine-strike/worldbreaker-reveal.ts).
  "worldbreaker-shot-expire:",
  // The look every other House gets at the engine that fired (one id per House).
  "worldbreaker-engine-reveal:",
  // Reach-border follow-ups (runtime-reach-border-apply.ts, runtime-reach-contested-flush.ts)
  // and the muster ticker (runtime-muster-tick/). Each wraps the id of whatever caused it, so
  // a client only ever resubmits the inner id, never one of these. With 60 AI Houses they were
  // every entry of the replay cache: 6,642 commands / 33 MB after 40 minutes, and climbing
  // toward the 50,000 cap (docs/load-results/sector-memory-2026-11-23.md).
  "reach-contested:",
  "reach-auto-claim:",
  "muster-tick:",
  "muster-status:"
] as const;

/**
 * True when a commandId belongs to a client/durable command that may be
 * re-submitted and therefore needs replay-cache idempotency tracking. Returns
 * false for server-generated commands (see SERVER_GENERATED_COMMAND_ID_PREFIXES).
 */
export const isReplayTrackedCommandId = (commandId: string): boolean => {
  for (const prefix of SERVER_GENERATED_COMMAND_ID_PREFIXES) {
    if (commandId.startsWith(prefix)) return false;
  }
  return true;
};
