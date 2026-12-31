import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abilityGainLine } from "../client-hud-v2/client-hud-v2-manifest-where.js";
import { manifestGainRows } from "../client-manifest-detail/client-manifest-gains.js";
import type { TechInfo } from "../client-types.js";
import { relatedCrystalAbilitiesForTech, renderCrystalAbilityInfoOverlay } from "./client-crystal-ability-info.js";

describe("crystal ability tech previews", () => {
  it("maps tech effects to crystal ability previews", () => {
    const tech: Pick<TechInfo, "effects"> = {
      effects: {
        unlockRevealEmpire: true,
        unlockRevealEmpireStats: true,
        unlockAetherWall: true,
        unlockSabotage: true,
        unlockTerrainShaping: true
      }
    };

    expect(relatedCrystalAbilitiesForTech(tech)).toEqual([
      "reveal_empire",
      "reveal_empire_stats",
      "aether_wall",
      "siphon",
      "create_mountain",
      "remove_mountain"
    ]);
  });

  it("renders a detailed preview overlay for Aether Bridge", () => {
    const html = renderCrystalAbilityInfoOverlay("aether_bridge", {
      formatCooldownShort: (ms) => `${Math.round(ms / 60_000)}m`
    });

    expect(html).toContain("Ability");
    expect(html).toContain("Aether Bridge");
    expect(html).not.toContain(">Cost<");
    expect(html).toContain("8m");
    expect(html).toContain("A coast not shielded by an enemy Aether Tower.");
    expect(html).toContain("up to 10 sea tiles");
    // The shield line above: regression (fix check 2026-12-24): a player bought the tech for landings an enemy tower then blocked.
  });

  it("aims each monument's ability at its own monument", () => {
    const deps = { formatCooldownShort: (ms: number) => `${ms}` };
    expect(renderCrystalAbilityInfoOverlay("aegis_lock", deps)).toContain("25 tiles around your Aegis Dome.");
    expect(renderCrystalAbilityInfoOverlay("astral_dock_launch", deps)).toContain("Your powered Astral Dock.");
  });

  it("maps Signal Fires to the Aether Purge preview", () => {
    const tech: Pick<TechInfo, "effects"> = {
      effects: {
        unlockAetherLance: true
      }
    };

    expect(relatedCrystalAbilitiesForTech(tech)).toEqual(["aether_lance"]);
  });

  it("maps Surveying to Survey Sweep and Beacon Towers to Reveal Empire", () => {
    const surveying: Pick<TechInfo, "effects"> = {
      effects: {
        unlockSurveySweep: true
      }
    };
    const beaconTowers: Pick<TechInfo, "effects"> = {
      effects: {
        unlockRevealEmpire: true
      }
    };

    expect(relatedCrystalAbilitiesForTech(surveying)).toEqual(["survey_sweep"]);
    expect(relatedCrystalAbilitiesForTech(beaconTowers)).toEqual(["reveal_empire"]);
  });

  it("maps late combat and monument techs to their ability previews", () => {
    const tech: Pick<TechInfo, "effects"> = {
      effects: {
        unlockSabotage: true,
        unlockStormfront: true,
        unlockAegisLock: true
      }
    };

    expect(relatedCrystalAbilitiesForTech(tech)).toEqual(["siphon", "stormfront", "aegis_lock"]);
  });

  // Regression (fast playtest run 10, pt-techtree): "Unlocks Siphon" said neither what it takes nor how far it reaches.
  it("says what Siphon takes and how far it reaches in its first sentence, on the Manifest row too", () => {
    const first = abilityGainLine("siphon");
    expect(first).toContain("within 20 tiles");
    expect(first).toContain("farther with range upgrades");
    // Godot reads its copy of this line from an exported file.
    const exported = readFileSync(new URL("../../../../apps/godot-client/data/manifest.json", import.meta.url), "utf8");
    expect(exported).toContain(JSON.stringify(first));
    expect(first).toContain("8 tiles around it");
    expect(first).toContain("towns produce nothing");
    const tech = { id: "logistics", name: "", description: "", tier: 2, effects: { unlockSabotage: true } } as unknown as TechInfo;
    expect(manifestGainRows(tech, { structureInfoButtonHtml: (type) => type })[0]?.detail).toContain("within 20 tiles");
  });

  it("maps Grand Synthesis to the Retort Transmutation preview", () => {
    const tech: Pick<TechInfo, "effects"> = {
      effects: {
        unlockRetortRecasting: true
      }
    };

    expect(relatedCrystalAbilitiesForTech(tech)).toEqual(["retort_recasting"]);
  });
});
