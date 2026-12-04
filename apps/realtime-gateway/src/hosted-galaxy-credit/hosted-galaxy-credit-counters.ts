// Counters for the galaxy credit of open hosted sectors, appended to /metrics
// (http-routes.ts). Every guard counts, so one that never fires, or fires all
// the time, shows up:
// - row_skipped: a stored crowning that no longer parses, left out of the galaxy.
// - stored_unreadable: a credit for a sector whose stored crowning no longer
//   parses, refused so the hosting service keeps trying and alerts.
export const HOSTED_GALAXY_CREDIT_GUARDS = ["row_skipped", "stored_unreadable"] as const;
export type HostedGalaxyCreditGuard = (typeof HOSTED_GALAXY_CREDIT_GUARDS)[number];

export const createHostedGalaxyCreditCounters = () => {
  const totals = Object.fromEntries(HOSTED_GALAXY_CREDIT_GUARDS.map((guard) => [guard, 0])) as Record<HostedGalaxyCreditGuard, number>;
  return {
    increment: (guard: HostedGalaxyCreditGuard): void => {
      totals[guard] += 1;
    },
    snapshot: (): Readonly<Record<HostedGalaxyCreditGuard, number>> => ({ ...totals }),
    /** Starts and ends with a newline, like the other sources /metrics appends. */
    renderPrometheus: (): string =>
      "\n" +
      [
        "# TYPE gateway_hosted_galaxy_credit_guard_total counter",
        ...HOSTED_GALAXY_CREDIT_GUARDS.map((guard) => `gateway_hosted_galaxy_credit_guard_total{guard="${guard}"} ${totals[guard]}`)
      ].join("\n") +
      "\n"
  };
};
export type HostedGalaxyCreditCounters = ReturnType<typeof createHostedGalaxyCreditCounters>;

/** The process's counters, appended to /metrics (http-routes.ts). */
export const hostedGalaxyCreditCounters = createHostedGalaxyCreditCounters();
