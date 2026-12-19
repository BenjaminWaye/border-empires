import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { wrapX, wrapY } from "../math/math.js";
import { MONUMENTAL_STRUCTURE_TYPES } from "../types.js";
import type { AfcFootprintTile } from "./afc-landing-site.js";

/**
 * What a player-placed AFC (Build AFC or a paid replacement) does to its 3×3 footprint.
 * Owner decision 2026-12-19: the landing blows up buildings in the way (yours and hostile Houses',
 * never an ally's or truce partner's) and takes rival land in the footprint, like a strike. Forts are
 * never destroyed: your own stay, and a hostile House's fort is captured with its tile. Towns, docks,
 * resources, Great Projects, relics and other AFCs still block.
 * Spawn, respawn and Orbital Drop Clearance sites keep the plain isAfcFootprintClear rule.
 */

type PlanStructure = { ownerId?: string | undefined; type?: string | undefined; status?: string | undefined; variant?: string | undefined; upgradingFrom?: string | undefined } | undefined;

export interface AfcLandingPlanTile extends AfcFootprintTile {
  x: number;
  y: number;
  ownerId?: string | undefined;
  fort?: PlanStructure;
  observatory?: PlanStructure;
  siegeBattery?: PlanStructure;
  economicStructure?: PlanStructure;
}

export type AfcLandingStructureKind = "fort" | "observatory" | "siegeBattery" | "economicStructure";

export interface AfcLandingDemolition {
  x: number;
  y: number;
  kind: AfcLandingStructureKind;
  ownerId: string | undefined;
  /** economicStructure type; undefined for forts, Aether Towers and siege batteries. */
  type: string | undefined;
}

export type AfcLandingBlocker = "afc" | "relic" | "water" | "town" | "dock" | "resource" | "monument" | "treaty" | "shielded";

export interface AfcLandingPlan {
  blocker?: AfcLandingBlocker;
  /** Buildings the landing destroys, the builder's own included. Never a fort. */
  demolish: AfcLandingDemolition[];
  /** Hostile forts in the footprint that become the builder's with their tiles; `variant` is the tier that stands. */
  captureForts: Array<{ x: number; y: number; ownerId: string | undefined; variant: string | undefined }>;
  /** Footprint tiles held by another House that become the builder's. */
  seize: Array<{ x: number; y: number; ownerId: string }>;
}

export const AFC_LANDING_BLOCKER_TEXT: Record<AfcLandingBlocker, string> = {
  afc: "Too close to another AFC",
  relic: "Too close to a relic",
  water: "Water inside the 3×3 landing zone",
  town: "A town is inside the 3×3 landing zone",
  dock: "A dock is inside the 3×3 landing zone",
  resource: "A resource is inside the 3×3 landing zone",
  monument: "A Great Project is inside the 3×3 landing zone",
  treaty: "An ally's or truce partner's land is inside the 3×3 landing zone",
  shielded: "A rival's Aegis Lock shields part of the 3×3 landing zone"
};

const MONUMENT_TYPES: ReadonlySet<string> = new Set(MONUMENTAL_STRUCTURE_TYPES);

export const isGreatProjectStructureType = (type: string | undefined): boolean =>
  Boolean(type && (MONUMENT_TYPES.has(type) || /_PART_\d+$/.test(type)));

const KINDS: readonly AfcLandingStructureKind[] = ["fort", "observatory", "siegeBattery", "economicStructure"];

/**
 * @param friendly true for an owner whose land and buildings the builder may not touch (ally or
 *   truce partner). Never called for the builder or for an unowned tile.
 * @param shielded true when a rival's Aegis Lock covers (x, y) against the builder, as it does
 *   against attacks; asked only for tiles the landing would take or strip. Server-side only.
 */
export function planAfcLanding(
  getTile: (x: number, y: number) => AfcLandingPlanTile | undefined,
  x: number,
  y: number,
  builderId: string,
  friendly: (ownerId: string) => boolean,
  shielded: (x: number, y: number) => boolean = () => false
): AfcLandingPlan {
  const plan: AfcLandingPlan = { demolish: [], seize: [], captureForts: [] };
  const block = (blocker: AfcLandingBlocker): AfcLandingPlan => ({ blocker, demolish: [], seize: [], captureForts: [] });
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const tile = getTile(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT));
    if (!tile) continue; // Unknown client tiles are checked authoritatively by the simulation.
    if (tile.afc) return block("afc");
    if (tile.naturalWonder) return block("relic");
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
    if (tile.terrain !== "LAND" && tile.terrain !== "MOUNTAIN") return block("water");
    if (tile.town) return block("town");
    if (tile.dockId) return block("dock");
    if (tile.resource) return block("resource");
    if (isGreatProjectStructureType(tile.economicStructure?.type)) return block("monument");
    const rivalOwner = tile.ownerId && tile.ownerId !== builderId ? tile.ownerId : undefined;
    if (rivalOwner && friendly(rivalOwner)) return block("treaty");
    let touchesRival = Boolean(rivalOwner);
    for (const kind of KINDS) {
      const structure = tile[kind];
      if (!structure) continue;
      const structureOwner = structure.ownerId ?? tile.ownerId;
      if (structureOwner && structureOwner !== builderId && friendly(structureOwner)) return block("treaty");
      // A landing never destroys a fort (owner decision 2026-12-19): your own stay wherever they
      // stand in the footprint, and a hostile House's fort is captured with its tile.
      if (kind === "fort") {
        if (structureOwner !== builderId) {
          touchesRival = true;
          // A first build still under way has nothing standing to capture, so it goes like any
          // unfinished building; an upgrade under way leaves its previous tier standing.
          if (structure.status === "under_construction" && !structure.upgradingFrom) {
            plan.demolish.push({ x: tile.x, y: tile.y, kind, ownerId: structureOwner, type: undefined });
          } else {
            plan.captureForts.push({ x: tile.x, y: tile.y, ownerId: structureOwner, variant: structure.upgradingFrom ?? structure.variant });
          }
        }
        continue;
      }
      if (structureOwner !== builderId) touchesRival = true;
      plan.demolish.push({ x: tile.x, y: tile.y, kind, ownerId: structureOwner, type: kind === "economicStructure" ? structure.type : undefined });
    }
    if (touchesRival && shielded(tile.x, tile.y)) return block("shielded");
    if (rivalOwner) plan.seize.push({ x: tile.x, y: tile.y, ownerId: rivalOwner });
  }
  return plan;
}
