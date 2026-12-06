// Owner 2026-12-06: growing a town into a City does a lot, but should feel like it, with celebratory music and confetti.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONFETTI_PIECE_COUNT, confettiLifetimeMs } from "../client-tech-unlock-fx/client-tech-unlock-fx.js";
import type { Tile } from "../client-types.js";
import { TOWN_GROWTH_TRANSITION_MS } from "./client-town-tier-upgrade-fx.js";
import { CITY_CELEBRATION_COOLDOWN_MS, CITY_CONFETTI_DELAY_MS, CITY_CONFETTI, celebrateTownTierUpgrades, resetTownTierCelebrationCooldown } from "./client-town-tier-celebration.js";
import { emitTownTierUpgrades } from "./client-town-tier-upgrade-detect.js";
import { createInitialTownTierUpgradeFxState } from "./client-town-tier-upgrade-fx.js";

const effects = (nowMs = 0, reducedMotion = false) => ({ confetti: vi.fn(), fanfare: vi.fn(), reducedMotion: () => reducedMotion, nowMs: () => nowMs, later: (run: () => void) => run() });

describe("City upgrade celebration", () => {
  beforeEach(() => resetTownTierCelebrationCooldown());

  it("throws confetti and plays a fanfare for City and beyond", () => {
    for (const tier of ["CITY", "GREAT_CITY", "METROPOLIS"] as const) {
      resetTownTierCelebrationCooldown();
      const fx = effects();
      expect(celebrateTownTierUpgrades([tier], fx)).toBe(true);
      expect(fx.confetti).toHaveBeenCalledWith(CITY_CONFETTI);
      expect(fx.fanfare).toHaveBeenCalledTimes(1);
    }
  });

  it("stays quiet when a Settlement becomes a Town", () => {
    const fx = effects();
    expect(celebrateTownTierUpgrades(["TOWN"], fx)).toBe(false);
    expect(fx.confetti).not.toHaveBeenCalled();
    expect(fx.fanfare).not.toHaveBeenCalled();
  });

  it("is a bigger burst than a Manifest unlock, and no piece outlives its overlay", () => {
    expect(CITY_CONFETTI.pieces).toBeGreaterThan(CONFETTI_PIECE_COUNT);
    // Slowest piece: the full fall plus 500 ms jitter, starting up to 150 ms late.
    expect(confettiLifetimeMs(CITY_CONFETTI.fallMs!)).toBeGreaterThan(CITY_CONFETTI.fallMs! + 500 + 150);
  });

  it("celebrates once when towns reach City in back-to-back updates", () => {
    const first = effects(1_000);
    expect(celebrateTownTierUpgrades(["CITY"], first)).toBe(true);
    const soon = effects(1_000 + 200);
    expect(celebrateTownTierUpgrades(["CITY"], soon)).toBe(false);
    expect(soon.fanfare).not.toHaveBeenCalled();
    expect(celebrateTownTierUpgrades(["CITY"], effects(1_000 + CITY_CELEBRATION_COOLDOWN_MS))).toBe(true);
  });

  it("starts the fanfare with the transformation and bursts the confetti as the last building stands", () => {
    const pending: Array<{ run: () => void; delayMs: number }> = [];
    const fx = { ...effects(), later: (run: () => void, delayMs: number) => void pending.push({ run, delayMs }) };
    celebrateTownTierUpgrades(["CITY"], fx);
    expect(fx.fanfare).toHaveBeenCalledTimes(1);
    expect(fx.confetti).not.toHaveBeenCalled();
    expect(pending).toHaveLength(1);
    expect(CITY_CONFETTI_DELAY_MS).toBe(TOWN_GROWTH_TRANSITION_MS);
    expect(pending[0]!.delayMs).toBe(TOWN_GROWTH_TRANSITION_MS);
    pending[0]!.run();
    expect(fx.confetti).toHaveBeenCalledWith(CITY_CONFETTI);
  });

  it("plays the fanfare but skips the confetti for reduced motion", () => {
    const fx = effects(0, true);
    expect(celebrateTownTierUpgrades(["CITY"], fx)).toBe(true);
    expect(fx.confetti).not.toHaveBeenCalled();
    expect(fx.fanfare).toHaveBeenCalledTimes(1);
  });

  const town = (x: number, tier: "TOWN" | "CITY", ownerId = "me"): Tile =>
    ({ x, y: 0, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { name: `T${x}`, type: "MARKET", population: 1, populationTier: tier } }) as unknown as Tile;

  const run = (before: Tile[], after: Tile[]) => {
    const tiles = new Map(after.map((t) => [`${t.x},0`, t]));
    const celebrate = vi.fn();
    emitTownTierUpgrades({
      state: { me: "me", tiles, ...createInitialTownTierUpgradeFxState() },
      tileUpdates: after.map((t) => ({ x: t.x, y: 0 })),
      previousTileByKey: new Map(before.map((t) => [`${t.x},0`, t])),
      keyFor: (x, y) => `${x},${y}`,
      nowMs: 1,
      pushFeed: () => undefined,
      celebrate
    });
    return celebrate;
  };

  it("celebrates once per update, even when two of your towns grow at once", () => {
    const celebrate = run([town(1, "TOWN"), town(2, "TOWN")], [town(1, "CITY"), town(2, "CITY")]);
    expect(celebrate).toHaveBeenCalledTimes(1);
    expect(celebrate).toHaveBeenCalledWith(["CITY", "CITY"]);
  });

  it("does not celebrate a rival's town or a town that did not grow", () => {
    expect(run([town(1, "TOWN", "rival")], [town(1, "CITY", "rival")])).not.toHaveBeenCalled();
    expect(run([town(1, "CITY")], [town(1, "CITY")])).not.toHaveBeenCalled();
  });
});
