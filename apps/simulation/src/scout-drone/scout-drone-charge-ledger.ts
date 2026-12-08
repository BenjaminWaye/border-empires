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
// The charges the flight in the air spent are kept on the player too (`scoutFlightCharges`, saved with
// it), cleared when it lands, and given back on the first tick after boot (refundDockedFlights).
type ChargePlayer = Pick<DomainPlayer, "scoutChargeSpends" | "scoutFlightCharges">;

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
  /** After a restart: gives back the charges of every flight that was in the air and isn't now. Returns how many players. */
  readonly refundDockedFlights: (flying: (playerId: string) => boolean, nowMs: number) => number;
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
  const setFlightCharges = (player: ChargePlayer, count: number): void => {
    if (count > 0) player.scoutFlightCharges = Math.min(count, SCOUT_DRONE_MAX_CHARGES);
    else delete player.scoutFlightCharges;
  };
  return {
    available: (playerId, nowMs) => scoutChargesAvailable(wire(playerId, nowMs), nowMs),
    spend,
    refund,
    spendFlight: (playerId, count, nowMs) => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      spend(playerId, count, nowMs);
      setFlightCharges(player, (player.scoutFlightCharges ?? 0) + count);
    },
    refundFlight: (playerId, count, nowMs) => {
      const player = players().get(playerId);
      if (!player || count <= 0) return;
      refund(playerId, count, nowMs);
      setFlightCharges(player, (player.scoutFlightCharges ?? 0) - count);
    },
    flightLanded: (playerId) => {
      const player = players().get(playerId);
      if (player) delete player.scoutFlightCharges;
    },
    refundDockedFlights: (flying, nowMs) => {
      let docked = 0;
      for (const [playerId, player] of players()) {
        if (!player.scoutFlightCharges || flying(playerId)) continue;
        refund(playerId, player.scoutFlightCharges, nowMs);
        delete player.scoutFlightCharges;
        docked += 1;
      }
      return docked;
    },
    wire
  };
};
