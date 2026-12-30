import { describe, expect, it } from "vitest";
import type { TileActionDef } from "../client-types.js";
import { buildEffects, buildEffectsHtml } from "./client-hud-v2-build-effects.js";

const beaconSwap = { id: "build_siege_camp", label: "Siege", detail: "Replaces this Relay Beacon. Attack 1.6x, up to 2x." } as TileActionDef;

describe("a building's chips", () => {
  it("say how far a Relay Beacon reaches", () => {
    expect(buildEffects("build_relay_beacon").map((effect) => effect.text)).toContain("Reach +5 tiles");
  });

  it("still warn that a siege engine replaces the beacon standing there", () => {
    expect(buildEffectsHtml(beaconSwap)).toContain("Replaces this Relay Beacon");
  });

  it("cover both deposit buildings", () => {
    expect(buildEffects("build_cultivation_estate")).toHaveLength(1);
    expect(buildEffects("build_reclamation_works")).toHaveLength(2);
  });
});
