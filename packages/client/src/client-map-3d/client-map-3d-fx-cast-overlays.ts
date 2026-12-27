// Extracted from client-map-3d.ts (500-line file cap) — the FX-cast sync
// handlers all share the same shape: drain a per-cast queue on state, convert
// each cast's world tile to a scene position via toroidDelta(origin, ...), and
// hand it to the matching FX layer's spawn(). Kept as one factory (rather than
// 13 standalone functions) so the origin/state/overlay wiring is passed once.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { filterAndLogSurveySweepPings } from "../survey-sweep-debug-log/survey-sweep-debug-log.js";
import { createAetherPurgeFxLayer } from "../client-map-3d-aether-purge-fx/client-map-3d-aether-purge-fx.js";
import { createSurveySweepFxLayer } from "../client-map-3d-survey-sweep-fx/client-map-3d-survey-sweep-fx.js";
import { createSurveySweepPingOverlay } from "../client-map-3d-survey-sweep-ping-overlay.js";
import { createSiphonFxLayer } from "../client-map-3d-siphon-fx/client-map-3d-siphon-fx.js";
import { createRetortRecastFxLayer } from "../client-map-3d-retort-recast-fx/client-map-3d-retort-recast-fx.js";
import { createRevealEmpireFxLayer } from "../client-map-3d-reveal-empire-fx/client-map-3d-reveal-empire-fx.js";
import { createMonumentPulseFxLayer } from "../client-map-3d-monument-pulse-fx/client-map-3d-monument-pulse-fx.js";
import { createUnsettleFxLayer } from "../client-map-3d-unsettle-fx/client-map-3d-unsettle-fx.js";
import { createCameraShakeFx } from "../client-map-3d-camera-shake-fx/client-map-3d-camera-shake-fx.js";
import type { createFxScriptLayer } from "../client-map-3d-fx-script-layer/client-map-3d-fx-script-layer.js";
import { abilityFxScript } from "../client-fx-physics/ability-recipes/ability-fx-scripts.js";
import { createScorchMarkLayer3D, type ScorchMarkPlacement } from "../client-map-3d-scorch-marks/client-map-3d-scorch-marks.js";
import { liveScorchMarks } from "../client-scorch-marks/client-scorch-marks.js";
import { fxQualityGovernor } from "../client-fx-physics/fx-quality.js";
import { siegeFireFxScript, siegeFireSourceFor } from "../client-fx-physics/siege-fire-recipes/fx-siege-fire.js";
import { fireSiegeForLaunchedAttacks } from "../client-battle-overlay/client-siege-live-attacks.js";
import { createAegisLockFxLayer } from "../client-map-3d-aegis-lock-fx/client-map-3d-aegis-lock-fx.js";
import { createRevealEmpireStatsFxLayer } from "../client-map-3d-reveal-empire-stats-fx/client-map-3d-reveal-empire-stats-fx.js";
import { createBombardFxLayer } from "../client-map-3d-bombard-fx/client-map-3d-bombard-fx.js";
import { isAfcModuleLanding } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { AFC_MODULE_TOUCHDOWN_MS } from "../client-afc-module-delivery/client-afc-module-landing-timeline.js";
import type { AfcModuleDeliveryFxLayer } from "../client-map-3d-afc-module-delivery-fx.js";
import type { AfcDropFxLayer } from "../client-map-3d-afc-drop-fx/client-map-3d-afc-drop-fx.js";
import type { AfcOverlayGroup } from "../client-map-3d-afc-module-family.js";
import { townGrowthDustSeed } from "../client-town-tier-upgrade-fx/client-town-tier-upgrade-fx.js";
import { expireTownTierUpgrades } from "../client-town-tier-upgrade-fx/client-town-tier-upgrade-detect.js";
import type { TownTierUpgradeFxLayer } from "../client-town-tier-upgrade-fx/client-map-3d-town-tier-upgrade-fx.js";
import type { WaystationOpenFxLayer } from "../client-waystation-holo-crates/holo-crate-open-fx-3d.js";
import { expireWaystationOpenings } from "../client-waystation-holo-crates/holo-crate-open-fx.js";
import type { SalvageDeliveryFxLayer } from "../client-salvage-delivery-fx/client-map-3d-salvage-delivery-fx.js";
import { salvageDeliveryFinished } from "../client-salvage-delivery-fx/client-salvage-delivery-fx.js";
import type { AnchoredFxRoot } from "../client-map-3d-anchored-fx/client-map-3d-anchored-fx-root.js";
import type { FloatingTextLayer } from "../client-map-3d-floating-text/client-map-3d-floating-text.js";
import { liveMusterCaptureLabels } from "../client-muster-capture/client-muster-capture.js";

const TILE_CENTER_OFFSET = 0.5;
const MARKER_RISE_ABOVE_HEIGHTFIELD = 0.012;
export const AEGIS_LOCK_FIELD_RADIUS_TILES = 30;
export const AEGIS_LOCK_FIELD_DURATION_MS = 15 * 60_000;

export type FxCastOverlayLayers = {
  aetherLanceFx: ReturnType<typeof createAetherPurgeFxLayer>;
  surveySweepFx: ReturnType<typeof createSurveySweepFxLayer>;
  surveySweepPingOverlay: ReturnType<typeof createSurveySweepPingOverlay>;
  siphonFx: ReturnType<typeof createSiphonFxLayer>;
  retortRecastFx: ReturnType<typeof createRetortRecastFxLayer>;
  revealEmpireFx: ReturnType<typeof createRevealEmpireFxLayer>;
  revealEmpireStatsFx: ReturnType<typeof createRevealEmpireStatsFxLayer>;
  bombardFx: ReturnType<typeof createBombardFxLayer>;
  siegeBombardFx: ReturnType<typeof createFxScriptLayer>;
  abilityFx: ReturnType<typeof createFxScriptLayer>;
  sovereignSiegeEngineStrikeFx: ReturnType<typeof createMonumentPulseFxLayer>;
  sovereignSiegeEngineShakeFx: ReturnType<typeof createCameraShakeFx>;
  imperialExchangeLevyFx: ReturnType<typeof createMonumentPulseFxLayer>;
  astralDockLaunchFx: ReturnType<typeof createRevealEmpireFxLayer>;
  aegisLockFx: ReturnType<typeof createAegisLockFxLayer>;
  unsettleFx: ReturnType<typeof createUnsettleFxLayer>;
  afcModuleDeliveryFx: AfcModuleDeliveryFxLayer;
  afcDropFx: AfcDropFxLayer;
  townTierUpgradeFx: TownTierUpgradeFxLayer;
  waystationOpenFx: WaystationOpenFxLayer;
  /** Imperial dropship + marching Ancillaries for salvage shipped to the Court (client-salvage-delivery-fx/). */
  salvageDeliveryFx: SalvageDeliveryFxLayer;
  /** "+N / −N manpower" over a captured muster flag (client-muster-capture/; 2D draws its own). */
  floatingText: FloatingTextLayer;
};

/** Burns further than this many tiles from the camera are not drawn. */
const SCORCH_VIEW_RADIUS = 48;

export type FxCastOverlayDeps = {
  readonly state: ClientState;
  // Scene-space anchor for toroidDelta placement — the last committed terrain
  // rebuild's origin (see client-map-3d.ts's sceneOrigin), NOT the live camera.
  readonly keyFor: (wx: number, wy: number) => string;
  readonly sceneOrigin: { camX: number; camY: number };
  readonly aetherBridgeTileSurfaceY: (wx: number, wy: number) => number;
  readonly afcOverlayGroup: AfcOverlayGroup;
  readonly afcPadSurfaceY: (wx: number, wy: number) => number;
  /** Parent of every one-shot effect layer below except surveySweepPingOverlay; spawn positions must be in its local space (fxXZ). */
  readonly anchoredFx: AnchoredFxRoot;
  readonly layers: FxCastOverlayLayers;
};

export type FxCastOverlaySyncs = {
  readonly syncAetherLanceFxQueue: () => void;
  readonly syncSurveySweepFxQueue: () => void;
  readonly syncSurveySweepPings: () => void;
  readonly syncSiphonFxQueue: () => void;
  readonly syncRetortRecastFxQueue: () => void;
  readonly syncRevealEmpireFxQueue: () => void;
  readonly syncRevealEmpireStatsFxQueue: () => void;
  readonly syncBombardFxQueue: () => void;
  readonly syncSiegeBombardFxQueue: () => void;
  readonly syncSovereignSiegeEngineStrikeFxQueue: () => void;
  readonly syncSovereignSiegeEngineStrikeShakeQueue: (nowMs: number) => void;
  readonly syncImperialExchangeLevyFxQueue: () => void;
  readonly syncUnsettleFxQueue: () => void;
  readonly syncAfcModuleDeliveryFxQueue: () => void;
  readonly syncAfcDropFxQueue: () => void;
  readonly syncAstralDockLaunchFxQueue: () => void;
  readonly syncAegisLockFxQueue: () => void;
  readonly syncTownTierUpgradeFxQueue: () => void;
  readonly syncMusterCaptureLabels: (epochMs: number) => void;
  /** The per-frame drains that run before the anchored fx root follows the scene origin, in that order. */
  readonly syncQueuesBeforeAnchorFollow: (nowMs: number) => void;
  /** Frees the 24 h scorch decal layer's geometry and shader. */
  readonly disposeScorchMarks: () => void;
};

export const createFxCastOverlaySyncs = (deps: FxCastOverlayDeps): FxCastOverlaySyncs => {
  const { state, sceneOrigin, aetherBridgeTileSurfaceY, afcOverlayGroup, afcPadSurfaceY, anchoredFx, layers } = deps;

  /** Tile centre measured from the current scene origin: only for things redrawn every frame (survey-sweep pings). */
  const originSceneXZ = (x: number, y: number): { sceneX: number; sceneZ: number } => ({
    sceneX: toroidDelta(sceneOrigin.camX, x, WORLD_WIDTH) + TILE_CENTER_OFFSET,
    sceneZ: toroidDelta(sceneOrigin.camY, y, WORLD_HEIGHT) + TILE_CENTER_OFFSET
  });
  /** Tile centre in the anchored fx root's local space: the only coordinates a one-shot effect may spawn at, so it stays on its tile when the camera pans. */
  const fxXZ = (x: number, y: number): { sceneX: number; sceneZ: number } => {
    const origin = originSceneXZ(x, y);
    const local = anchoredFx.toLocal(origin.sceneX, origin.sceneZ, sceneOrigin);
    return { sceneX: local.x, sceneZ: local.z };
  };

  const syncAetherLanceFxQueue = (): void => {
    while (state.aetherLanceFxQueue.length > 0) {
      const cast = state.aetherLanceFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.aetherLanceFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("aetherLance"));
    }
  };

  const syncSurveySweepFxQueue = (): void => {
    while (state.surveySweepFxQueue.length > 0) {
      const cast = state.surveySweepFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.surveySweepFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("surveySweep"));
    }
  };

  const syncSurveySweepPings = (): void => {
    const wallNowMs = Date.now();
    layers.surveySweepPingOverlay.beginFrame();
    // camX/camY here are only for the debug log line — pass the live camera, not the rebuild anchor.
    state.surveySweepPings = filterAndLogSurveySweepPings(state.surveySweepPings, wallNowMs, state.camX, state.camY, (x, y) => {
      const { sceneX, sceneZ } = originSceneXZ(x, y);
      return { sceneX, sceneZ, surfaceY: aetherBridgeTileSurfaceY(x, y) + MARKER_RISE_ABOVE_HEIGHTFIELD };
    });
    for (const ping of state.surveySweepPings) {
      const { sceneX, sceneZ } = originSceneXZ(ping.x, ping.y);
      layers.surveySweepPingOverlay.addPing(
        ping.kind,
        sceneX,
        sceneZ,
        aetherBridgeTileSurfaceY(ping.x, ping.y) + MARKER_RISE_ABOVE_HEIGHTFIELD,
        wallNowMs,
        ping.createdAt,
        ping.expiresAt
      );
    }
    layers.surveySweepPingOverlay.commit();
  };

  const syncSiphonFxQueue = (): void => {
    while (state.siphonFxQueue.length > 0) {
      const cast = state.siphonFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.siphonFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("siphon"));
    }
  };

  const syncRetortRecastFxQueue = (): void => {
    while (state.retortRecastFxQueue.length > 0) {
      const cast = state.retortRecastFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.retortRecastFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, cast.targetResource);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("retortRecast", cast));
    }
  };

  const syncRevealEmpireFxQueue = (): void => {
    while (state.revealEmpireFxQueue.length > 0) {
      const cast = state.revealEmpireFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.revealEmpireFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("revealEmpire"));
    }
  };

  const syncRevealEmpireStatsFxQueue = (): void => {
    while (state.revealEmpireStatsFxQueue.length > 0) {
      const cast = state.revealEmpireStatsFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.revealEmpireStatsFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("revealEmpireStats"));
    }
  };

  const syncBombardFxQueue = (): void => {
    while (state.bombardFxQueue.length > 0) {
      const cast = state.bombardFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.bombardFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, cast.tiles);
    }
  };

  const syncSiegeBombardFxQueue = (): void => {
    fireSiegeForLaunchedAttacks(state); // a siege structure fires when the attack launches, not only on a resolved clash
    while (state.siegeBombardFxQueue.length > 0) {
      const cast = state.siegeBombardFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      const surfaceY = aetherBridgeTileSurfaceY(cast.x, cast.y);
      // Scripts are centred on the battle tile; the firing structure is the shortest wrapped tile offset away (1 tile = 1 scene unit).
      const source = siegeFireSourceFor(cast, WORLD_WIDTH, WORLD_HEIGHT);
      const sourceRise = cast.fromX === undefined || cast.fromY === undefined ? 0 : aetherBridgeTileSurfaceY(cast.fromX, cast.fromY) - surfaceY;
      const script = siegeFireFxScript(cast.tier ?? "SIEGE_BATTERY", { source, sourceRise, view: "3d" });
      layers.siegeBombardFx.spawn(sceneX, sceneZ, surfaceY + MARKER_RISE_ABOVE_HEIGHTFIELD, script);
    }
  };

  const syncSovereignSiegeEngineStrikeFxQueue = (): void => {
    while (state.sovereignSiegeEngineChargeFxQueue.length > 0) {
      const cast = state.sovereignSiegeEngineChargeFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("sovereignSiegeEngineCharge"));
    }
    while (state.sovereignSiegeEngineStrikeFxQueue.length > 0) {
      const cast = state.sovereignSiegeEngineStrikeFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.sovereignSiegeEngineStrikeFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("sovereignSiegeEngineStrike"));
    }
  };

  const syncSovereignSiegeEngineStrikeShakeQueue = (nowMs: number): void => {
    while (state.sovereignSiegeEngineStrikeShakeQueue.length > 0) {
      state.sovereignSiegeEngineStrikeShakeQueue.shift();
      layers.sovereignSiegeEngineShakeFx.trigger(nowMs);
    }
  };

  const syncImperialExchangeLevyFxQueue = (): void => {
    while (state.imperialExchangeLevyFxQueue.length > 0) {
      const cast = state.imperialExchangeLevyFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.imperialExchangeLevyFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("imperialExchangeLevy"));
    }
  };

  const syncUnsettleFxQueue = (): void => {
    while (state.unsettleFxQueue.length > 0) {
      const cast = state.unsettleFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.unsettleFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("unsettle"));
    }
  };

  afcOverlayGroup.setLandingCheck((x, y, techId) => isAfcModuleLanding(state.afcModuleDeliveryFxQueue, x, y, techId, performance.now()) || layers.afcModuleDeliveryFx.isLanding(x, y, techId, performance.now()));
  const syncAfcModuleDeliveryFxQueue = (): void => {
    const nowMs = performance.now();
    if (state.afcModuleDeliveryFxQueue.length > 0) state.afcModuleDeliveryFxQueue = state.afcModuleDeliveryFxQueue.filter((delivery) => {
      const age = nowMs - delivery.queuedAt;
      if (age >= AFC_MODULE_TOUCHDOWN_MS) return false; // missed (2D, hidden tab): it is simply there now
      const attachment = afcOverlayGroup.attachmentFor(delivery.x, delivery.y, delivery.techId);
      // The socket is known once the terrain around the AFC is rebuilt, which can be after the camera gets there.
      if (!attachment) return true;
      const socket = anchoredFx.toLocal(attachment.x, attachment.z, sceneOrigin); // scene space, converted like any other spawn
      layers.afcModuleDeliveryFx.spawn(socket.x, socket.z, attachment.y, delivery.queuedAt, { techId: delivery.techId, yaw: attachment.yaw, worldX: delivery.x, worldY: delivery.y });
      return false;
    });
    afcOverlayGroup.settleLanded();
  };

  const syncAfcDropFxQueue = (): void => {
    while (state.afcJoinDropFxQueue.length > 0) {
      const drop = state.afcJoinDropFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(drop.x, drop.y);
      const key = deps.keyFor(drop.x, drop.y);
      const afc = state.tiles.get(key)?.afc;
      if (!afc || state.afcJoinDrop.startedAt !== drop.queuedAt) continue;
      // The drop's timeline is anchored at when it started, not at this drain, so 3D and 2D stay in step.
      layers.afcDropFx.spawn(sceneX, sceneZ, afcPadSurfaceY(drop.x, drop.y), drop.queuedAt, {
        worldX: drop.x,
        worldY: drop.y,
        moduleIds: afc.modules ?? [],
        padY: () => afcPadSurfaceY(drop.x, drop.y),
        isCurrent: () => {
          const current = state.tiles.get(key)?.afc;
          return current?.ownerId === afc.ownerId && current.activatedAt === afc.activatedAt;
        },
        hasPermanentModel: () => afcOverlayGroup.hasAt(drop.x, drop.y)
      });
    }
  };

  const syncAstralDockLaunchFxQueue = (): void => {
    while (state.astralDockLaunchFxQueue.length > 0) {
      const cast = state.astralDockLaunchFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.astralDockLaunchFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("astralDockLaunch"));
    }
  };

  const syncAegisLockFxQueue = (): void => {
    while (state.aegisLockFxQueue.length > 0) {
      const cast = state.aegisLockFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(cast.x, cast.y);
      layers.aegisLockFx.spawn(
        sceneX,
        sceneZ,
        aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD,
        AEGIS_LOCK_FIELD_RADIUS_TILES,
        AEGIS_LOCK_FIELD_DURATION_MS
      );
      layers.abilityFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(cast.x, cast.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, abilityFxScript("aegisLock"));
    }
  };

  const syncTownTierUpgradeFxQueue = (): void => {
    while (state.townTierUpgradeFxQueue.length > 0) {
      const upgrade = state.townTierUpgradeFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(upgrade.x, upgrade.y);
      const surfaceY = aetherBridgeTileSurfaceY(upgrade.x, upgrade.y) + MARKER_RISE_ABOVE_HEIGHTFIELD;
      // startedAt is wall-clock (shared with the 2D painter and the town growth); the layer ticks on performance.now().
      layers.townTierUpgradeFx.spawn(sceneX, sceneZ, surfaceY, upgrade.tier, performance.now() - Math.max(0, Date.now() - upgrade.startedAt), townGrowthDustSeed(upgrade.x, upgrade.y));
    }
    expireTownTierUpgrades(state, Date.now());
  };

  const syncWaystationOpenFxQueue = (): void => {
    expireWaystationOpenings(state, Date.now()); // finished while 2D was showing: don't build them just to drop them
    while (state.waystationOpenFxQueue.length > 0) {
      const opening = state.waystationOpenFxQueue.shift()!;
      const { sceneX, sceneZ } = fxXZ(opening.x, opening.y);
      // The layer keeps the entry: it holds while a reward card covers the map, then runs on the wall clock (shared with 2D).
      layers.waystationOpenFx.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(opening.x, opening.y) + MARKER_RISE_ABOVE_HEIGHTFIELD,
        opening, opening.x * 31 + opening.y);
    }
  };

  const syncSalvageDeliveryFxQueue = (): void => {
    while (state.salvageDeliveryFxQueue.length > 0) {
      const delivery = state.salvageDeliveryFxQueue.shift()!;
      // Queued while 2D was showing (or the tab was hidden) and already over: don't build a ship just to drop it.
      if (salvageDeliveryFinished(delivery.startedAt, Date.now())) continue;
      const { sceneX, sceneZ } = fxXZ(delivery.x, delivery.y);
      const surfaceY = aetherBridgeTileSurfaceY(delivery.x, delivery.y) + MARKER_RISE_ABOVE_HEIGHTFIELD;
      const marcherSurfaceY = delivery.marchers.map((m) =>
        aetherBridgeTileSurfaceY(Math.round(delivery.x + m.dx), Math.round(delivery.y + m.dy)) + MARKER_RISE_ABOVE_HEIGHTFIELD);
      // startedAt is wall-clock (shared with the 2D painter); the layer ticks on performance.now().
      layers.salvageDeliveryFx.spawn(sceneX, sceneZ, surfaceY, delivery, performance.now() - Math.max(0, Date.now() - delivery.startedAt), marcherSurfaceY);
    }
  };

  // Labels carry increasing ids: spawn each once, the floating-text layer animates it.
  let lastSpawnedMusterLabelId = 0;
  const syncMusterCaptureLabels = (epochMs: number): void => {
    for (const label of liveMusterCaptureLabels(state, epochMs)) {
      if (label.id <= lastSpawnedMusterLabelId) continue;
      lastSpawnedMusterLabelId = label.id;
      const { sceneX, sceneZ } = fxXZ(label.x, label.y);
      layers.floatingText.spawn(sceneX, sceneZ, aetherBridgeTileSurfaceY(label.x, label.y) + MARKER_RISE_ABOVE_HEIGHTFIELD, label.text, label.color);
    }
  };

  // 24 h burnt ground (client-scorch-marks.ts): explored tiles within view distance, in the anchored root's local space.
  const scorchMarks = createScorchMarkLayer3D(anchoredFx.group);
  const placeScorchMark = (x: number, y: number): ScorchMarkPlacement | undefined => {
    if (!state.tiles.has(deps.keyFor(x, y))) return undefined;
    if (Math.abs(toroidDelta(sceneOrigin.camX, x, WORLD_WIDTH)) > SCORCH_VIEW_RADIUS || Math.abs(toroidDelta(sceneOrigin.camY, y, WORLD_HEIGHT)) > SCORCH_VIEW_RADIUS) return undefined;
    const { sceneX, sceneZ } = fxXZ(x, y);
    return { sceneX, sceneZ, surfaceY: aetherBridgeTileSurfaceY(x, y) + MARKER_RISE_ABOVE_HEIGHTFIELD };
  };

  const syncQueuesBeforeAnchorFollow = (nowMs: number): void => {
    fxQualityGovernor().recordFrame(nowMs); // adaptive fx quality: paced against the 3D gate's 30fps still cadence (fx-quality.ts)
    scorchMarks.sync(liveScorchMarks(state, Date.now()), Date.now(), placeScorchMark);
    syncAetherLanceFxQueue();
    syncSurveySweepFxQueue();
    syncSurveySweepPings();
    syncSiphonFxQueue();
    syncRetortRecastFxQueue();
    syncRevealEmpireFxQueue();
    syncRevealEmpireStatsFxQueue();
    syncBombardFxQueue();
    syncSiegeBombardFxQueue();
    syncSovereignSiegeEngineStrikeFxQueue();
    syncSovereignSiegeEngineStrikeShakeQueue(nowMs);
    syncImperialExchangeLevyFxQueue();
    syncAstralDockLaunchFxQueue();
    syncWaystationOpenFxQueue();
    syncSalvageDeliveryFxQueue();
    syncMusterCaptureLabels(Date.now()); // epoch ms, like the labels' startedAt
  };

  return {
    syncQueuesBeforeAnchorFollow,
    disposeScorchMarks: scorchMarks.dispose,
    syncMusterCaptureLabels,
    syncTownTierUpgradeFxQueue,
    syncAetherLanceFxQueue,
    syncSurveySweepFxQueue,
    syncSurveySweepPings,
    syncSiphonFxQueue,
    syncRetortRecastFxQueue,
    syncRevealEmpireFxQueue,
    syncRevealEmpireStatsFxQueue,
    syncBombardFxQueue,
    syncSiegeBombardFxQueue,
    syncSovereignSiegeEngineStrikeFxQueue,
    syncSovereignSiegeEngineStrikeShakeQueue,
    syncImperialExchangeLevyFxQueue,
    syncUnsettleFxQueue,
    syncAfcModuleDeliveryFxQueue,
    syncAfcDropFxQueue,
    syncAstralDockLaunchFxQueue,
    syncAegisLockFxQueue
  };
};
