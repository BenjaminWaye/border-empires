// "What should I build here?": one card per goal at the top of the town's build list (Fix Unruly, Food, Coin,
// Manpower, Growth, War), each naming the building for it and what it gives. What the town needs now comes first and
// is marked (owner, 2026-12-27). A tap opens that building's tab with it picked (townClick, data-v2-town-build).

import type { TileActionDef } from "../client-types.js";
import { buildEffects, effectIconHtml, type BuildEffectContext, type EffectIcon } from "./client-hud-v2-build-effects.js";

export type TownBuildNeeds = {
  /**
   * Sedative biota slots a Vivarium should fill, now (or, `afterUpgrade`, once it takes the upgrade it is ready for).
   * Vivaria on their way are already counted, and it is absent while the notice names a better fix.
   */
  biotaShort?: number;
  afterUpgrade?: boolean;
  /** The town is unfed, or the empire is short of FOOD slots. */
  food?: boolean;
};

export type BuildGoalPick = { goal: string; icon: EffectIcon; building: TileActionDef; gives: string; urgent: boolean };

type Goal = { goal: string; icon: EffectIcon; ids: readonly TileActionDef["id"][] };

/** Buildings in order of preference; one that can be built now wins, then one short of coin or a slot, then one locked by research. */
const GOALS: readonly Goal[] = [
  { goal: "Food", icon: "food", ids: ["build_hydrogarden", "build_hydrogarden_plot", "build_farm_plot"] },
  { goal: "Coin", icon: "coin", ids: ["build_manufactory", "build_harbor_exchange"] },
  { goal: "Manpower", icon: "manpower", ids: ["build_ancillary_depot", "build_ancillary_factory"] },
  { goal: "Growth", icon: "growth", ids: ["build_incubation_engine"] },
  { goal: "War", icon: "attack", ids: ["build_umbrite_weapons_factory", "build_titanium_weapons_factory"] }
];

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const pickFor = (buildings: readonly TileActionDef[], ids: readonly TileActionDef["id"][]): TileActionDef | undefined => {
  const found = ids.map((id) => buildings.find((b) => b.id === id)).filter((b): b is TileActionDef => b !== undefined);
  return found.find((b) => !b.disabled) ?? found.find((b) => !b.techLinkId) ?? found[0];
};

/** The building's effect for this goal: a Titanium Weapons Factory lists defense first, but the War card is about attack. */
const givesFor = (id: TileActionDef["id"], icon: EffectIcon, context: BuildEffectContext): string => {
  const effects = buildEffects(id, context);
  return (effects.find((effect) => effect.icon === icon) ?? effects[0])?.text ?? "";
};

/** One pick per goal this tile has a building for: needs first, then what can be built now, then the rest. */
export const buildGoalPicks = (buildings: readonly TileActionDef[], needs: TownBuildNeeds, context: BuildEffectContext = {}): BuildGoalPick[] => {
  const short = needs.biotaShort ?? 0;
  const goals: Array<Goal & { urgent: boolean; suffix?: string }> = [
    ...(short > 0 ? [{ goal: needs.afterUpgrade ? "Avoid Unruly" : "Fix Unruly", icon: "biota" as const, ids: ["build_vivarium" as const], urgent: true, suffix: ` · need ${short}` }] : []),
    ...GOALS.map((g) => ({ ...g, urgent: g.goal === "Food" && Boolean(needs.food) }))
  ];
  const picks = goals.flatMap(({ goal, icon, ids, urgent, suffix }): BuildGoalPick[] => {
    const building = pickFor(buildings, ids);
    return building ? [{ goal, icon, building, gives: `${givesFor(building.id, icon, context)}${suffix ?? ""}`, urgent }] : [];
  });
  const rank = (p: BuildGoalPick): number => (p.urgent ? 0 : p.building.disabled ? 2 : 1);
  return picks.map((pick, i) => ({ pick, i })).sort((a, b) => rank(a.pick) - rank(b.pick) || a.i - b.i).map(({ pick }) => pick);
};

/** Why a card's building can't go up yet, in a word or two; its row in the list says the rest. */
const blockedNote = (b: TileActionDef): string => (b.techLinkId ? "Locked" : "Not yet");

export const buildGoalsHtml = (picks: readonly BuildGoalPick[], selection: string | undefined): string =>
  picks.length === 0
    ? ""
    : `<div class="v2t-goals" data-v2-scroll="build-goals" role="group" aria-label="Best building for each goal">${picks.map(({ goal, icon, building, gives, urgent }) =>
      `<button type="button" class="v2t-goal${urgent ? " v2t-goal-urgent" : ""}${building.disabled ? " v2t-goal-off" : ""}" data-v2-town-build="${esc(building.id)}" aria-pressed="${building.id === selection}">
        ${effectIconHtml(icon)}<span class="v2t-goal-text"><span class="v2t-goal-k">${esc(goal)}${building.disabled ? ` · ${blockedNote(building)}` : ""}</span><span class="v2t-goal-name">${esc(building.label.replace(/^(Build|Upgrade to) /, ""))}</span><span class="v2t-goal-gives">${esc(gives)}</span></span>
      </button>`).join("")}</div>`;
