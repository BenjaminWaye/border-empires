// Owner, 2026-11-29: a bond stored before every treaty had a liege gets one
// once, at boot, by size when the season board can be read, and keeps it.
import { describe, expect, it, vi } from "vitest";

import type { SeasonSizes } from "../ai-diplomacy-stance/ai-alliance-bloc.js";
import type { SocialFealtyLookup } from "../social-state/social-state-types.js";
import { settleLegacyLiegesAtBoot } from "./settle-legacy-lieges-at-boot.js";

const setup = (boards: Array<SeasonSizes | undefined>) => {
  const lookups: SocialFealtyLookup[] = [];
  const socialState = { settleLegacyLieges: vi.fn((lookup: SocialFealtyLookup) => (lookups.push(lookup), { alliances: 1, requests: 0 })) };
  const leaderboard = vi.fn(async () => boards.shift());
  const recordGatewayEvent = vi.fn();
  const scheduled: Array<() => void> = [];
  const run = settleLegacyLiegesAtBoot({ socialState, leaderboard, recordGatewayEvent, schedule: (fn) => scheduled.push(fn), maxAttempts: 3 });
  return { run, socialState, lookups, leaderboard, recordGatewayEvent, scheduled };
};

describe("settleLegacyLiegesAtBoot", () => {
  it("settles once by size as soon as the board is readable, and logs the counts", async () => {
    const { run, socialState, lookups, recordGatewayEvent } = setup([{ tiles: [{ id: "a", tiles: 10 }, { id: "b", tiles: 90 }] }]);
    await run;
    expect(socialState.settleLegacyLieges).toHaveBeenCalledOnce();
    expect(lookups[0]?.("a", "b")).toEqual({ liegePlayerId: "b" });
    expect(recordGatewayEvent).toHaveBeenCalledWith("info", "gateway_legacy_lieges_settled", { alliances: 1, requests: 0, bySize: true, attempts: 1 });
  });

  it("waits for the board, then settles on the id tie-break if it never comes", async () => {
    const { run, socialState, scheduled, lookups, recordGatewayEvent } = setup([undefined, undefined, undefined]);
    await vi.waitFor(() => expect(scheduled).toHaveLength(1));
    expect(socialState.settleLegacyLieges).not.toHaveBeenCalled();
    scheduled.shift()!();
    await vi.waitFor(() => expect(scheduled).toHaveLength(1));
    scheduled.shift()!();
    await run;
    expect(socialState.settleLegacyLieges).toHaveBeenCalledOnce();
    expect(lookups[0]?.("b", "a")).toEqual({ liegePlayerId: "a" });
    expect(recordGatewayEvent).toHaveBeenCalledWith("warn", "gateway_legacy_lieges_settled", expect.objectContaining({ bySize: false, attempts: 3 }));
  });

  it("then resyncs every bond to the simulation, which attaches each bond's liege", async () => {
    const socialState = { settleLegacyLieges: vi.fn(() => ({ alliances: 0, requests: 0 })), alliancePairs: () => [["a", "b"], ["c", "d"]] as Array<[string, string]> };
    const syncAlliance = vi.fn(async (input: { playerId: string }) => input.playerId === "a");
    const recordGatewayEvent = vi.fn();
    await settleLegacyLiegesAtBoot({ socialState, leaderboard: async () => ({ tiles: [] }), recordGatewayEvent, syncAlliance });
    expect(syncAlliance.mock.calls.map(([input]) => input)).toEqual([
      { playerId: "a", targetPlayerId: "b", allied: true },
      { playerId: "c", targetPlayerId: "d", allied: true }
    ]);
    expect(recordGatewayEvent).toHaveBeenCalledWith("warn", "gateway_alliance_lieges_synced", { synced: 1, failed: 1 });
  });
});
