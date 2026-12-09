import type { DomainPlayer } from "@border-empires/game-domain";
import {
  SCOUT_DRONE_CHARGE_REFILL_MS,
  SCOUT_DRONE_MAX_CHARGES,
  liveScoutChargeSpends,
  scoutChargesAvailable,
  type ScoutDroneCharges
} from "@border-empires/shared";

// Scout drone charges on the server (shared scout-drone-charges.ts): the times
// each player spent a charge, kept on the player record (`scoutChargeSpends`),
// so they are saved with every snapshot and restored on boot (runtime-snapshot-
// sections.ts, runtime-hydration.ts, runtime-state-export.ts). At most
// SCOUT_DRONE_MAX_CHARGES are kept per player; refilled spends are dropped
// whenever the player's charges are read or spent, so nothing ticks.

// A flight lives only in memory, so a restart docks a drone in the air with no report; its charges
// stayed spent (playtest Run 6, pt-worldbuilder: a server update mid-flight, no result, a charge gone).
// The spend times of the flight in the air are kept on the player too (`scoutFlightSpends`, saved with
// it), cleared when it lands, and given back once after boot (refundDockedFlights). Only the times still
// in `scoutChargeSpends` come back: a town found mid-flight already gave one back (scout-drone-town-refill.ts).
type ChargePlayer = Pick<DomainPlayer, "scoutChargeSpends" | "scoutFlightSpends">;

/** A player whose drone a restart docked, and how many charges came back. */
export type DockedFlightRefund = { readonly playerId: string; readonly charges: number };

export type ScoutChargeLedger = {
  readonly available: (playerId: string, nowMs: number) => number;
  readonly spend: (playerId: string, count: number, nowMs: number) => void;
  /** Gives back the `count` most recently spent charges: stops a rival border kept the drone from reaching. */
  readonly refund: (playerId: string, count: number, nowMs: number) => void;
  /** Spends `count` for the drone now in the air, and records them as that flight's. */
  readonly spendFlight: (playerId: string, count: number, nowMs: number) => void;
  /** Gives back `count` of the flight's own charges (stops it will never reach). */
  readonly refundFlight: (playerId: string, count: number, nowMs: number) => void;
  /** The drone landed: its charges were used. */
  readonly flightLanded: (playerId: string) => void;
  /** After a restart: gives back the charges of every flight that was in the air and isn't now. */
  readonly refundDockedFlights: (flying: (playerId: string) => boolean, nowMs: number) => DockedFlightRefund[];
  /** The wire form for a SCOUT_DRONE message: spends still refilling, server clock. */
  readonly wire: (playerId: string, nowMs: number) => ScoutDroneCharges;
};

export const createScoutChargeLedger = (players: () => ReadonlyMap<string, ChargePlayer>): ScoutChargeLedger => {
  const live = (player: ChargePlayer | undefined, nowMs: number): number[] => {
    if (!player?.scoutChargeSpends?.length) return [];
    const kept = liveScoutChargeSpends(player.scoutChargeSpends, nowMs, SCOUT_DRONE_CHARGE_REFILL_MS);
    if (kept.length === 0) delete player.scoutChargeSpends;
    else if (kept.length !== player.scoutChargeSpends.length) player.scoutChargeSpends = kept;
    return kept;
  };
  const wire = (playerId: string, nowMs: number): ScoutDroneCharges => ({
    max: SCOUT_DRONE_MAX_CHARGES,
    refillMs: SCOUT_DRONE_CHARGE_REFILL_MS,
    usedAt: [...live(players().get(playerId), nowMs)]
  });
  const spend = (playerId: string, count: number, nowMs: number): void => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      const next = live(player, nowMs);
      for (let i = 0; i < Math.min(count, SCOUT_DRONE_MAX_CHARGES); i += 1) next.push(nowMs);
      player.scoutChargeSpends = next.slice(-SCOUT_DRONE_MAX_CHARGES);
  };
  const refund = (playerId: string, count: number, nowMs: number): void => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      const kept = live(player, nowMs).slice(0, -count);
      if (kept.length === 0) delete player.scoutChargeSpends;
      else player.scoutChargeSpends = kept;
  };
  const setFlightSpends = (player: ChargePlayer, spends: readonly number[]): void => {
    if (spends.length > 0) player.scoutFlightSpends = spends.slice(-SCOUT_DRONE_MAX_CHARGES);
    else delete player.scoutFlightSpends;
  };
  return {
    available: (playerId, nowMs) => scoutChargesAvailable(wire(playerId, nowMs), nowMs),
    spend,
    refund,
    spendFlight: (playerId, count, nowMs) => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      spend(playerId, count, nowMs);
      const added = Array.from({ length: Math.min(count, SCOUT_DRONE_MAX_CHARGES) }, () => nowMs);
      setFlightSpends(player, [...(player.scoutFlightSpends ?? []), ...added]);
    },
    refundFlight: (playerId, count, nowMs) => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      refund(playerId, count, nowMs);
      setFlightSpends(player, (player.scoutFlightSpends ?? []).slice(0, -count));
    },
    flightLanded: (playerId) => {
      const player = players().get(playerId);
      if (player) delete player.scoutFlightSpends;
    },
    refundDockedFlights: (flying, nowMs) => {
      const refunds: DockedFlightRefund[] = [];
      for (const [playerId, player] of players()) {
        const flightSpends = player.scoutFlightSpends;
        if (!flightSpends?.length || flying(playerId)) continue;
        delete player.scoutFlightSpends;
        // Each of the flight's spend times comes back once, if it is still spent and not yet refilled.
        const kept = [...live(player, nowMs)];
        let charges = 0;
        for (const at of flightSpends) {
          const index = kept.lastIndexOf(at);
          if (index < 0) continue;
          kept.splice(index, 1);
          charges += 1;
        }
        if (charges === 0) continue;
        if (kept.length === 0) delete player.scoutChargeSpends;
        else player.scoutChargeSpends = kept;
        refunds.push({ playerId, charges });
      }
      return refunds;
    },
    wire
  };
};
