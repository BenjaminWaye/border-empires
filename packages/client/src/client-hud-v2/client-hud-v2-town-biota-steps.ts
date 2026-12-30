// What an unruly town's owner can do next about sedative biota, from what the
// client knows: the charter tech, your own biota sites and Estates, and the
// deposits you have seen, then the local Vivarium alternative. The town
// screen shows these under its biota row.

import { RESOURCE_NETWORKS, TECH_REQUIREMENTS_BY_STRUCTURE, wrappedChebyshevDistance } from "@border-empires/shared";
import type { TechInfo, Tile } from "../client-types.js";
import { firstOpenTech, type FirstOpenTech } from "./client-hud-v2-first-open-tech.js";

export type BiotaStep =
  | { kind: "research"; techId: string; techName: string; first?: FirstOpenTech }
  /** Slots your towns held longer received (they are supplied first). */
  | { kind: "taken"; slots: number }
  /** build: your garrisoned site, charter researched. owned: the same site before the charter. inactive: an Estate switched off or being removed. */
  | { kind: "build" | "owned" | "garrison" | "inactive" | "building" | "capture"; x: number; y: number }
  /** search: no biota deposit seen yet. more: only your developed sites, which aren't enough. */
  | { kind: "search" | "more" }
  /**
   * A Vivarium on one of the town's support tiles covers one slot. `lead`: no biota of your own to develop, so it is
   * the fix (owner 2026-12-06), not the alternative. `plots`: whether one can go up now ("open"), only once a plot
   * is claimed and garrisoned ("garrison"), or not until a building makes room ("full": every plot built); absent
   * when unknown, when the town has no plots listed, or while a plot is still in progress.
   */
  | { kind: "vivarium"; researched: boolean; lead?: true; plots?: VivariumPlots; first?: FirstOpenTech };

export type VivariumPlots = "open" | "garrison" | "full";

export type BiotaStepInput = {
  me: string;
  tiles: Iterable<Tile>;
  techIds: readonly string[];
  /** Tech names for the charter (state.techCatalog); falls back to the id. */
  techName?: string | undefined;
  /** The Manifests, to name the one to commission first when the goal needs others. */
  techs?: readonly TechInfo[] | undefined;
  /** Biota slots your other towns received (sum of ManpowerBreakdown.biotaTowns[].received, this town excluded). */
  otherTownsSlots: number;
  /** The town, to pick the nearest site (wrapped distance). */
  from: { x: number; y: number };
  /** The town's build plots (client-hud-v2-town-plots.ts); absent when unknown. */
  plots?: { open: number; locked: number; building: number; built: number } | undefined;
};

/** "full" only when every plot is built: an empty list is unknown, and a plot in progress may still open up. */
const vivariumPlots = (plots: BiotaStepInput["plots"]): VivariumPlots | undefined => {
  if (!plots) return undefined;
  if (plots.open > 0) return "open";
  if (plots.locked > 0) return "garrison";
  return plots.building === 0 && plots.built > 0 ? "full" : undefined;
};

const { building: ESTATE, tech: CHARTER } = RESOURCE_NETWORKS.LUXURY_BIOTA;
const VIVARIUM_TECH = TECH_REQUIREMENTS_BY_STRUCTURE.VIVARIUM!;

export const biotaSteps = (input: BiotaStepInput): BiotaStep[] => {
  const steps: BiotaStep[] = [];
  const hasCharter = input.techIds.includes(CHARTER);
  const towards = (goal: string): { first?: FirstOpenTech } => {
    const first = input.techIds.includes(goal) ? undefined : firstOpenTech(goal, input.techIds, input.techs ?? []);
    return first ? { first } : {};
  };
  if (!hasCharter) steps.push({ kind: "research", techId: CHARTER, techName: input.techName ?? CHARTER, ...towards(CHARTER) });
  if (input.otherTownsSlots > 0) steps.push({ kind: "taken", slots: input.otherTownsSlots });
  const distance = (t: Tile): number => wrappedChebyshevDistance(t.x, t.y, input.from.x, input.from.y);
  const nearer = (t: Tile, best: Tile | undefined): boolean => !best || distance(t) < distance(best);
  let idle: Tile | undefined;
  let inactive: Tile | undefined;
  let building: Tile | undefined;
  let seen: Tile | undefined;
  let ownsAny = false;
  for (const tile of input.tiles) {
    if (tile.resource !== "LUXURY_BIOTA") continue;
    if (tile.ownerId === input.me) {
      ownsAny = true;
      const estate = tile.economicStructure?.type === ESTATE ? tile.economicStructure : undefined;
      if (!estate) { if (nearer(tile, idle)) idle = tile; }
      else if (estate.status === "under_construction") { if (nearer(tile, building)) building = tile; }
      else if (estate.status !== "active" && nearer(tile, inactive)) inactive = tile;
    } else if (nearer(tile, seen)) seen = tile;
  }
  // One place to go: your own idle site first, then a switched-off Estate, then one going up, then the nearest seen deposit.
  if (idle) steps.push({ kind: idle.ownershipState !== "SETTLED" ? "garrison" : hasCharter ? "build" : "owned", x: idle.x, y: idle.y });
  else if (inactive) steps.push({ kind: "inactive", x: inactive.x, y: inactive.y });
  else if (building) steps.push({ kind: "building", x: building.x, y: building.y });
  else if (seen) steps.push({ kind: "capture", x: seen.x, y: seen.y });
  else steps.push({ kind: ownsAny ? "more" : "search" });
  const plots = vivariumPlots(input.plots);
  const vivarium: BiotaStep = { kind: "vivarium", researched: input.techIds.includes(VIVARIUM_TECH), ...(plots ? { plots } : {}), ...towards(VIVARIUM_TECH) };
  // No biota of your own to develop (none seen, only deposits you'd have to claim or capture, or yours all used): the Vivarium is the
  // fix, so it leads, after the "towns held longer" note; the charter and deposits follow as the other way.
  if (idle || inactive || building) return [...steps, vivarium];
  const taken = steps.filter((step) => step.kind === "taken");
  return [...taken, { ...vivarium, lead: true }, ...steps.filter((step) => step.kind !== "taken")];
};
