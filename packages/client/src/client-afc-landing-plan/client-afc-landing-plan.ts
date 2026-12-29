import { AFC_LANDING_BLOCKER_TEXT, isCaptureHoldActive, planAfcLanding, type AfcLandingDemolition, type AfcLandingPlan } from "@border-empires/shared";
import { economicStructureName } from "../client-structure-display-names.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type PlanState = Pick<ClientState, "me" | "tiles" | "allies" | "activeTruces" | "afcRecovery" | "playerNames">;

/** Your own LAND, SETTLED or FRONTIER (settled on landing), outside a capture hold: the centre rule for Build AFC and replacements. */
export const isOwnAfcCentre = (state: Pick<ClientState, "me">, tile: Tile | undefined, nowMs: number = Date.now()): tile is Tile =>
  Boolean(tile && tile.terrain === "LAND" && tile.ownerId === state.me &&
    (tile.ownershipState === "SETTLED" || tile.ownershipState === "FRONTIER") && !isCaptureHoldActive(tile, nowMs));

/**
 * The client's preview of planAfcLanding for a player-placed AFC on `tile` (owner decision 2026-12-19:
 * buildings in the way are blown up, hostile land in the footprint is taken). Undefined when the
 * centre itself can't take an AFC; a blocked footprint comes back with `blocker` set.
 */
export const clientAfcLandingPlan = (state: PlanState, tile: Tile | undefined, nowMs: number = Date.now()): AfcLandingPlan | undefined => {
  if (!isOwnAfcCentre(state, tile, nowMs) || state.afcRecovery?.pending) return undefined;
  const friendly = (ownerId: string): boolean =>
    state.allies.includes(ownerId) || state.activeTruces.some((truce) => truce.otherPlayerId === ownerId && truce.endsAt > nowMs);
  return planAfcLanding((x, y) => state.tiles.get(`${x},${y}`), tile.x, tile.y, state.me, friendly);
};

export const afcLandingBlockerText = (plan: AfcLandingPlan): string => (plan.blocker ? AFC_LANDING_BLOCKER_TEXT[plan.blocker] : "");

/** "THUNDER_BASTION" -> "Thunder Bastion"; a fort with no recorded tier reads "Fort". */
const fortTierName = (variant: string | undefined): string =>
  variant ? variant.toLowerCase().split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : "Fort";

const structureLabel = (entry: AfcLandingDemolition): string => {
  if (entry.kind === "fort") return "unfinished Fort";
  if (entry.kind === "observatory") return "Aether Tower";
  if (entry.kind === "siegeBattery") return "Siege Battery";
  return entry.type ? economicStructureName(entry.type as Parameters<typeof economicStructureName>[0]) : "Building";
};

/** "Destroys your Manufactory, Rival's Relay Beacon · captures Rival's Fort · takes 2 tiles from Rival", or "" for a quiet landing. */
export const afcLandingWarningText = (state: Pick<ClientState, "me" | "playerNames">, plan: AfcLandingPlan): string => {
  const ownerName = (ownerId: string | undefined): string =>
    ownerId === state.me ? "your" : `${state.playerNames.get(ownerId ?? "") ?? "a rival"}'s`;
  const parts: string[] = [];
  if (plan.demolish.length > 0) parts.push(`Destroys ${plan.demolish.map((entry) => `${ownerName(entry.ownerId)} ${structureLabel(entry)}`).join(", ")}`);
  if (plan.captureForts.length > 0) parts.push(`captures ${plan.captureForts.map((entry) => `${ownerName(entry.ownerId)} ${fortTierName(entry.variant)}`).join(", ")}`);
  const seizedBy = new Map<string, number>();
  for (const entry of plan.seize) seizedBy.set(entry.ownerId, (seizedBy.get(entry.ownerId) ?? 0) + 1);
  for (const [ownerId, count] of seizedBy) parts.push(`takes ${count} tile${count === 1 ? "" : "s"} from ${state.playerNames.get(ownerId) ?? "a rival"}`);
  const text = parts.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * Tiles whose buildings a Build AFC placement at (x, y) would blow up, one entry per tile, for the
 * red tint in both renderers (client-placement-preview-2d.ts, client-map-3d-placement-overlay.ts).
 * Empty outside an active AFC placement or when the site is blocked. At most 9 tiles.
 */
export const afcPlacementDoomedTiles = (state: PlanState & Pick<ClientState, "buildingPlacement">, nowMs: number = Date.now()): Array<{ x: number; y: number }> => {
  const placement = state.buildingPlacement;
  if (!placement.active || placement.structureType !== "AFC") return [];
  const plan = clientAfcLandingPlan(state, state.tiles.get(`${placement.x},${placement.y}`), nowMs);
  if (!plan || plan.blocker) return [];
  const seen = new Set<string>();
  return plan.demolish.flatMap(({ x, y }) => (seen.has(`${x},${y}`) ? [] : (seen.add(`${x},${y}`), [{ x, y }])));
};

/** What a landing costs, cheapest first: your own buildings, then hostile land it takes, then rival buildings and forts. */
const landingCost = (state: Pick<ClientState, "me">, plan: AfcLandingPlan): number => {
  const own = plan.demolish.filter((entry) => entry.ownerId === state.me).length;
  return own * 10_000 + plan.seize.length * 100 + (plan.demolish.length - own) + plan.captureForts.length;
};

/**
 * The site the AFC recovery popup's "Choose site" opens placement on: a quiet one (nothing blown up,
 * no land taken) when any is in view, else the one that costs least, with its warning. It took the first
 * site that could land at all, which blew up two of a player's own Manufactories (fast playtest run 4).
 */
export const pickAfcRecoverySite = (state: PlanState, nowMs: number = Date.now()): { tile: Tile; warning: string } | undefined => {
  let best: { tile: Tile; warning: string; cost: number } | undefined;
  for (const tile of state.tiles.values()) {
    const plan = clientAfcLandingPlan(state, tile, nowMs);
    if (!plan || plan.blocker) continue;
    const warning = afcLandingWarningText(state, plan);
    if (!warning) return { tile, warning };
    const cost = landingCost(state, plan);
    if (!best || cost < best.cost) best = { tile, warning, cost };
  }
  return best && { tile: best.tile, warning: best.warning };
};
