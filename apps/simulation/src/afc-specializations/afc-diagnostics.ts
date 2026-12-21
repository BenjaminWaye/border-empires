import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import type { DomainPlayer } from "@border-empires/game-domain";
/** Guard counters are fixed-size process diagnostics, never persisted as history. */
export const afcCampaignGuardCounters = { wardEvictions: 0, callDownsLanded: 0, callDownsRejected: 0, aiCallDownsIssued: 0, aiCallDownScansWithoutSite: 0, aiCallDownSitesWentStale: 0, regainManpowerHolds: 0 };
export function afcCampaignStateGauges(players: Iterable<DomainPlayer>): { wardEntries: number; pendingDeliveries: number } {
  let wardEntries = 0;
  let pendingDeliveries = 0;
  for (const player of players) {
    wardEntries += Object.keys(player.afcCampaign?.fortWardRecharges ?? {}).length;
    if (player.afcRecovery?.pending) pendingDeliveries++;
  }
  return { wardEntries, pendingDeliveries };
}

export function afcRecoverySearchCount(summaries: Iterable<Pick<PlayerRuntimeSummary, "afcRecoverySiteCursor">>): number {
  let count = 0;
  for (const summary of summaries) if (summary.afcRecoverySiteCursor) count++;
  return count;
}

/** AI Houses mid-way through an Orbital Drop Clearance site scan (holding a charge, no site chosen yet). */
export function afcCallDownSearchCount(summaries: Iterable<Pick<PlayerRuntimeSummary, "afcCallDownSiteScan">>): number {
  let count = 0;
  for (const summary of summaries) if (summary.afcCallDownSiteScan) count++;
  return count;
}
