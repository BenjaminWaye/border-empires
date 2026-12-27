import { musterFlagCap, type MusterState } from "@border-empires/shared";

// Playtest Run 7 (PR 6): a flag whose march stopped short (MusterState.marchStopped) or that finished its orders
// (MusterState.awaitingOrders) has nothing to spend on until the player gives it new orders, yet it kept refilling
// from the pool to its cap -- a stopped flag drained the pool for nothing. tickMuster now pauses its fill: no draw,
// ratePerMin 0 (so the client's fill prediction and the pool-drain readouts stop too), and it takes no share of the
// player's muster throughput. What it already holds stays staged; new orders (SET_MUSTER clears both marks) resume it.
// Human flags only (`isAi === false`, like isHumanFlagOwner): an AI planner gives its flags new orders on its own and
// budgets its staging around the refill, so its flags keep filling as before.

// Standing regiments (owner 2026-12-23, "Regiments only"): while REGIMENTS_ENABLED is on, a human's flags hold only
// what regiments bring them (and refunds/commits already on the flag) -- they never refill from the pool. AI flags
// still fill, on top of the regiments their planner sends them (ai/ai-regiment-send-planner.ts).

/** True when tickMuster should not refill this flag from the pool. */
export const isMusterFillPaused = (
  muster: Pick<MusterState, "marchStopped" | "awaitingOrders">,
  owner: { isAi?: boolean | undefined },
  regimentsOnly = false
): boolean => owner.isAi === false && (regimentsOnly || muster.marchStopped !== undefined || muster.awaitingOrders !== undefined);

/**
 * How much a flag can stage. A human's flag has no cap while regiments are on (owner 2026-12-23: "there is no
 * capacity to a flag when we have regiments"): it holds what regiments bring, so its orders never skip a target as
 * too big for it -- it waits for more regiments instead. AI flags, and every flag with regiments off, keep
 * musterFlagCap. Client side: ownFlagCap (client-regiments-flag-note.ts).
 */
export const musterFlagCapFor = (manpowerCap: number, capLevel: number | undefined, owner: { isAi?: boolean | undefined }, regimentsOnly = false): number =>
  owner.isAi === false && regimentsOnly ? Number.MAX_SAFE_INTEGER : musterFlagCap(manpowerCap, capLevel);

// Fixed-size process counter for the paused-fill skip, appended to /metrics by metrics-prometheus.ts (same pattern
// as muster-march-metrics.ts): one count per paused flag per accrual pass, so a pause that never fires (or fires for
// every flag) shows without a log dive. Monotonic, so a runtime rebuild is harmless.
let fillPausedTotal = 0;

export const incrementMusterFillPaused = (): void => {
  fillPausedTotal += 1;
};

export const musterFillPausedCount = (): number => fillPausedTotal;

export const renderMusterFillPausePrometheusLines = (): string[] => [
  "# TYPE sim_muster_fill_paused_total counter",
  `sim_muster_fill_paused_total ${fillPausedTotal}`
];
