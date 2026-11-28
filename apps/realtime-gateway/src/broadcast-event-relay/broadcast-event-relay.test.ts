import { describe, expect, it, vi } from "vitest";

import { relaySimulationBroadcastEvent } from "./broadcast-event-relay.js";

const fakeSocket = () => ({ readyState: 1, OPEN: 1, close: vi.fn() });

describe("relaySimulationBroadcastEvent: season rollover", () => {
  // The season-end screen counts down from this notice; without it committed
  // Houses see a bare spinner until their socket closes.
  it("tells every open socket when it will be moved into the new contest", () => {
    vi.useFakeTimers();
    const a = fakeSocket();
    const b = fakeSocket();
    const sent: Array<[unknown, unknown]> = [];
    const counted = vi.fn();

    const handled = relaySimulationBroadcastEvent(
      { eventType: "PLAYER_MESSAGE", commandId: "c1", playerId: "", messageType: "SEASON_ROLLOVER", payload: { type: "SEASON_ROLLOVER" } },
      {
        allSockets: () => [a, b],
        socketGroups: () => [[a], [b]],
        sendToSocket: (socket, payload) => sent.push([socket, payload]),
        preSerializeBroadcast: (payload) => payload,
        recordGatewayEvent: vi.fn(),
        countSeasonRolloverResyncSockets: counted
      }
    );

    expect(handled).toBe(true);
    expect(counted).toHaveBeenCalledWith(2);
    expect(sent.map(([socket]) => socket)).toEqual([a, b]);
    for (const [, payload] of sent) {
      expect(payload).toMatchObject({ type: "SEASON_ROLLOVER_READY" });
      expect((payload as { reconnectInMs: number }).reconnectInMs).toBeGreaterThanOrEqual(0);
    }
    vi.runAllTimers();
    expect(a.close).toHaveBeenCalledOnce();
    expect(b.close).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
