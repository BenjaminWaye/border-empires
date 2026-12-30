import { describe, expect, it, vi } from "vitest";
import { applyGlobalStatusUpdate } from "../client-network/client-network-global-status.js";
import { bind, createState, FakeWebSocket } from "../client-network-init-message/client-network-test-harness.js";
import { resetClientForNewSeason } from "../client-season-rollover/client-season-rollover.js";
import { createInitialState } from "../client-state/client-state.js";
import { RANK_DROP_SETTLE_MS, RANK_GAIN_SETTLE_MS, RANK_NOTICE_MS, rankNoticeText } from "./client-rank-notice.js";

const standings = (rank: number, score?: number) => ({
  type: "GLOBAL_STATUS_UPDATE",
  leaderboard: { overall: [{ id: "rival", name: "Rival", rank: 1 }], selfOverall: { id: "me", name: "Me", rank, ...(score === undefined ? {} : { score }) }, byTiles: [], byIncome: [], byTechs: [] }
});

const fixture = () => {
  const state = createInitialState();
  state.me = "me";
  return { state, push: (rank: number, at: number, score?: number) => applyGlobalStatusUpdate(state, standings(rank, score), at), shown: (at: number) => rankNoticeText(state, at) };
};

describe("rank notice", () => {
  it("shows a gained rank once it holds, for a while, once", () => {
    const f = fixture();
    f.push(36, 0);
    f.push(33, 1_000);
    expect(f.shown(1_000 + RANK_GAIN_SETTLE_MS - 1)).toBeUndefined();
    const at = 1_000 + RANK_GAIN_SETTLE_MS;
    expect(f.shown(at)).toBe("#36 → #33");
    expect(f.shown(at + RANK_NOTICE_MS - 1)).toBe("#36 → #33");
    expect(f.shown(at + RANK_NOTICE_MS)).toBeUndefined();
    f.push(33, at + RANK_NOTICE_MS + 5_000);
    expect(f.shown(at + RANK_NOTICE_MS + 60_000)).toBeUndefined();
  });

  it("names the best-placed House it passed", () => {
    const f = fixture();
    const board = (order: string[], at: number) => {
      const overall = order.map((id, i) => ({ id, name: id === "me" ? "Me" : `House ${id}`, rank: i + 1 }));
      applyGlobalStatusUpdate(f.state, { type: "GLOBAL_STATUS_UPDATE", leaderboard: { overall, selfOverall: overall.find((entry) => entry.id === "me"), byTiles: [], byIncome: [], byTechs: [] } }, at);
    };
    board(["Tinmarch", "Umberly", "Gearwick", "me"], 0);
    board(["Tinmarch", "me", "Umberly", "Gearwick"], 1_000);
    expect(f.shown(1_000 + RANK_GAIN_SETTLE_MS)).toBe("#4 → #2 · past Umberly");
    board(["me", "Umberly", "Gearwick", "Tinmarch"], 60_000);
    expect(f.shown(60_000 + RANK_GAIN_SETTLE_MS)).toBe("#2 → #1 · past Tinmarch");
  });

  it("gives one notice for a run of captures", () => {
    const f = fixture();
    [36, 35, 34, 33].forEach((rank, i) => { f.push(rank, i * 5_000); expect(f.shown(i * 5_000)).toBeUndefined(); });
    expect(f.shown(15_000 + RANK_GAIN_SETTLE_MS)).toBe("#36 → #33");
  });

  it("stays quiet on the first standings, on a drop, and while two Houses trade places", () => {
    const f = fixture();
    f.push(36, 0);
    expect(f.shown(100_000)).toBeUndefined();
    f.push(37, 100_000);
    expect(f.shown(120_000)).toBeUndefined();
    f.push(36, 121_000);
    expect(f.shown(140_000)).toBeUndefined();
    f.push(40, 200_000);
    expect(f.shown(200_000 + RANK_DROP_SETTLE_MS)).toBeUndefined();
    f.push(38, 300_000);
    expect(f.shown(300_000 + RANK_GAIN_SETTLE_MS)).toBe("#40 → #38");
  });

  // Regression (fast playtest run 13, pt-warlord): #24 → #26 after a new town and a won war, with no reason given.
  it("says others grew faster when the rank fell and the score did not", () => {
    const dropTo = (score: number): string | undefined => {
      const f = fixture();
      f.push(25, 0, 82);
      f.push(24, 1_000, 85);
      f.shown(1_000 + RANK_GAIN_SETTLE_MS);
      f.push(26, 100_000, score);
      return f.shown(100_000 + RANK_DROP_SETTLE_MS);
    };
    expect(dropTo(88)).toBe("#24 → #26 · others grew faster");
    expect(dropTo(80)).toBe("#24 → #26");
  });

  // Regression (fast playtest run 6, pt-warlord): "#21 → #15" on screen, then #22 on Ranks with nothing said.
  it("corrects a rank it announced once that rank is lost", () => {
    const f = fixture();
    f.push(21, 0);
    f.push(15, 1_000);
    expect(f.shown(1_000 + RANK_GAIN_SETTLE_MS)).toBe("#21 → #15");
    f.push(22, 100_000);
    expect(f.shown(100_000 + RANK_DROP_SETTLE_MS - 1)).toBeUndefined();
    expect(f.shown(100_000 + RANK_DROP_SETTLE_MS)).toBe("#15 → #22");
  });

  it("starts over at a new season", () => {
    const f = fixture();
    f.push(36, 0);
    resetClientForNewSeason(f.state);
    f.push(5, 1_000);
    expect(f.shown(100_000)).toBeUndefined();
  });

  it("starts over when the client signs in again", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    try {
      const state = createState();
      const ws = new FakeWebSocket();
      bind(state, ws);
      const init = { type: "INIT", player: { id: "me", name: "Me" }, config: {} };
      const send = (msg: unknown): void => ws.emit("message", { data: JSON.stringify(msg) });
      send(init);
      send(standings(36));
      vi.advanceTimersByTime(60_000);
      send(init);
      send(standings(20));
      vi.advanceTimersByTime(60_000);
      expect(state.leaderboard.selfOverall.rank).toBe(20);
      expect(rankNoticeText(state, Date.now())).toBeUndefined();
      send(standings(18));
      vi.advanceTimersByTime(60_000);
      expect(rankNoticeText(state, Date.now())).toBe("#20 → #18");
    } finally {
      vi.useRealTimers();
    }
  });
});
