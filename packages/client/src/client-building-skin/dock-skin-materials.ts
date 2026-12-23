// The Void Legion's materials for the harbour quay and slipways
// (client-map-3d-dock-overlay.ts): the same merged pieces, one material per
// part, in matte black, dark gunmetal and cyan light. No brass: gold is the
// Count's, so every brass part becomes gunmetal, and the warm lamps burn cyan.
import { MeshStandardMaterial } from "three";
import type { HarbourMaterial } from "../client-map-3d-harbour/harbour-model-builder.js";
import { applyMarbleFinish } from "../client-map-3d-muster-banner/muster-banner-marble-material.js";
import { VOID_LEGION_MARBLE } from "./building-skin.js";

export const createVoidLegionDockMaterials = (marbleLedges: readonly number[]): Record<HarbourMaterial, MeshStandardMaterial> => {
  const flat = (color: string, roughness: number, metalness: number) => new MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  const marble = (color: string) => {
    const material = flat(color, 0.22, 0);
    applyMarbleFinish(material, marbleLedges, VOID_LEGION_MARBLE, "void-legion");
    return material;
  };
  const light = (intensity: number) => new MeshStandardMaterial({ color: "#0b1a20", roughness: 0.3, flatShading: true, emissive: "#5fd8ff", emissiveIntensity: intensity });
  return {
    blackMarble: marble("#26272b"),
    charcoalMarble: marble("#8a8f96"),
    stone: flat("#15181d", 0.6, 0.4),
    plate: flat("#1d2129", 0.4, 0.8),
    iron: flat("#1b1f25", 0.5, 0.9),
    ironDark: flat("#111317", 0.5, 0.9),
    brass: flat("#2c323a", 0.35, 0.92),
    brassDark: flat("#1f242a", 0.4, 0.92),
    glass: flat("#0a1a22", 0.05, 0.95),
    crate: flat("#15181d", 0.6, 0.45),
    hull: flat("#101216", 0.4, 0.8),
    lampGlow: light(1.8),
    status: light(1.8)
  };
};
