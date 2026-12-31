// Where a Manifest's unlocks are used, said on its detail bar. A newcomer
// commissioned Hyperfeed Seedstock for its Hydrogarden and then searched every
// town build menu for it: a Hydrogarden is built on a grain tile, not in a
// town (2026-11-14 playtest). And "Reveal Titanium" showed nothing, because it
// only marks deposits on tiles in sight.
import { STRUCTURE_REGISTRY, structurePlacementMetadata, type StructurePlacementMetadata, type StructurePlacementType } from "@border-empires/shared";
import { crystalAbilityInfoForKey, type CrystalAbilityInfoKey } from "../client-crystal-ability-info/client-crystal-ability-info.js";
import { resourceLabel, structureInfoForKey, STRUCTURE_DISPLAY_NAMES } from "../client-map-display.js";

const resourceNames = (resources: readonly string[]): string =>
  resources.map((r) => resourceLabel(r).toLowerCase()).join(" or ");

/** "Hydrogarden: build on a garrisoned grain tile" — undefined when the structure has no placement entry. */
export const structureBuildWhere = (type: string): string | undefined => {
  // The lookup is a plain record read: a structure with no placement entry (a monument, say) gives undefined.
  const meta: StructurePlacementMetadata | undefined = structurePlacementMetadata(type as StructurePlacementType);
  if (!meta) return undefined;
  const name = STRUCTURE_DISPLAY_NAMES[type as keyof typeof STRUCTURE_DISPLAY_NAMES] ?? type;
  const { showOn } = meta;
  if (meta.resourceTypes && meta.resourceTypes.length > 0 && showOn.length === 1) return `${name}: build on a garrisoned ${resourceNames(meta.resourceTypes)} tile`;
  if (showOn.length === 1 && showOn[0] === "dock") return `${name}: build on a dock you hold`;
  if ((showOn.includes("town") || showOn.includes("support")) && !showOn.includes("settled")) return `${name}: build from a town's Build tab`;
  // Siege outposts go up on frontier tiles too, not only garrisoned ones.
  if (showOn.includes("frontier")) return `${name}: build on a tile you hold`;
  return `${name}: build on a garrisoned tile`;
};

/** Numbers that say how far a building works, not what it does: its description says more. */
const REACH_STAT = /range|radius|vision|shields/i;

/** "−40 coin/day": only the town's Build list said it, after a choice was made on it (fast playtest run 8, pt-techtree). */
const runningCost = (type: string): string[] => {
  const perMinute = STRUCTURE_REGISTRY[type as keyof typeof STRUCTURE_REGISTRY]?.upkeep.reduce((sum, entry) => sum + (entry.perMinute.GOLD ?? 0), 0) ?? 0;
  return perMinute > 0 ? [`−${Math.round(perMinute * 1_440)} coin/day`] : [];
};

/**
 * "Manufactory: Instant coin +40 (once, on completion) · Coin +8/day". The card named buildings without saying what
 * they do, so testers picked Manifests blind (fast playtest run 6: pt-techtree, pt-oldphone, pt-grandparent).
 * The building's own figures, else the sentence of its description that has some, else its first.
 */
export const structureGainLine = (type: string): string | undefined => {
  if (!(type in STRUCTURE_DISPLAY_NAMES)) return undefined;
  const name = STRUCTURE_DISPLAY_NAMES[type as keyof typeof STRUCTURE_DISPLAY_NAMES] ?? type;
  const info = structureInfoForKey(type, { formatCooldownShort: String, prettyToken: String });
  const gains = (info.modifiers ?? []).filter((m) => !REACH_STAT.test(m.statLabel));
  if (gains.length > 0) {
    const figures = gains.map((m) => (m.valueText.toLowerCase().includes(m.statLabel.toLowerCase()) ? m.valueText : `${m.statLabel} ${m.valueText}`));
    return `${name}: ${[...figures, ...runningCost(type)].join(" · ")}`;
  }
  const sentences = info.detail.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const sentence = sentences.find((text) => /\d/.test(text)) ?? sentences[0];
  return sentence === undefined ? undefined : sentence.startsWith(`${name}:`) ? sentence : `${name}: ${sentence}`;
};

/** "Survey Sweep: Pulses one of…": the card named abilities without saying what they do (fast playtest run 7, pt-techtree). */
export const abilityGainLine = (key: CrystalAbilityInfoKey): string => {
  const info = crystalAbilityInfoForKey(key, { formatCooldownShort: String });
  return `${info.title}: ${info.detail.trim().split(/(?<=[.!?])\s+/)[0]}`;
};

/** The reveal line: what Reveal does and where to look. */
export const revealWhere = (resource: string): string =>
  `Reveal ${resource.charAt(0)}${resource.slice(1).toLowerCase()}: marks deposits on tiles in sight, in the Resources lens`;

/** The one ability used from your own tile, not on its target. */
export const SWEEP_WHERE = "Survey Sweep: on your Aether Tower's tile, under Aether";
