import { requiredTechIdsForAbility } from "@border-empires/game-domain";
import {
  hasAetherBridgeCapability,
  hasSiphonCapability,
  hasLocalDevAetherWallOverride,
  hasAetherWallCapability,
  validAetherWallDirectionsForTile,
  type TileActionLogicDeps,
} from "./client-tile-action-logic.js";
import { bridgeOriginFinder, NO_BRIDGE_SHORE } from "../client-aether-bridge-targets/client-aether-bridge-targets.js";
import { hasAdjacentSeaEightWay, knownTerrainAt, ownedTowerReach } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { CrystalTargetingAbility, Tile } from "../client-types.js";
import { pacedSocketSend } from "../client-command-pacer/client-command-pacer.js";
import { armWorldbreakerRanking, pickWorldbreakerTarget } from "../client-worldbreaker-targets/client-worldbreaker-targeting.js";

export const crystalTargetingTitle = (ability: CrystalTargetingAbility): string =>
  ability === "aether_bridge"
    ? "Aether Bridge"
    : ability === "aether_wall"
      ? "Aether Wall"
      : ability === "aether_emp"
        ? "Aether EMP"
        : ability === "sovereign_siege_engine_strike"
          ? "Worldbreaker Shot"
          : ability === "sky_dock_bombard"
            ? "Sky Dock Bombard"
            : ability === "imperial_exchange_levy"
              ? "Exchange Levy"
              : "Siphon";

export const crystalTargetingTone = (ability: CrystalTargetingAbility): "amber" | "cyan" | "red" =>
  ability === "aether_bridge" ? "cyan" : ability === "aether_wall" || ability === "aether_emp" ? "amber" : "red";

// Server (handleCastAetherBridgeCommand): landing is blocked only on a
// shielded tile whose owner is neither allied nor truced with you.
// hostileObservatoryProtectingTile already excludes unowned, your own and
// allied land, so only a truce needs checking on top.
const aetherBridgeLandingShielded = (
  tile: Tile,
  deps: Pick<TileActionLogicDeps, "hostileObservatoryProtectingTile" | "activeTruceWithPlayer">
): boolean => Boolean(deps.hostileObservatoryProtectingTile(tile)) && !deps.activeTruceWithPlayer(tile.ownerId);

export const clearCrystalTargeting = (state: ClientState): void => {
  state.crystalTargeting.active = false;
  state.crystalTargeting.validTargets.clear();
  state.crystalTargeting.originByTarget.clear();
  state.crystalTargeting.ranked = [];
  state.crystalTargeting.rankIndex = 0;
  state.crystalTargeting.focusPending = false;
  state.crystalTargeting.tapPickedKey = undefined;
  state.aetherWallTargeting.active = false;
  state.aetherWallTargeting.validOrigins.clear();
};

const collectValidAetherWallOrigins = (
  state: ClientState,
  deps: Pick<TileActionLogicDeps, "wrapX" | "wrapY" | "keyFor" | "terrainAt">
): Set<string> => {
  const out = new Set<string>();
  for (const tile of state.tiles.values()) {
    if (validAetherWallDirectionsForTile(state, tile, deps).length > 0) out.add(deps.keyFor(tile.x, tile.y));
  }
  return out;
};

export const computeCrystalTargets = (
  state: ClientState,
  ability: CrystalTargetingAbility,
  deps: Pick<TileActionLogicDeps, "keyFor" | "terrainAt" | "wrapX" | "wrapY" | "isTileOwnedByAlly" | "hostileObservatoryProtectingTile" | "activeTruceWithPlayer" | "selectedTile">
): { validTargets: Set<string>; originByTarget: Map<string, string> } => {
  const validTargets = new Set<string>();
  const originByTarget = new Map<string, string>();
  const selected = deps.selectedTile();
  const selectedKey = selected ? deps.keyFor(selected.x, selected.y) : "";
  const knownTerrain = knownTerrainAt(state, deps.keyFor, deps.wrapX, deps.wrapY, deps.terrainAt);
  const bridgeOrigin = ability === "aether_bridge" ? bridgeOriginFinder(state, knownTerrain) : undefined;
  const towerReaches = ability === "aether_bridge" ? ownedTowerReach(state) : undefined;
  for (const tile of state.tiles.values()) {
    // Unexplored tiles never reach state.tiles. A fogged tile keeps its last-known state, which is
    // enough to aim the Worldbreaker Shot (the shooter then gets a look at it); every other ability needs live sight.
    if (tile.terrain !== "LAND" || (tile.fogged && ability !== "sovereign_siege_engine_strike")) continue;
    if (ability === "aether_bridge") {
      if (!hasAdjacentSeaEightWay(tile.x, tile.y, knownTerrain)) continue;
      if (!towerReaches?.(tile)) continue;
      // Landing on a hostile owner's shielded coast is rejected server-side (runtime-ability-command-handlers.ts).
      if (aetherBridgeLandingShielded(tile, deps)) continue;
      const origin = bridgeOrigin?.(tile);
      if (!origin) continue;
      const targetKey = deps.keyFor(tile.x, tile.y);
      validTargets.add(targetKey);
      originByTarget.set(targetKey, deps.keyFor(origin.x, origin.y));
      continue;
    }
    if (ability === "sovereign_siege_engine_strike") {
      if (!selectedKey || selected?.economicStructure?.type !== "SOVEREIGN_SIEGE_ENGINE" || selected.economicStructure.ownerId !== state.me) continue;
      if (!tile.ownerId || tile.ownerId === state.me || deps.isTileOwnedByAlly(tile) || tile.dockId) continue;
      if (!(tile.ownershipState === "SETTLED" || tile.town || tile.resource || tile.economicStructure || tile.fort || tile.observatory || tile.siegeBattery)) continue;
      const targetKey = deps.keyFor(tile.x, tile.y);
      validTargets.add(targetKey);
      originByTarget.set(targetKey, selectedKey);
      continue;
    }
    if (ability === "sky_dock_bombard") {
      if (!selectedKey || selected?.economicStructure?.type !== "SKY_DOCK" || selected.economicStructure.ownerId !== state.me) continue;
      if (!tile.ownerId || tile.ownerId === state.me || deps.isTileOwnedByAlly(tile)) continue;
      const targetKey = deps.keyFor(tile.x, tile.y);
      validTargets.add(targetKey);
      originByTarget.set(targetKey, selectedKey);
      continue;
    }
    if (ability === "imperial_exchange_levy") {
      // §15: any tile owned by a rival identifies them as the levy's single
      // target — no resource/town requirement, since the point is picking a
      // player, not a specific yield-bearing tile.
      if (!selectedKey || selected?.economicStructure?.type !== "IMPERIAL_EXCHANGE" || selected.economicStructure.ownerId !== state.me) continue;
      if (!tile.ownerId || tile.ownerId === state.me || deps.isTileOwnedByAlly(tile)) continue;
      const targetKey = deps.keyFor(tile.x, tile.y);
      validTargets.add(targetKey);
      originByTarget.set(targetKey, selectedKey);
      continue;
    }
    if (ability === "aether_emp") {
      if (!tile.ownerId || tile.ownerId === state.me || deps.isTileOwnedByAlly(tile)) continue;
      if (deps.hostileObservatoryProtectingTile(tile)) continue;
      if (
        tile.economicStructure &&
        (tile.economicStructure.type === "AMBARIC_TRANSFORMER" ||
          tile.economicStructure.type === "SKY_DOCK" ||
          tile.economicStructure.type === "RESONANCE_GRID" ||
          tile.economicStructure.type === "IMPERIAL_EXCHANGE" ||
          tile.economicStructure.type === "SOVEREIGN_SIEGE_ENGINE" ||
          tile.economicStructure.type === "AEGIS_DOME" ||
          tile.economicStructure.type === "ASTRAL_DOCK") &&
        tile.economicStructure.status === "active"
      ) {
        validTargets.add(deps.keyFor(tile.x, tile.y));
      }
      continue;
    }
    if (!tile.ownerId || tile.ownerId === state.me || deps.isTileOwnedByAlly(tile)) continue;
    if (deps.hostileObservatoryProtectingTile(tile)) continue;
    if ((tile.resource || tile.town) && !tile.sabotage) validTargets.add(deps.keyFor(tile.x, tile.y));
  }
  return { validTargets, originByTarget };
};

// Resource slots: FOOD/TITANIUM/
// CRYSTAL/UMBRITE stockpile spend was retired server-side, and passive income
// no longer credits those four keys (runtime-empire-storage.ts caps only GOLD/
// FOOD), so every player's CRYSTAL balance sits at 0 forever. The crystal
// abilities are gated by tech + slots + cooldown server-side now; a client-side
// CRYSTAL balance check here just spams the feed and makes them unusable.
export const beginCrystalTargeting = (
  state: ClientState,
  ability: CrystalTargetingAbility,
  deps: Pick<
    TileActionLogicDeps,
    | "keyFor"
    | "wrapX"
    | "wrapY"
    | "terrainAt"
    | "isTileOwnedByAlly"
    | "hostileObservatoryProtectingTile"
    | "activeTruceWithPlayer"
    | "abilityCooldownRemainingMs"
    | "formatCooldownShort"
    | "pushFeed"
    | "hideTileActionMenu"
    | "selectedTile"
    | "parseKey"
    | "renderHud"
  >
): void => {
  if (ability === "aether_bridge") {
    const cooldown = deps.abilityCooldownRemainingMs("aether_bridge");
    if (!hasAetherBridgeCapability(state)) {
      const unlockNames = requiredTechIdsForAbility("aether_bridge").map((id) => state.techCatalog.find((tech) => tech.id === id)?.name ?? id);
      deps.pushFeed(`Aether Bridge requires the ${unlockNames.join(" and ")} Manifest.`, "combat", "warn");
      return;
    }
    if (cooldown > 0) {
      deps.pushFeed(`No Aether Tower shot left for Aether Bridge; next in ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
  }
  if (ability === "siphon") {
    const cooldown = deps.abilityCooldownRemainingMs("siphon");
    if (!hasSiphonCapability(state)) {
      deps.pushFeed("Siphon requires Transposition Array Module.", "combat", "warn");
      return;
    }
    if (cooldown > 0) {
      deps.pushFeed(`No Aether Tower shot left for Siphon; next in ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
  }
  if (ability === "sovereign_siege_engine_strike") {
    const current = deps.selectedTile();
    if (!current?.economicStructure || current.economicStructure.ownerId !== state.me || current.economicStructure.type !== "SOVEREIGN_SIEGE_ENGINE") {
      deps.pushFeed("Select your Sovereign Siege Engine first.", "combat", "warn");
      return;
    }
    // The 24h cooldown the server saves on the engine (it outlives the in-memory one across reloads).
    const cooldown = Math.max(deps.abilityCooldownRemainingMs("sovereign_siege_engine_strike"), (current.economicStructure.bombardCooldownUntil ?? 0) - Date.now());
    if (cooldown > 0) {
      deps.pushFeed(`Sovereign Siege Engine cooling down for ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
  }
  if (ability === "sky_dock_bombard") {
    const current = deps.selectedTile();
    if (!current?.economicStructure || current.economicStructure.ownerId !== state.me || current.economicStructure.type !== "SKY_DOCK") {
      deps.pushFeed("Select your Sky Dock first.", "combat", "warn");
      return;
    }
  }
  if (ability === "imperial_exchange_levy") {
    // §15/§17: free activation, 24hr cooldown only — no CRYSTAL cost.
    const cooldown = deps.abilityCooldownRemainingMs("imperial_exchange_levy");
    const current = deps.selectedTile();
    if (!current?.economicStructure || current.economicStructure.ownerId !== state.me || current.economicStructure.type !== "IMPERIAL_EXCHANGE") {
      deps.pushFeed("Select your Imperial Exchange first.", "combat", "warn");
      return;
    }
    if (cooldown > 0) {
      deps.pushFeed(`Exchange Levy cooling down for ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
  }
  if (ability === "aether_emp") {
    const cooldown = deps.abilityCooldownRemainingMs("aether_emp");
    if (cooldown > 0) {
      deps.pushFeed(`Aether EMP cooling down for ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
  }
  if (ability === "aether_wall") {
    const cooldown = deps.abilityCooldownRemainingMs("aether_wall");
    const localhostOverride = hasLocalDevAetherWallOverride(state);
    if (!hasAetherWallCapability(state)) {
      deps.pushFeed("Aether Wall requires Aether Moorings.", "combat", "warn");
      return;
    }
    if (!localhostOverride && cooldown > 0) {
      deps.pushFeed(`Aether Wall cooling down for ${deps.formatCooldownShort(cooldown)}.`, "combat", "warn");
      return;
    }
    const validOrigins = collectValidAetherWallOrigins(state, deps);
    if (validOrigins.size === 0) {
      deps.pushFeed(`Aether Wall has no valid ${localhostOverride ? "owned" : "garrisoned border"} origins in view.`, "combat", "warn");
      return;
    }
    state.aetherWallTargeting.active = true;
    state.scoutDronePicking.active = false;
    state.aetherWallTargeting.validOrigins = validOrigins;
    deps.hideTileActionMenu();
    deps.renderHud();
    return;
  }

  const { validTargets, originByTarget } = computeCrystalTargets(state, ability, deps);
  if (validTargets.size === 0) {
    deps.pushFeed(ability === "aether_bridge" ? NO_BRIDGE_SHORE : `${crystalTargetingTitle(ability)} has no valid targets in view.`, "combat", "warn");
    return;
  }
  state.crystalTargeting.active = true;
  // One armed pick at a time: a hidden Send scout drone pick would take the tap after this cast.
  state.scoutDronePicking.active = false;
  state.crystalTargeting.ability = ability;
  state.crystalTargeting.validTargets = validTargets;
  state.crystalTargeting.originByTarget = originByTarget;
  deps.hideTileActionMenu();
  const current = deps.selectedTile();
  if (ability === "sovereign_siege_engine_strike" && armWorldbreakerRanking(state, deps)) {
    // The best crater is picked and framed; the card steps through the rest.
  } else if (!current || !validTargets.has(deps.keyFor(current.x, current.y))) {
    const first = [...validTargets][0];
    if (first) state.selected = deps.parseKey(first);
  }
  deps.renderHud();
};

/** Map tap while a Crystal ability other than Aether Wall is armed: casts on a highlighted tile, else says why (visible tiles only). */
export const handleCrystalTargetingClick = (
  state: ClientState,
  clicked: Tile | undefined,
  wx: number,
  wy: number,
  vis: "visible" | "fogged" | "unexplored",
  execute: (tile: Tile) => boolean,
  pushFeed: (message: string, type?: string, severity?: string) => void
): void => {
  if (vis === "unexplored" || !clicked) return;
  state.selected = { x: wx, y: wy };
  // The Worldbreaker Shot spends a 24h cooldown: the first tap on a target picks it (the card shows its
  // crater and a Fire button), a second tap on the same tile fires.
  const tappedKey = `${wx},${wy}`;
  if (state.crystalTargeting.ability === "sovereign_siege_engine_strike" && state.crystalTargeting.validTargets.has(tappedKey) && pickWorldbreakerTarget(state, tappedKey)) return;
  if (execute(clicked)) return;
  if (vis === "visible") pushFeed(`${crystalTargetingTitle(state.crystalTargeting.ability)} can only target highlighted tiles.`, "combat", "warn");
};

export const executeCrystalTargeting = (
  state: ClientState,
  tile: Tile,
  deps: Pick<TileActionLogicDeps, "keyFor" | "hostileObservatoryProtectingTile" | "activeTruceWithPlayer" | "pushFeed" | "requireAuthedSession" | "ws" | "hideTileActionMenu">
): boolean => {
  const targetKey = deps.keyFor(tile.x, tile.y);
  if (!state.crystalTargeting.active || !state.crystalTargeting.validTargets.has(targetKey)) return false;
  const shieldBlocked =
    state.crystalTargeting.ability === "aether_bridge"
      ? aetherBridgeLandingShielded(tile, deps)
      : state.crystalTargeting.ability !== "sovereign_siege_engine_strike" &&
        state.crystalTargeting.ability !== "sky_dock_bombard" &&
        state.crystalTargeting.ability !== "imperial_exchange_levy" &&
        Boolean(deps.hostileObservatoryProtectingTile(tile));
  if (shieldBlocked) {
    deps.pushFeed("Blocked by Aether Tower field.", "combat", "warn");
    return false;
  }
  if (!deps.requireAuthedSession()) return false;
  const ability = state.crystalTargeting.ability;
  if (ability === "aether_bridge") {
    pacedSocketSend(deps.ws, { type: "CAST_AETHER_BRIDGE", x: tile.x, y: tile.y });
  } else if (ability === "aether_emp") {
    pacedSocketSend(deps.ws, { type: "AETHER_EMP", x: tile.x, y: tile.y });
  } else if (ability === "sovereign_siege_engine_strike") {
    const originKey = state.crystalTargeting.originByTarget.get(targetKey);
    if (!originKey) return false;
    const [fromX, fromY] = originKey.split(",").map((value) => Number(value));
    // The charge, shot and shake play for everyone, the caster too, from the server's announcement.
    pacedSocketSend(deps.ws, { type: "SOVEREIGN_SIEGE_ENGINE_STRIKE", fromX, fromY, toX: tile.x, toY: tile.y });
  } else if (ability === "sky_dock_bombard") {
    const originKey = state.crystalTargeting.originByTarget.get(targetKey);
    if (!originKey) return false;
    const [fromX, fromY] = originKey.split(",").map((value) => Number(value));
    pacedSocketSend(deps.ws, { type: "SKY_DOCK_BOMBARD", fromX, fromY, toX: tile.x, toY: tile.y });
  } else if (ability === "imperial_exchange_levy") {
    const originKey = state.crystalTargeting.originByTarget.get(targetKey);
    if (!originKey) return false;
    const [fromX, fromY] = originKey.split(",").map((value) => Number(value)) as [number, number];
    pacedSocketSend(deps.ws, { type: "IMPERIAL_EXCHANGE_LEVY", fromX, fromY, toX: tile.x, toY: tile.y });
    state.imperialExchangeLevyFxQueue.push({ x: fromX, y: fromY, queuedAt: Date.now() });
  } else {
    pacedSocketSend(deps.ws, { type: "SIPHON_TILE", x: tile.x, y: tile.y });
    if (ability === "siphon") state.siphonFxQueue.push({ x: tile.x, y: tile.y, queuedAt: Date.now() });
  }
  clearCrystalTargeting(state);
  deps.hideTileActionMenu();
  return true;
};
