import { AFC_BUILD_MIN_MODULES, AFC_MODULE_CALL_DOWN_MS, AFC_MODULE_SLOTS, afcBuildCost, afcReplacementCost, isAfcFootprintClear, isCaptureHoldActive } from "@border-empires/shared";
import { afcIsFull } from "./client-afc-slot-notices/client-afc-slot-notices.js";
import { formatCooldownShort } from "./client-app-runtime-utils.js";
import { afcScoutDroneActions } from "./client-scout-drone/client-scout-drone-picking.js";
import type { ClientState } from "./client-state/client-state.js";
import type { Tile, TileActionDef } from "./client-types.js";

type Availability = (enabled: boolean, reason: string, detail?: string) => Pick<TileActionDef, "disabled" | "disabledReason" | "detail">;

/** Send scout drone (and Recall drone while it flies out) first, then one "Call down" row per researched module not docked here; a module
 * already in transit to this AFC shows as a disabled row with its remaining time. */
export const afcModuleActionsForTile = (state: ClientState, tile: Tile, availability: Availability, nowMs: number = Date.now()): TileActionDef[] => {
  const afc = tile.afc;
  if (afc?.ownerId !== state.me || afc.status !== "active") return [];
  return [...afcScoutDroneActions(state, tile), ...state.techCatalog.flatMap((tech): TileActionDef[] => {
    if (tech.manifestCategory !== "AFC_MODULE" || !state.techIds.includes(tech.id) || afc.houseModules?.includes(tech.id)) return [];
    const incoming = afc.incomingModules?.find((entry) => entry.techId === tech.id);
    const id = `redeploy_afc_module:${tech.id}` as const;
    if (incoming) return [{ id, label: `${tech.name} incoming`, ...availability(false, `Lands in ${formatCooldownShort(incoming.arrivesAt - nowMs)}`) }];
    if (afcIsFull(afc)) return [{ id, label: `Call down ${tech.name}`, ...availability(false, `AFC full (${AFC_MODULE_SLOTS}/${AFC_MODULE_SLOTS}): build another AFC`) }];
    return [{ id, label: `Call down ${tech.name}`, ...availability(true, "", `Lands here in ${formatCooldownShort(AFC_MODULE_CALL_DOWN_MS)} • leaves its current AFC now`) }];
  })];
};

export const ownedAfcCount = (state: Pick<ClientState, "tiles" | "me">): number =>
  [...state.tiles.values()].filter((candidate) => candidate.ownerId === state.me && candidate.afc?.ownerId === state.me).length;

/** True when one of your active AFCs has AFC_BUILD_MIN_MODULES docked (modules in transit don't count). */
export const hasAfcReadyToExpand = (state: Pick<ClientState, "tiles" | "me">): boolean =>
  [...state.tiles.values()].some((candidate) =>
    candidate.ownerId === state.me && candidate.afc?.ownerId === state.me && candidate.afc.status === "active" && (candidate.afc.modules?.length ?? 0) >= AFC_BUILD_MIN_MODULES);

/** Replacing a lost AFC costs the flat replacement price; another AFC is built from an empty tile (hasAfcReadyToExpand). */
export const buildAfcActionForTile = (state: ClientState, tile: Tile, availability: Availability): TileActionDef | undefined => {
  if (tile.ownerId !== state.me) return undefined;
  const owned = ownedAfcCount(state);
  if (owned === 0) {
    const pending = state.afcRecovery?.pending;
    const cost = afcReplacementCost();
    return { id: "build_afc", label: pending ? "AFC inbound" : "Call down replacement AFC", ...availability(!pending && state.gold >= cost, pending ? "AFC delivery in progress" : state.gold < cost ? `Need ${cost} gold` : "", `${cost} gold · 60-second landing`) };
  }
  // Offered on the empty tile the new AFC would land on, never on an AFC, and only once one of
  // your AFCs has AFC_BUILD_MIN_MODULES docked: a new AFC is for more module space.
  if (!hasAfcReadyToExpand(state) || !isValidAfcLandingTile(state, tile)) return undefined;
  const cost = afcBuildCost(owned);
  return { id: "build_afc", label: "Build AFC", ...availability(state.gold >= cost, state.gold >= cost ? "" : `Need ${cost} coin`, `${cost} Coin`) };
};

/** Empty land you own, SETTLED or FRONTIER (settled on landing), outside a capture hold. Owner request
 * 2026-12-15: Build AFC takes FRONTIER too, like a replacement, so it no longer waits on a garrison.
 * Owner request 2026-12-19: your own forts (Palisade and up) don't block it; they stay on the AFC. */
export const isValidAfcLandingTile = (state: ClientState, tile: Tile | undefined, nowMs: number = Date.now()): boolean =>
  Boolean(
    tile &&
      tile.terrain === "LAND" &&
      tile.ownerId === state.me &&
      (tile.ownershipState === "SETTLED" || tile.ownershipState === "FRONTIER") &&
      !isCaptureHoldActive(tile, nowMs) &&
      !tile.town &&
      !tile.dockId &&
      !tile.afc &&
      (!tile.fort || tile.fort.ownerId === state.me) &&
      !tile.siegeBattery &&
      !tile.observatory &&
      !tile.economicStructure &&
      !state.afcRecovery?.pending &&
      isAfcFootprintClear((x, y) => state.tiles.get(`${x},${y}`), tile.x, tile.y, { fortOwnerId: state.me })
  );
