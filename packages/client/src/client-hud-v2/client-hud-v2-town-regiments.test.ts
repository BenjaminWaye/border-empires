import { buildPlaceHtml } from "./client-hud-v2-build-list.js";
import { regimentBuildPlace, TRAIN_REGIMENT_ACTION } from "../client-regiments/client-regiments-build-action.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import type { Tile } from "../client-types.js";
import { townArmyLinkHtml, townRegimentsCardHtml } from "./client-hud-v2-town-regiments.js";

const NOW = 5_000_000;
const town = { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } } as unknown as Tile;
const flag = { x: 14, y: 10, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 60, mode: "HOLD" } } as unknown as Tile;
const state = (manpower = 500) => ({ me: "me", manpower, tiles: new Map<string, Tile>([["10,10", town], ["14,10", flag]]) });

const push = (regiments: RegimentState[], enabled = true) =>
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled, serverNow: NOW, regiments }, NOW);

afterEach(() => resetClientRegiments());

describe("town Regiments card", () => {
  it("is absent until the server says regiments are on", () => {
    expect(townRegimentsCardHtml(state(), town, NOW)).toBe("");
    push([], false);
    expect(townRegimentsCardHtml(state(), town, NOW)).toBe("");
  });

  it("shows the town's capacity and points to Build for training, with no Train button of its own", () => {
    push([]);
    const html = townRegimentsCardHtml(state(), town, NOW);
    expect(html).toContain("REGIMENTS");
    expect(html).toContain("0 of 2");
    expect(html).toContain("Train one in Build ▸ Military");
    expect(html).not.toContain("data-v2-regiment-train");
  });

  // Six-player playtest 2027-01-01: two players looked for their army in the town and found nothing.
  it("leads to the Regiments page from the top of a town where some wait", () => {
    push([{ id: "a", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 60_000 }]);
    expect(townArmyLinkHtml(state(), town, NOW)).toContain("Training · ready in 1m 00s");
    push(["a", "b"].map((id) => ({ id, homeX: 10, homeY: 10, size: 100, status: "STATIONED" as const })));
    expect(townArmyLinkHtml(state(), town)).toContain('data-hud-v2-open="regiments"');
    expect(townArmyLinkHtml(state(), town)).toContain("2 regiments here");
    expect(townArmyLinkHtml({ me: "them" }, town)).toBe("");
  });

  // Owner 2027-01-01: "Nothing happens when I press train in town".
  it("says beside the Train button that the order went, and what trains, full or not", () => {
    vi.useFakeTimers({ now: NOW });
    push([]);
    const row = { id: TRAIN_REGIMENT_ACTION, label: "Regiment", targetKey: "10,10" };
    const html = (disabled?: string): string => buildPlaceHtml({
      buildings: [disabled ? { ...row, disabled: true, disabledReason: disabled } : row], selection: TRAIN_REGIMENT_ACTION, targetKey: "10,10", placeLabel: "Train in town"
    });
    expect(html()).toContain(">Train in town</button>");
    regimentBuildPlace(() => true, TRAIN_REGIMENT_ACTION, "10,10");
    expect(html()).toContain("✓ Ordered");
    vi.setSystemTime(NOW + 5_000);
    push([60_000, 120_000].map((ms, i) => ({ id: `t${i}`, homeX: 10, homeY: 10, size: 100, status: "TRAINING" as const, readyAt: NOW + 5_000 + ms })));
    expect(html()).toContain("· 1 queued");
    expect(html("Town is full · 2 of 2")).toMatch(/Training · ready in .* · 1 queued · Town is full · 2 of 2/);
    vi.useRealTimers();
  });

  it("marks a regiment waiting behind another as Queued", () => {
    push([
      { id: "a", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 60_000 },
      { id: "b", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 120_000 }
    ]);
    const html = townRegimentsCardHtml(state(), town, NOW);
    expect(html).toContain("Training · ready in 1m 00s");
    expect(html).toContain("Queued · ready in 2m 00s");
  });

  it("shows training time left, and a Send button per own flag for a ready regiment", () => {
    push([
      { id: "a", homeX: 10, homeY: 10, size: 100, status: "TRAINING", readyAt: NOW + 30 * 60_000 },
      { id: "b", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }
    ]);
    const html = townRegimentsCardHtml(state(), town, NOW);
    expect(html).toContain("ready in 30m");
    expect(html).toContain('data-v2-regiment-send="b" data-target-key="14,10"');
    // 4 tiles at 2 s a tile, as fast as a flag marches.
    expect(html).toContain(">8s<");
    expect(html).toContain("2 of 2");
  });

  it("on an AFC: holds 6, says when it is inactive, and is absent on someone else's AFC", () => {
    push([]);
    const afc = (ownerId: string, status: "active" | "inactive") => ({ x: 30, y: 30, terrain: "LAND", ownerId, afc: { ownerId, status } }) as unknown as Tile;
    const html = townRegimentsCardHtml(state(), afc("me", "active"), NOW);
    expect(html).toContain("0 of 6");
    expect(townRegimentsCardHtml(state(), afc("me", "inactive"), NOW)).toContain("AFC is inactive");
    expect(townRegimentsCardHtml(state(), afc("rival", "active"), NOW)).toBe("");
  });

  // Playtest 2026-12-26: "nothing heals". A worn regiment now refills at home from the pool.
  it("says a worn regiment waiting here is refilling, and when it is whole", () => {
    push([{ id: "w", homeX: 10, homeY: 10, size: 64, status: "STATIONED" }]);
    const html = townRegimentsCardHtml(state(), town, NOW);
    expect(html).toContain("refilling, full in");
    expect(html).not.toContain("don't heal");
  });
});
