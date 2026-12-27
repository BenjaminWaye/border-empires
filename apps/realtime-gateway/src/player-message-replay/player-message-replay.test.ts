import { describe, expect, it } from "vitest";

import { createPlayerMessageReplay, type ReplayedPlayerMessage } from "./player-message-replay.js";

type FakeSocket = { id: string };

const reach = (revision: number, tileKeys: string[] = ["1,1"]): Record<string, unknown> => ({ type: "REACH_UPDATE", tileKeys, revision });

const createHarness = (maxEntries = 10) => {
  const sizes: number[] = [];
  let evictions = 0;
  const replay = createPlayerMessageReplay<FakeSocket>({
    maxEntries,
    onSizeChange: (n) => sizes.push(n),
    onEvict: () => {
      evictions += 1;
    }
  });
  const sent: Array<{ socket: FakeSocket; payload: ReplayedPlayerMessage }> = [];
  const send = (socket: FakeSocket, payload: ReplayedPlayerMessage): void => {
    sent.push({ socket, payload });
  };
  return { replay, sizes, sent, send, evictions: () => evictions };
};

describe("createPlayerMessageReplay", () => {
  it("replays the latest REACH_UPDATE to a socket that joined after it was relayed", () => {
    const { replay, sent, send } = createHarness();
    const existing = { id: "tab-1" };
    const joining = { id: "tab-2" };
    replay.observe("p1", reach(3), [existing]);
    replay.observe("p1", reach(4, ["1,1", "1,2"]), [existing]);

    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(sent).toEqual([{ socket: joining, payload: reach(4, ["1,1", "1,2"]) }]);
  });

  it("does not resend to a socket that already received the latest push", () => {
    const { replay, sent, send } = createHarness();
    const socket = { id: "tab-1" };
    replay.observe("p1", reach(2), [socket]);

    expect(replay.replayTo("p1", socket, send)).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("replays at most once per socket per push", () => {
    const { replay, sent, send } = createHarness();
    const joining = { id: "tab-2" };
    replay.observe("p1", reach(2), []);

    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(replay.replayTo("p1", joining, send)).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("replays the welcome-back summary to a tab that joined without a fresh subscribe", () => {
    const { replay, sent, send } = createHarness();
    const welcome = { type: "WELCOME_BACK", elapsedMs: 7_200_000, goldEarned: 540, manpowerRefilled: 300, flagsDrawn: 120, incomeCapped: false, at: 10 };
    replay.observe("p1", welcome, [{ id: "tab-1" }]);
    const joining = { id: "tab-2" };
    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(sent).toEqual([{ socket: joining, payload: welcome }]);
  });

  it("does nothing for a player it never saw a REACH_UPDATE for", () => {
    const { replay, sent, send } = createHarness();
    expect(replay.replayTo("p1", { id: "tab-1" }, send)).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("replays the latest ISLAND_NAMES list to a socket that joined after it", () => {
    const { replay, sent, send } = createHarness();
    const existing = { id: "tab-1" };
    const joining = { id: "tab-2" };
    replay.observe("p1", { type: "ISLAND_NAMES", islands: [{ id: "1,1", name: "Old" }] }, [existing]);
    replay.observe("p1", { type: "ISLAND_NAMES", islands: [{ id: "1,1", name: "New" }] }, [existing]);
    replay.observe("p1", { type: "ISLAND_NAMES" }, [existing]);
    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(sent).toEqual([{ socket: joining, payload: { type: "ISLAND_NAMES", islands: [{ id: "1,1", name: "New" }] } }]);
  });

  it("replays the latest LONGEST_ROAD holder, including none, to a socket that joined after it", () => {
    const { replay, sent, send } = createHarness();
    replay.observe("p1", { type: "LONGEST_ROAD", road: { playerId: "p2", playerName: "Rival", tileCount: 9, fromTown: "A", toTown: "B" } }, [{ id: "tab-1" }]);
    replay.observe("p1", { type: "LONGEST_ROAD", road: null }, [{ id: "tab-1" }]);
    replay.observe("p1", { type: "LONGEST_ROAD" }, [{ id: "tab-1" }]);
    expect(replay.replayTo("p1", { id: "tab-2" }, send)).toBe(true);
    expect(sent).toEqual([{ socket: { id: "tab-2" }, payload: { type: "LONGEST_ROAD", road: null } }]);
  });

  it("replays the Houses that saw the player first to a second tab", () => {
    const { replay, sent, send } = createHarness();
    replay.observe("p1", { type: "HOUSES_SAW_YOU", houseIds: ["ai-1"] }, [{ id: "tab-1" }]);
    replay.observe("p1", { type: "HOUSES_SAW_YOU", houseIds: ["ai-1", "h-2"] }, [{ id: "tab-1" }]);
    expect(replay.replayTo("p1", { id: "tab-2" }, send)).toBe(true);
    expect(sent).toEqual([{ socket: { id: "tab-2" }, payload: { type: "HOUSES_SAW_YOU", houseIds: ["ai-1", "h-2"] } }]);
  });

  it("replays the scout drone in the air to a socket that joined after its launch", () => {
    const { replay, sent, send } = createHarness();
    const existing = { id: "tab-1" };
    const joining = { id: "tab-2" };
    const flight = { launchedAt: 1, landsAt: 9, targetX: 5, targetY: 5, steps: [], turnIndex: 0, endReason: "TARGET" };
    replay.observe("p1", { type: "SCOUT_DRONE", flight }, [existing]);
    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(sent).toEqual([{ socket: joining, payload: { type: "SCOUT_DRONE", flight } }]);
  });

  it("replays a landed scout drone as docked, without repeating its report", () => {
    const { replay, sent, send } = createHarness();
    replay.observe("p1", { type: "SCOUT_DRONE", flight: null, report: { towns: 1, targetX: 5, targetY: 5 } }, [{ id: "tab-1" }]);
    replay.replayTo("p1", { id: "tab-2" }, send);
    expect(sent.map((entry) => entry.payload)).toEqual([{ type: "SCOUT_DRONE", flight: null }]);
  });

  // Player report 2026-11-26: the stripped copy also dropped `charges`, so a reconnected tab showed Explore 8 with none left.
  it("keeps a docked drone's charges when it strips an id-less report", () => {
    const { replay, sent, send } = createHarness();
    const charges = { max: 8, refillMs: 1000, usedAt: [1, 2, 3] };
    replay.observe("p1", { type: "SCOUT_DRONE", flight: null, charges, report: { towns: 1, targetX: 5, targetY: 5 } }, [{ id: "tab-1" }]);
    replay.replayTo("p1", { id: "tab-2" }, send);
    expect(sent.map((entry) => entry.payload)).toEqual([{ type: "SCOUT_DRONE", flight: null, charges }]);
  });

  // Player report 2026-11-21: a report that landed into a socket not yet known dead was lost on the reconnect.
  it("replays a landed drone's report when it carries an id (the client shows each id once)", () => {
    const { replay, sent, send } = createHarness();
    const report = { towns: 1, targetX: 5, targetY: 5, id: "explore-1", landedAt: 9 };
    replay.observe("p1", { type: "SCOUT_DRONE", flight: null, report }, [{ id: "tab-1" }]);
    replay.replayTo("p1", { id: "tab-2" }, send);
    expect(sent.map((entry) => entry.payload)).toEqual([{ type: "SCOUT_DRONE", flight: null, report }]);
  });

  it("ignores payloads of other types and malformed replayed ones", () => {
    const { replay } = createHarness();
    replay.observe("p1", { type: "PLAYER_UPDATE", gold: 5 }, []);
    replay.observe("p1", { type: "REACH_UPDATE", revision: 1 }, []);
    replay.observe("p1", { type: "AETHER_SHIELDS" }, []);
    expect(replay.size()).toBe(0);
  });

  it("keeps the latest REACH_UPDATE and AETHER_SHIELDS side by side and replays each one a socket is missing", () => {
    const { replay, sent, send } = createHarness();
    const existing = { id: "tab-1" };
    const joining = { id: "tab-2" };
    const shields = (ownerId: string): Record<string, unknown> => ({ type: "AETHER_SHIELDS", towers: [{ x: 1, y: 2, ownerId }] });
    replay.observe("p1", reach(3), [existing]);
    replay.observe("p1", shields("old"), [existing]);
    replay.observe("p1", shields("enemy"), [existing]);

    expect(replay.size()).toBe(1);
    expect(replay.replayTo("p1", joining, send)).toBe(true);
    expect(sent).toEqual([
      { socket: joining, payload: reach(3) },
      { socket: joining, payload: shields("enemy") }
    ]);
    // A later shields push reached the new tab already: only that one is skipped.
    replay.observe("p1", shields("third"), [existing, joining]);
    expect(replay.replayTo("p1", joining, send)).toBe(false);
  });

  it("drops a player's entry on forget so a later session cannot get a stale border", () => {
    const { replay, sent, send, sizes } = createHarness();
    replay.observe("p1", reach(5), []);
    replay.forget("p1");

    expect(replay.size()).toBe(0);
    expect(sizes).toEqual([1, 0]);
    expect(replay.replayTo("p1", { id: "tab-1" }, send)).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("caps entries, evicting the least-recently-updated player and counting it", () => {
    const { replay, evictions, sizes } = createHarness(2);
    replay.observe("p1", reach(1), []);
    replay.observe("p2", reach(1), []);
    replay.observe("p1", reach(2), []); // p1 refreshed, so p2 is now oldest
    replay.observe("p3", reach(1), []);

    expect(replay.size()).toBe(2);
    expect(evictions()).toBe(1);
    expect(sizes.at(-1)).toBe(2);
    const sent: string[] = [];
    replay.replayTo("p2", { id: "x" }, () => sent.push("p2"));
    replay.replayTo("p1", { id: "x" }, () => sent.push("p1"));
    replay.replayTo("p3", { id: "x" }, () => sent.push("p3"));
    expect(sent).toEqual(["p1", "p3"]);
  });
});
