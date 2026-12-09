// Drones a restart docked mid-flight get their charges back once, before anything else reads the
// ledger (scout-drone-charge-ledger.ts refundDockedFlights). Counted for /metrics and logged.

/** Process-wide, read by the Prometheus output (metrics-prometheus.ts). */
export const createScoutDockedRefundCounters = () => {
  let players = 0;
  let charges = 0;
  return {
    add: (refunds: ReadonlyArray<{ readonly charges: number }>): void => {
      players += refunds.length;
      for (const refund of refunds) charges += refund.charges;
    },
    snapshot: (): { readonly players: number; readonly charges: number } => ({ players, charges })
  };
};
export type ScoutDockedRefundCounters = ReturnType<typeof createScoutDockedRefundCounters>;
export const scoutDockedRefundCounters = createScoutDockedRefundCounters();

/** Monotonic, so a runtime rebuild (season rollover) is harmless. */
export const renderScoutDockedRefundPrometheusLines = (counters: ScoutDockedRefundCounters = scoutDockedRefundCounters): string[] => {
  const { players, charges } = counters.snapshot();
  return [
    "# TYPE sim_scout_docked_flight_refunds_total counter",
    `sim_scout_docked_flight_refunds_total ${players}`,
    "# TYPE sim_scout_docked_flight_refund_charges_total counter",
    `sim_scout_docked_flight_refund_charges_total ${charges}`
  ];
};

export type ScoutDockedRefundGateDeps = {
  readonly refundDockedFlights: (flying: (playerId: string) => boolean, nowMs: number) => ReadonlyArray<{ readonly playerId: string; readonly charges: number }>;
  readonly flying: (playerId: string) => boolean;
  readonly now: () => number;
  /** Resends the player's SCOUT_DRONE state, so the new count reaches a connected client. */
  readonly sendTo: (playerId: string) => void;
  readonly counters?: ScoutDockedRefundCounters;
};

/**
 * A restart docks every drone in the air: their charges come back once, before anything reads the
 * ledger (the first tick, Explore or resend after boot), and each refunded player is sent the new count.
 */
export const createScoutDockedRefundGate = (deps: ScoutDockedRefundGateDeps) => {
  let checked = false;
  let refundedPlayers = 0;
  return {
    ensure: (): void => {
      if (checked) return;
      checked = true;
      const refunds = deps.refundDockedFlights(deps.flying, deps.now());
      refundedPlayers += refunds.length;
      (deps.counters ?? scoutDockedRefundCounters).add(refunds);
      for (const { playerId } of refunds) deps.sendTo(playerId);
    },
    /** Players this runtime refunded (the gauge's dockedFlightRefunds). */
    refundedPlayers: (): number => refundedPlayers
  };
};
