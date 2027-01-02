// Regression (six-player playtest 2027-01-02, pt-techtree): 70 coin on Aether Resonance Core with no Crystal anywhere near,
// and the card in use said only "Need a free CRYSTAL slot".
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { manifestDetailHtml } from "../client-hud-v2/client-hud-v2-manifest.js";
import type { TechInfo, Tile } from "../client-types.js";
import { clientManifestSlotNeeds } from "./client-manifest-slot-needs.js";
import { unseenResources } from "./client-manifest-unseen-resources.js";

const tech = (effects: Record<string, unknown>): TechInfo => ({
  id: "t", name: "Aether Resonance Core", tier: 1, branch: "war", prereqIds: [], description: "", mods: {}, effects, requirements: { gold: 70, resources: {} }
});
const resonance = tech({ unlockObservatory: true, revealResource: "crystal" });
const LINE = "No sign of Crystal near your land yet";

const card = (shown: TechInfo, tiles: Tile[], opts: { crystal?: number; owned?: boolean } = {}): string => {
  const state = createInitialState();
  state.me = "me";
  state.resourceSlots.supply.CRYSTAL = opts.crystal ?? 0;
  for (const tile of [{ x: 10, y: 10, terrain: "LAND", ownerId: "me" } as Tile, ...tiles]) state.tiles.set(`${tile.x},${tile.y}`, tile);
  state.tilesRevision = ++revision;
  return manifestDetailHtml({
    techs: [shown], owned: new Set(opts.owned ? ["t"] : []), selectedId: "t", closedLanes: new Set(), gold: 100, choices: new Set(["t"]), afcTier: 0,
    slotNeedsFor: clientManifestSlotNeeds(state), unseen: unseenResources(state)
  });
};
let revision = 1_000;

describe("a Manifest's card and the resource it needs", () => {
  it("says there is no sign of it before the player pays", () => {
    const html = card(resonance, []);
    expect(html.split(LINE)).toHaveLength(2);
    expect(html.indexOf(LINE)).toBeLessThan(html.indexOf("Commission ·"));
  });

  it("says it of a building's resource too, when another Manifest reveals it", () => {
    expect(card(tech({ unlockObservatory: true }), [])).toContain(LINE);
  });

  it("stays quiet with a clue near, a known deposit, a slot, or once commissioned", () => {
    expect(card(resonance, [{ x: 12, y: 10, terrain: "LAND", prospectSignature: "REFRACTIVE_GROUND" } as Tile])).not.toContain("No sign of");
    expect(card(resonance, [{ x: 40, y: 10, terrain: "LAND", resource: "GEMS" } as Tile])).not.toContain("No sign of");
    expect(card(resonance, [], { crystal: 1 })).not.toContain("No sign of");
    expect(card(resonance, [], { owned: true })).not.toContain("No sign of");
  });

  it("stays quiet on a Manifest that needs no such resource, and about another resource's clue it still speaks", () => {
    expect(card(tech({ unlockHydrogarden: true }), [])).not.toContain("No sign of");
    expect(card(resonance, [{ x: 12, y: 10, terrain: "LAND", prospectSignature: "FERROUS_DUST" } as Tile])).toContain(LINE);
  });
});
