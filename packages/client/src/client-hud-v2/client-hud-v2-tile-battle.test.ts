// @vitest-environment happy-dom
// Owner 2027-01-01, on a tile of theirs under attack: "every action shown was unrelated to the most important thing
// going on on this tile", and on their own attack: "says nothing about how the battle is going".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyAttackAlertMessage } from "../client-attack-alert-message/client-attack-alert-message.js";
import { incomingAttackProgressView } from "../client-battle-progress/client-battle-progress.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { actionBarHtml } from "./client-hud-v2-action-bar.js";

const NOW = 1_800_000_000_000;
const keyFor = (x: number, y: number): string => `${x},${y}`;
const view = (extra: Partial<TileMenuView>): TileMenuView => ({
  title: "Grassland (3, 4)", subtitle: "Your land", tabs: [], overviewLines: [], buildings: [], crystal: [],
  actions: [{ id: "build_relay_beacon", label: "Build Relay Beacon" }, { id: "settle_land", label: "Garrison" }], ...extra
} as unknown as TileMenuView);

const underAttack = (at: number): TileMenuView => {
  const state = createInitialState();
  state.me = "me";
  const tile = { x: 3, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile;
  applyAttackAlertMessage({
    attackerId: "ai-1", attackerName: "House Brassmoor", x: 3, y: 4, resolvesAt: NOW + 15_000, winChance: 0.9,
    battleCourse: [[200, 50], [195, 20], [190, 0]], factors: [{ label: "Target missing Umbrite Weapons Factory", mult: 2 }]
  }, { state, keyFor, appendFeedEntry: () => undefined });
  vi.setSystemTime(at);
  return view({ progress: incomingAttackProgressView(state, tile, keyFor, (ms) => `${ms / 1000}s`)! });
};

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

describe("a tile with a fight on it", () => {
  it("leads with the fight, its state and its reason; other actions wait behind one button", () => {
    const html = actionBarHtml(underAttack(NOW));
    expect(html).toContain("Under attack");
    expect(html).toContain("You have no Umbrite Weapons Factory");
    expect(html).toContain("Other actions ▸");
    expect(html).not.toContain("Relay Beacon");
    expect(html).not.toContain("Garrison");
    expect(actionBarHtml(underAttack(NOW), "actions")).toContain("Relay Beacon");
  });

  it("plays the defender's own side of the rounds as its own", () => {
    const html = actionBarHtml(underAttack(NOW + 14_000));
    expect(html).toContain(">Losing<");
    expect(html).toMatch(/Yours <b[^>]*>0<\/b>/);
    expect(html).toMatch(/Theirs <b[^>]*>190<\/b>/);
  });

  it("keeps a quiet tile's actions in place", () => {
    const html = actionBarHtml(view({}));
    expect(html).toContain("Relay Beacon");
    expect(html).not.toContain("Other actions");
  });
});
