// Fixed-size process counters for the MARCH auto-fire's wait paths, appended to /metrics by
// metrics-prometheus.ts (same pattern as encirclement-metrics.ts). Every guard or skip path gets a counter, so a
// wait that fires constantly (or never) shows up without a log dive. Monotonic, so a runtime rebuild is harmless.

export type MusterMarchCounterName = "blockedByFight" | "routeBlocked" | "stoppedShort" | "garrisonsHeld";

const counters: Record<MusterMarchCounterName, number> = { blockedByFight: 0, routeBlocked: 0, stoppedShort: 0, garrisonsHeld: 0 };

export const incrementMusterMarchCounter = (name: MusterMarchCounterName, amount = 1): void => {
  counters[name] += amount;
};

export const musterMarchCounter = (name: MusterMarchCounterName): number => counters[name];

const PROMETHEUS_NAMES: Record<MusterMarchCounterName, string> = {
  blockedByFight: "sim_muster_march_blocked_by_fight_total",
  routeBlocked: "sim_muster_march_route_blocked_total",
  stoppedShort: "sim_muster_march_stopped_short_total",
  garrisonsHeld: "sim_muster_march_garrisons_held_total"
};

export const renderMusterMarchPrometheusLines = (): string[] =>
  (Object.keys(PROMETHEUS_NAMES) as MusterMarchCounterName[]).flatMap((name) => [
    `# TYPE ${PROMETHEUS_NAMES[name]} counter`,
    `${PROMETHEUS_NAMES[name]} ${counters[name]}`
  ]);
