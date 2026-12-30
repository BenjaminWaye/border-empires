// Techs that unlock a structure/ability gated on isStructurePowered (a
// nearby active Ambaric Transformer Station / Aether Tower) -- Imperial
// Exchange, Titanium Levy, Sovereign Siege Engine, Aegis Dome, Astral Dock, Sky Dock,
// Resonance Grid -- but whose own branch has nothing to do with the tower's.
// Researching any tech in this set also grants "plastics" (the id
// TECH_REQUIREMENTS_BY_STRUCTURE gates AMBARIC_TRANSFORMER on -- see
// structure-registry-economic.ts), so the tower becomes buildable the
// moment a player commits to any one of the structures that depends on
// its power. "plastics" is deliberately NOT a standalone entry in
// tech-tree.json: it only ever exists in a player's techIds as a side
// effect of researching one of the techs below, never as its own research
// choice.
export const TECHS_THAT_ALSO_UNLOCK_AMBARIC_TRANSFORMER: ReadonlySet<string> = new Set([
  "urban-mintworks", // Grand Bazaars -> Imperial Exchange
  "grand-levy-doctrine", // -> Titanium Levy
  "world-engine", // Worldbreaker Doctrine -> Sovereign Siege Engine
  "aegis-dome", // Aegis Doctrine -> Aegis Dome
  "astral-dock", // Astral Doctrine -> Astral Dock
  "aeronautics", // Sky Vessel Engineering -> Sky Dock
  "radar" // Resonance Detection -> Resonance Grid
]);

export const AMBARIC_TRANSFORMER_TECH_ID = "plastics";

/** How many Manifests a House holds once it commissions `techId`: the free Ambaric Transformer counts too, so it raises the next price a second step. */
export const researchedCountAfter = (owned: ReadonlySet<string>, techId: string): number =>
  owned.size + 1 + (TECHS_THAT_ALSO_UNLOCK_AMBARIC_TRANSFORMER.has(techId) && !owned.has(AMBARIC_TRANSFORMER_TECH_ID) ? 1 : 0);
