import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { connectedEnemyRegionKeys } from "../client-connected-region/client-connected-region.js";
import { aetherPurgeAction } from "../client-tile-action-logic/client-aether-purge-action.js";
import { buildMarchAttackActions } from "../client-march-attack-actions/client-march-attack-actions.js";
import { tileFactsFor } from "../client-hud-v2/client-hud-v2-tile-facts.js";
import { confirmProtectionEnd } from "./client-newcomer-protection-confirm.js";
import { newcomerProtectionReason } from "./client-newcomer-protection.js";

const NOW = 1_000_000;
const HOUR = 3_600_000;
const town = (ownerId: string, until: number, x = 5): Tile =>
  ({ x, y: 5, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN", newcomerProtection: { ownerId, until } } }) as unknown as Tile;
const mapOf = (...tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));

describe("a new House's protection on screen", () => {
  it("says how long the town can't be taken, and nothing once it ran out or changed hands", () => {
    expect(newcomerProtectionReason(town("rival", NOW + 46 * HOUR), NOW)).toBe("New House: can't be taken for 46h");
    expect(newcomerProtectionReason(town("rival", NOW), NOW)).toBeUndefined();
    expect(newcomerProtectionReason({ ...town("rival", NOW + HOUR), ownerId: "other" }, NOW)).toBeUndefined();
  });

  it("offers no Aether Purge on it and says why", () => {
    const ready = { towerInRange: true, ownOrAlly: false, purgeable: true, shielded: false, cooldownMs: 0, formatCooldownShort: String };
    expect(aetherPurgeAction(town("rival", Date.now() + 46 * HOUR), ready)).toMatchObject({ id: "aether_lance", disabled: true, disabledReason: expect.stringContaining("New House: can't be taken for") });
    expect(aetherPurgeAction(town("rival", Date.now() - HOUR), ready).disabled).toBe(false);
  });

  it("offers no march on it and says why", () => {
    const state = { me: "me", activeTruces: [], tiles: new Map(), musterFlagLimit: 3, authEmail: "", bridgeDebugSeasonId: "" } as unknown as Parameters<typeof buildMarchAttackActions>[1];
    expect(buildMarchAttackActions(town("rival", NOW + 2 * HOUR), state, NOW)).toEqual({ rows: [], unavailableReason: "New House: can't be taken for 2h" });
  });

  it("leaves it out of an Attack region, but not the land around it", () => {
    const land = { x: 6, y: 5, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" } as Tile;
    const deps = { keyFor: (x: number, y: number) => `${x},${y}`, wrapX: (x: number) => x, wrapY: (y: number) => y };
    expect(connectedEnemyRegionKeys({ me: "me", tiles: mapOf(town("rival", NOW + HOUR), land) }, land, deps, NOW)).toEqual(["6,5"]);
    expect(connectedEnemyRegionKeys({ me: "me", tiles: mapOf(town("rival", NOW), land) }, land, deps, NOW)).toEqual(["5,5", "6,5"]);
  });

  it("shows its owner the time left on the town", () => {
    expect(tileFactsFor(town("me", NOW + 3 * HOUR), { overviewLines: [] }, "me", NOW)[0]).toEqual({ label: "Can't be taken", value: "3h left", tone: "good" });
  });

  it("asks before an attack on a House ends the player's own protection", () => {
    const tiles = mapOf(town("me", NOW + 3 * HOUR));
    const proceed = vi.fn();
    const show = vi.fn(() => true);
    confirmProtectionEnd({ me: "me", tiles }, ["barbarian-1", undefined], "Attack", proceed, show, NOW);
    expect(show).not.toHaveBeenCalled();
    expect(proceed).toHaveBeenCalledTimes(1);
    confirmProtectionEnd({ me: "me", tiles }, ["rival"], "Attack", proceed, show, NOW);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ title: "End your protection?", onConfirm: proceed }));
    expect(proceed).toHaveBeenCalledTimes(1);
    confirmProtectionEnd({ me: "me", tiles: mapOf(town("me", NOW)) }, ["rival"], "Attack", proceed, show, NOW);
    expect(proceed).toHaveBeenCalledTimes(2);
  });
});
