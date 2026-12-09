// Playtest Run 6 (day 6): the Titanium Forge Module was picked for its Fort with no hint that a Fort needs a free
// Titanium slot. The Manifest's card now greys that building and says why while the player lacks the slot.
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { manifestDetailHtml } from "../client-hud-v2/client-hud-v2-manifest.js";
import type { TechInfo } from "../client-types.js";
import { renderManifestDetailHtml } from "./client-manifest-detail-html.js";
import { clientManifestSlotNeeds, manifestSlotNeeds } from "./client-manifest-slot-needs.js";

const forgeModule: TechInfo = {
  id: "masonry",
  name: "Titanium Forge Module",
  tier: 1,
  branch: "war",
  prereqIds: [],
  description: "",
  mods: {},
  effects: { unlockForts: true, revealResource: "titanium" },
  requirements: { gold: 40, resources: {} }
};
const NEED = "Fort: Need a free TITANIUM slot";

const stateWith = (titanium: number, domainEffects?: Record<string, number>) => {
  const state = createInitialState();
  state.me = "me";
  state.resourceSlots.supply.TITANIUM = titanium;
  if (domainEffects) {
    state.domainCatalog = [{ id: "afc-bastion-2", effects: domainEffects } as never];
    state.domainIds = ["afc-bastion-2"];
  }
  return state;
};

const v2Detail = (titanium: number, domainEffects?: Record<string, number>): string =>
  manifestDetailHtml({
    techs: [forgeModule], owned: new Set(), selectedId: "masonry", closedLanes: new Set(), gold: 100, choices: new Set(["masonry"]), afcTier: 0,
    slotNeedsFor: clientManifestSlotNeeds(stateWith(titanium, domainEffects))
  });

describe("Manifest slot needs", () => {
  it("names the slot an unlocked building needs that you lack", () => {
    expect(clientManifestSlotNeeds(stateWith(0))(forgeModule)).toEqual([{ structure: "FORT", text: NEED }]);
  });

  it("is empty with a free slot, or with Fortification Patterns' free Fort slots", () => {
    expect(clientManifestSlotNeeds(stateWith(1))(forgeModule)).toEqual([]);
    expect(clientManifestSlotNeeds(stateWith(0, { fortTitaniumSlotWaiverCount: 3 }))(forgeModule)).toEqual([]);
  });

  it("covers any Manifest whose buildings take slots, not only Forts", () => {
    const observatory = { ...forgeModule, effects: { unlockObservatory: true } };
    expect(manifestSlotNeeds(observatory, () => "Need a free CRYSTAL slot")).toEqual([{ structure: "OBSERVATORY", text: "Aether Tower: Need a free CRYSTAL slot" }]);
  });

  it("greys the Fort chip on the HUD v2 Manifest card and says why", () => {
    const html = v2Detail(0);
    expect(html).toContain(`<span class="v2m-req v2m-req-missing v2m-slot-need">${NEED}</span>`);
    expect(html).toMatch(/class="v2m-chip v2m-chip-info v2m-chip-unmet" data-v2-info-structure="FORT"/);
  });

  it("shows no requirement on the HUD v2 card when the slot is free", () => {
    const html = v2Detail(1);
    expect(html).not.toContain("v2m-slot-need");
    expect(html).not.toContain("v2m-chip-unmet");
  });

  it("shows the requirement on the legacy Manifest detail only while it is unmet", () => {
    const render = (titanium: number, owned: string[] = []): string => renderManifestDetailHtml({
      tech: forgeModule, techCatalog: [forgeModule], ownedTechIds: owned, pendingTechUnlockId: "", isPendingTechUnlock: () => false,
      techPrereqIds: () => [], techNameList: () => "", techTier: () => 1, structureInfoButtonHtml: (type) => type,
      slotNeeds: clientManifestSlotNeeds(stateWith(titanium))(forgeModule)
    });
    expect(render(0)).toContain(NEED);
    expect(render(1)).not.toContain(NEED);
    expect(render(0, ["masonry"])).not.toContain(NEED);
  });
});
