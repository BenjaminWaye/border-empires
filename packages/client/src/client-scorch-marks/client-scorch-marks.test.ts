import { describe, expect, it, vi } from "vitest";
import { MAX_SCORCH_MARKS, SCORCH_MARK_LIFETIME_MS } from "@border-empires/shared";
import { SCORCH_MARK_FADE_MS, applyScorchMarks, backfillScorchMarks, createInitialScorchMarkState, liveScorchMarks, scorchMarkHash, scorchMarkStrength } from "./client-scorch-marks.js";

const NOW = 10 * SCORCH_MARK_LIFETIME_MS;
const mark = (x: number, y: number, occurredAt: number, source = "bombard") => ({ x, y, occurredAt, source });

describe("client scorch marks", () => {
  it("keeps one mark per tile, the newest burn winning", () => {
    const state = createInitialScorchMarkState();
    expect(applyScorchMarks(state, [mark(1, 2, NOW - 5000)], NOW)).toBe(true);
    expect(applyScorchMarks(state, [mark(1, 2, NOW - 9000)], NOW)).toBe(false);
    expect(applyScorchMarks(state, [mark(1, 2, NOW - 1000, "siege_engine")], NOW)).toBe(true);
    expect([...liveScorchMarks(state, NOW)]).toEqual([{ x: 1, y: 2, occurredAt: NOW - 1000, source: "siege_engine" }]);
  });

  it("ignores malformed and already-expired marks, and drops marks once 24 h pass", () => {
    const state = createInitialScorchMarkState();
    applyScorchMarks(state, [{ x: "a" }, null, mark(3, 3, NOW - SCORCH_MARK_LIFETIME_MS - 1), mark(4, 4, NOW - 1000)], NOW);
    expect([...liveScorchMarks(state, NOW)].map((m) => m.x)).toEqual([4]);
    expect([...liveScorchMarks(state, NOW - 1000 + SCORCH_MARK_LIFETIME_MS + 1)]).toEqual([]);
    expect(applyScorchMarks(state, "nope", NOW)).toBe(false);
  });

  it("caps the store, evicting the oldest burns", () => {
    const state = createInitialScorchMarkState();
    const marks = Array.from({ length: MAX_SCORCH_MARKS + 5 }, (_, i) => mark(i, 0, NOW - 100_000 + i));
    applyScorchMarks(state, marks, NOW);
    expect(state.scorchMarks.size).toBe(MAX_SCORCH_MARKS);
    expect(state.scorchMarks.has("0,0")).toBe(false);
    expect(state.scorchMarks.has(`${MAX_SCORCH_MARKS + 4},0`)).toBe(true);
  });

  it("stays at full strength, then weathers away over its last hours", () => {
    expect(scorchMarkStrength({ occurredAt: NOW }, NOW + 60_000)).toBe(1);
    const halfway = NOW + SCORCH_MARK_LIFETIME_MS - SCORCH_MARK_FADE_MS / 2;
    expect(scorchMarkStrength({ occurredAt: NOW }, halfway)).toBeCloseTo(0.5);
    expect(scorchMarkStrength({ occurredAt: NOW }, NOW + SCORCH_MARK_LIFETIME_MS)).toBe(0);
  });

  it("keeps a Worldbreaker crater for the season at full strength, and never evicts it", () => {
    const state = createInitialScorchMarkState();
    const old = NOW - SCORCH_MARK_LIFETIME_MS * 5;
    applyScorchMarks(state, [mark(9, 9, old, "crater")], NOW);
    expect([...liveScorchMarks(state, NOW)].map((m) => m.source)).toEqual(["crater"]);
    expect(scorchMarkStrength({ occurredAt: old, source: "crater" }, NOW)).toBe(1);
    applyScorchMarks(state, Array.from({ length: MAX_SCORCH_MARKS + 5 }, (_, i) => mark(i, 0, NOW - 1000 + i)), NOW);
    expect(state.scorchMarks.size).toBe(MAX_SCORCH_MARKS);
    expect(state.scorchMarks.has("9,9")).toBe(true);
  });

  it("keeps a crater when a later burn lands on its tile", () => {
    const state = createInitialScorchMarkState();
    applyScorchMarks(state, [mark(2, 2, NOW - 5000, "crater")], NOW);
    expect(applyScorchMarks(state, [mark(2, 2, NOW - 1000, "bombard")], NOW)).toBe(false);
    expect([...liveScorchMarks(state, NOW)].map((m) => m.source)).toEqual(["crater"]);
  });

  it("hashes each tile to a stable value in [0, 1)", () => {
    expect(scorchMarkHash(5, 7, 1)).toBe(scorchMarkHash(5, 7, 1));
    expect(scorchMarkHash(5, 7, 1)).not.toBe(scorchMarkHash(5, 7, 2));
    for (let i = 0; i < 50; i += 1) {
      const h = scorchMarkHash(i, i * 3, i);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it("backfills from the gateway history route", async () => {
    const state = createInitialScorchMarkState();
    const now = Date.now();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true, marks: [mark(8, 9, now - 1000)] }))) as unknown as typeof fetch;
    await backfillScorchMarks(state, "wss://staging.example.test/ws", fetchImpl);
    expect(String((fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0])).toMatch(/\/world-events\/scorch-marks$/);
    expect(state.scorchMarks.has("8,9")).toBe(true);
  });

  it("survives a failed backfill", async () => {
    const state = createInitialScorchMarkState();
    await backfillScorchMarks(state, "wss://x.test/ws", (async () => { throw new Error("down"); }) as unknown as typeof fetch);
    expect(state.scorchMarks.size).toBe(0);
  });
});
