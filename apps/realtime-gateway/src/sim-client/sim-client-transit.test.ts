import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { startSimulationEventStream } from "./sim-client.js";

const accepted = (transit: Record<string, number>): unknown => {
  const stream = Object.assign(new EventEmitter(), { cancel: () => undefined });
  const seen: unknown[] = [];
  startSimulationEventStream(() => stream, (event) => void seen.push(event), { onDisconnect: () => undefined });
  stream.emit("data", {
    event_type: "COMMAND_ACCEPTED", command_id: "c1", player_id: "player-1", action_type: "ATTACK",
    origin_x: 10, origin_y: 10, target_x: 10, target_y: 11, resolves_at: 20_000, ...transit
  });
  return seen[0];
};

describe("an accepted attack's march", () => {
  // proto3 sends an unset field as 0: read as an arrival time, it put every battle at its end as it began.
  it("is absent when the wire says 0", () => {
    expect(accepted({ transit_ends_at: 0, muster_origin_x: 0, muster_origin_y: 0 })).not.toHaveProperty("transitEndsAt");
  });

  it("is passed on when there is one", () => {
    expect(accepted({ transit_ends_at: 5_000, muster_origin_x: 8, muster_origin_y: 10 })).toMatchObject({ transitEndsAt: 5_000, musterOriginX: 8, musterOriginY: 10 });
  });
});
