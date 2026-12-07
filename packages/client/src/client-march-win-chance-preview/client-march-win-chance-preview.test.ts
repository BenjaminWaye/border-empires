import { describe, expect, it, vi } from "vitest";
import { createMarchWinChancePreviewPoller, MAX_MARCH_WAY_PREVIEWS, marchPreviewBaseWinChance } from "./client-march-win-chance-preview.js";
import { createInitialState } from "../client-state/client-state.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

describe("march win-chance preview", () => {
  it("requests a march-flagged ATTACK_PREVIEW at most once per refresh window", () => {
    const send = vi.fn(() => true);
    let now = 0;
    const poller = createMarchWinChancePreviewPoller({ x: 0, y: 0 }, { x: 4, y: 0 }, send, () => now);
    poller.poll();
    now = 400;
    poller.poll();
    now = 5_000;
    poller.poll();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith({ type: "ATTACK_PREVIEW", fromX: 0, fromY: 0, toX: 4, toY: 0, march: true, hillsDefense: expect.any(Boolean) });
    // The launch tile a march attacks from isn't known yet, so no river fact is sent.
    expect((send.mock.calls as unknown[][])[0]?.[0]).not.toHaveProperty("riverCrossing");
  });

  it("also requests a preview for each enemy tile on the way, not repeating the target", () => {
    const send = vi.fn(() => true);
    const poller = createMarchWinChancePreviewPoller({ x: 0, y: 0 }, { x: 4, y: 0 }, send, () => 0, () => [{ x: 2, y: 0 }, { x: 4, y: 0 }]);
    poller.poll();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "ATTACK_PREVIEW", fromX: 0, fromY: 0, toX: 2, toY: 0, march: true }));
  });

  // Review of #3213: a long arrow fanned out to a preview per label every 5 s, each a full gateway preview.
  it("previews at most a few tiles on the way, nearest first", () => {
    const send = vi.fn(() => true);
    const way = Array.from({ length: 12 }, (_, i) => ({ x: i + 2, y: 0 }));
    createMarchWinChancePreviewPoller({ x: 0, y: 0 }, { x: 20, y: 0 }, send, () => 0, () => way).poll();
    expect(send).toHaveBeenCalledTimes(1 + MAX_MARCH_WAY_PREVIEWS);
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ toX: 2 + MAX_MARCH_WAY_PREVIEWS }));
  });

  // Review of #3213: a march preview (no river term) for a tile bordering the origin overwrote the tile menu's own
  // preview under the same key. The first hop launches from the origin, so it is previewed as a plain attack.
  it("previews a tile bordering the origin as a plain attack with its terrain terms", () => {
    const send = vi.fn(() => true);
    createMarchWinChancePreviewPoller({ x: 0, y: 0 }, { x: 4, y: 0 }, send, () => 0, () => [{ x: 1, y: 0 }]).poll();
    const firstHop = (send.mock.calls as unknown[][]).map((call) => call[0] as Record<string, unknown>).find((payload) => payload.toX === 1);
    expect(firstHop).not.toHaveProperty("march");
    expect(firstHop).toHaveProperty("riverCrossing");
  });

  it("does not show server odds that have gone stale", () => {
    const state = createInitialState();
    state.attackPreviewCacheByKey.set("0,0->4,0", { fromKey: "0,0", toKey: "4,0", valid: true, winChance: 0.71, receivedAt: 1_000 });
    expect(marchPreviewBaseWinChance(state, { x: 0, y: 0 }, { x: 4, y: 0 }, keyFor, 20_000)).toBe(0.71);
    expect(marchPreviewBaseWinChance(state, { x: 0, y: 0 }, { x: 4, y: 0 }, keyFor, 60_000)).toBeUndefined();
  });

  it("reads the cached server odds for the origin->target pair, ignoring invalid previews", () => {
    const state = createInitialState();
    expect(marchPreviewBaseWinChance(state, { x: 0, y: 0 }, { x: 4, y: 0 }, keyFor)).toBeUndefined();
    state.attackPreviewCacheByKey.set("0,0->4,0", { fromKey: "0,0", toKey: "4,0", valid: true, winChance: 0.71, receivedAt: Date.now() });
    expect(marchPreviewBaseWinChance(state, { x: 0, y: 0 }, { x: 4, y: 0 }, keyFor)).toBe(0.71);
    state.attackPreviewCacheByKey.set("0,0->4,0", { fromKey: "0,0", toKey: "4,0", valid: false, reason: "target not adjacent", receivedAt: Date.now() });
    expect(marchPreviewBaseWinChance(state, { x: 0, y: 0 }, { x: 4, y: 0 }, keyFor)).toBeUndefined();
  });
});
