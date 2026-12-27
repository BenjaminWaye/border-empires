import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";

import { RuntimeReplayCache } from "./runtime-replay-cache.js";
import {
  isReplayTrackedCommandId,
  SERVER_GENERATED_COMMAND_ID_PREFIXES
} from "./command-event-lifecycle.js";

const deltaEvent = (commandId: string): SimulationEvent => ({
  eventType: "TILE_DELTA_BATCH",
  commandId,
  playerId: "player-1",
  tileDeltas: []
});

describe("isReplayTrackedCommandId", () => {
  it("does not accumulate resource agreement lifecycle events in command replay state", () => {
    expect(isReplayTrackedCommandId("resource-supply:expired:deal-1")).toBe(false);
  });
  it("tracks client/durable commands (UUIDs and social-prefixed)", () => {
    expect(isReplayTrackedCommandId("00278e11-369b-4760-8f54-f1887b3467c0")).toBe(true);
    expect(isReplayTrackedCommandId("social:ally:p1:p2:00278e11-369b-4760-8f54-f1887b3467c0")).toBe(true);
  });

  it("excludes every known server-generated prefix", () => {
    const samples = {
      "ai-runtime": "ai-runtime-ai-5-5932-1781516873610",
      "system-runtime": "system-runtime-sys-1-2-3",
      "territory-auto:": "territory-auto:frontier-decay:ai-1:batch:123:4",
      "population-growth-tick:": "population-growth-tick:player-1:123",
      "accrual:": "accrual:upkeep:player-1:123",
      "resource-supply:": "resource-supply:expired:deal-1",
      "fort-attrition:": "fort-attrition:player-1:123",
      "income-tick:": "income-tick:player-1:123",
      "muster-spend:": "muster-spend:player-1:123",
      "ops-seed-barbs:": "ops-seed-barbs:1",
      "recovered-build:": "recovered-build:player-1:123",
      "recovered-settle:": "recovered-settle:player-1:123",
      "startup-gross-income-settlement:": "startup-gross-income-settlement:player-1:123",
      "tile-owner-change:": "tile-owner-change:1,2:123",
      "breach:": "breach:10,10:123",
      "auto-fill:": "auto-fill:10,10:123",
      "reach-update:": "reach-update:cmd-1",
      "island-names:": "island-names:player-1",
      "house-charges:": "house-charges:player-1",
      "scout-drone-vision:": "scout-drone-vision:5f0c1d2e-uuid",
      "scout-drone-landed:": "scout-drone-landed:5f0c1d2e-uuid",
      "scout-drone-sped-up:": "scout-drone-sped-up:5f0c1d2e-uuid",
      "scout-drone-turned:": "scout-drone-turned:5f0c1d2e-uuid",
      "scout-drone-rerouted:": "scout-drone-rerouted:5f0c1d2e-uuid",
      "scout-drone:": "scout-drone:player-1",
      "scout-report:": "scout-report:5f0c1d2e-uuid",
      "scout-sighted:": "scout-sighted:5f0c1d2e-uuid",
      // Review 2026-11-21: SCOUT_FINDS (an event per find tick) leaked into the replay cache and every checkpoint.
      "scout-finds:": "scout-finds:5f0c1d2e-uuid",
      "scout-town-refill:": "scout-town-refill:player-1:25,20",
      // Review of PR 3409: every AI launch stayed in the replay cache and each checkpoint.
      "ai-scout:": "ai-scout:ai-7:1798405933308:0",
      "houses-saw-you:": "houses-saw-you:player-1",
      "scout-camp-lead:": "scout-camp-lead:5f0c1d2e-uuid",
      "scout-camp-lead-expire:": "scout-camp-lead-expire:5f0c1d2e-uuid",
      "waystation-vision-expire:": "waystation-vision-expire:14,20:301000",
      "envoy-contact-expire:": "envoy-contact-expire:envoy:ai-3:301000",
      "worldbreaker-shot-expire:": "worldbreaker-shot-expire:50,50:301000",
      "worldbreaker-engine-reveal:": "worldbreaker-engine-reveal:5f0c1d2e-uuid:player-3",
      // Load run 2026-11-23, 60 AI Houses: these four were the whole replay cache (33 MB after 40 minutes).
      // The reach ones wrap their cause's id, which can itself be a client UUID.
      "reach-contested:": "reach-contested:00278e11-369b-4760-8f54-f1887b3467c0",
      "reach-auto-claim:": "reach-auto-claim:tile-owner-change:82,222",
      "muster-tick:": "muster-tick:ai-7:1795440011299",
      "muster-status:": "muster-status:ai-7:12,40:1795440011299"
    } as const;
    // every prefix in the constant must have a sample, and all must be excluded
    for (const prefix of SERVER_GENERATED_COMMAND_ID_PREFIXES) {
      expect(samples[prefix], `missing sample for ${prefix}`).toBeDefined();
    }
    for (const id of Object.values(samples)) {
      expect(isReplayTrackedCommandId(id), `${id} should be excluded`).toBe(false);
    }
  });
});

describe("RuntimeReplayCache.recordEvent gating", () => {
  it("records client command events but skips server-generated ones", () => {
    const cache = new RuntimeReplayCache(4096, 16384);
    cache.recordEvent(deltaEvent("00278e11-369b-4760-8f54-f1887b3467c0"));
    cache.recordEvent(deltaEvent("ai-runtime-ai-5-5932-1"));
    cache.recordEvent(deltaEvent("territory-auto:frontier-decay:ai-1:batch:1:1"));

    expect(cache.recordedEventsByCommandId.has("00278e11-369b-4760-8f54-f1887b3467c0")).toBe(true);
    expect(cache.recordedEventsByCommandId.has("ai-runtime-ai-5-5932-1")).toBe(false);
    expect(cache.recordedEventsByCommandId.size).toBe(1);
    expect(cache.serverEventsSkipped).toBe(2);
  });

  it("still marks cancelled client commands terminal-only even when the COMBAT_CANCELLED commandId is server-generated", () => {
    const cache = new RuntimeReplayCache(4096, 16384);
    const clientCancelled = "11111111-2222-3333-4444-555555555555";
    cache.recordEvent({
      eventType: "COMBAT_CANCELLED",
      commandId: "ai-runtime-ai-1-1-1",
      playerId: "player-1",
      count: 1,
      cancelledCommandIds: [clientCancelled]
    });
    expect(cache.isTerminalOnlyReplayCommand(clientCancelled)).toBe(true);
    // the server-generated COMBAT_CANCELLED itself was not stored
    expect(cache.recordedEventsByCommandId.has("ai-runtime-ai-1-1-1")).toBe(false);
  });

  it("hard-caps the recorded-events map and counts evictions", () => {
    const cache = new RuntimeReplayCache(4096, 16384, 3);
    for (let i = 0; i < 10; i += 1) {
      cache.recordEvent(deltaEvent(`client-uuid-${i}-aaaaaaaa-bbbb-cccc`));
    }
    expect(cache.recordedEventsByCommandId.size).toBe(3);
    expect(cache.recordedHistoryEvicted).toBe(7);
    // oldest evicted, newest retained
    expect(cache.recordedEventsByCommandId.has("client-uuid-0-aaaaaaaa-bbbb-cccc")).toBe(false);
    expect(cache.recordedEventsByCommandId.has("client-uuid-9-aaaaaaaa-bbbb-cccc")).toBe(true);
  });

  it("never records a REACH_BORDER_CHANGED diff, so a duplicate submit can't persist a stale one again", () => {
    const cache = new RuntimeReplayCache(100, 100);
    const commandId = "00278e11-369b-4760-8f54-f1887b3467c0";
    cache.recordEvent(deltaEvent(commandId));
    cache.recordEvent({ eventType: "REACH_BORDER_CHANGED", commandId, playerId: "player-1", changes: [{ tileKey: "1,1", ownerId: null }] });

    expect(cache.recordedEventsByCommandId.get(commandId)?.map((event) => event.eventType)).toEqual(["TILE_DELTA_BATCH"]);
  });
});
