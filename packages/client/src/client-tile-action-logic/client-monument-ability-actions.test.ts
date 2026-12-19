import { describe, expect, it } from "vitest";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { monumentAbilityActions } from "./client-monument-ability-actions.js";

const NOW = 1_800_000_000_000;
const key = (x: number, y: number): string => `${x},${y}`;
const engine: Tile = { x: 100, y: 100, terrain: "LAND", ownerId: "me", economicStructure: { type: "SOVEREIGN_SIEGE_ENGINE", ownerId: "me", status: "active" } } as Tile;
const transformer = (x: number, y: number, extra: Record<string, unknown> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "me", economicStructure: { type: "AMBARIC_TRANSFORMER", ownerId: "me", status: "active", ...extra } }) as Tile;
const stateWith = (tiles: Tile[], dormant: string[] = []): ClientState =>
  ({ me: "me", tiles: new Map(tiles.map((t) => [key(t.x, t.y), t])), dormantStructures: dormant.map((k) => ({ key: k, resources: ["CRYSTAL"] })) }) as unknown as ClientState;
const deps = { abilityCooldownRemainingMs: () => 0, formatCooldownShort: (ms: number) => `${Math.round(ms / 3_600_000)}h` };
const shot = (state: ClientState) => monumentAbilityActions(state, engine, deps, NOW)[0];

// Playtest 2026-12-19: the server never sends `powered`, so the shot looked ready without a
// transformer and the only hint was the server's refusal after firing.
describe("monument ability Ambaric power gate", () => {
  it("greys out the Worldbreaker Shot with no Ambaric Transformer nearby, naming it", () => {
    expect(shot(stateWith([engine]))).toMatchObject({ id: "sovereign_siege_engine_strike", disabled: true, disabledReason: "Needs an Ambaric Transformer within 30 tiles" });
  });

  it("is ready with your own active transformer within 30 tiles", () => {
    expect(shot(stateWith([engine, transformer(130, 100)]))).toMatchObject({ disabled: false });
  });

  it("does not count a transformer 31 tiles away, EMP'd, dormant, or not yours", () => {
    expect(shot(stateWith([engine, transformer(131, 100)]))?.disabled).toBe(true);
    expect(shot(stateWith([engine, transformer(110, 100, { disabledUntil: NOW + 60_000 })]))?.disabled).toBe(true);
    expect(shot(stateWith([engine, transformer(110, 100)], ["110,100:economicStructure"]))?.disabled).toBe(true);
    expect(shot(stateWith([engine, transformer(110, 100, { ownerId: "rival" })]))?.disabled).toBe(true);
  });

  it("greys out a dormant monument (the server refuses it), after power", () => {
    expect(shot(stateWith([engine, transformer(110, 100)], ["100,100:economicStructure"]))).toMatchObject({ disabled: true, disabledReason: "Dormant: needs a free CRYSTAL slot" });
    expect(shot(stateWith([engine], ["100,100:economicStructure"]))?.disabledReason).toBe("Needs an Ambaric Transformer within 30 tiles");
  });

  it("puts the cooldown after power", () => {
    const cooling = { ...deps, abilityCooldownRemainingMs: () => 2 * 3_600_000 };
    expect(monumentAbilityActions(stateWith([engine, transformer(110, 100)]), engine, cooling, NOW)[0]).toMatchObject({ disabled: true, disabledReason: "Cooldown 2h" });
  });
});
