import { AnimationMixer, MeshStandardMaterial, Object3D, Quaternion, Scene, SkinnedMesh, Vector3, type AnimationAction, type Texture } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  firstSkinnedMesh,
  loadPopupMarineTemplate,
  MARINE_CLIP_NAMES,
  type PopupMarineTemplate
} from "./client-map-3d-popup-marine/popup-marine-asset.js";
import { MARINE_MODEL_SCALE } from "./client-map-3d-popup-marine/popup-marine-timeline.js";
import { marineModelFallbacks, marineModelFor, marineModelSurfaceMasked, type MarineModelKey } from "./client-map-3d-popup-marine/popup-marine-gear.js";
import { createMarineMaterial } from "./client-map-3d-popup-marine/popup-marine-material.js";
import { patrolPoseAt, SOLDIERS_PER_TILE, type PatrolArea } from "./client-map-3d-planetary-defense-patrol.js";
import { PLANETARY_DEFENSE_ARMOR_COLOR, PLANETARY_DEFENSE_SQUAD_GEAR } from "./client-planetary-defense-style.js";
import { createUnitMotionGate, type UnitMotionGate } from "./client-map-3d-unit-motion-gate/client-map-3d-unit-motion-gate.js";
import { createInsurgentInsigniaOverlay } from "./client-map-3d-insurgent-insignia-overlay.js";
import { isPlanetaryDefenseCampTile, patrolAreaForCamp, planetaryDefenseCampKind } from "./client-planetary-defense-style.js";
import { createPlanetaryDefenseCampOverlay } from "./client-map-3d-planetary-defense-camp/planetary-defense-camp-overlay.js";

// Insurgent camp marker: a pair of dark-grey-armored soldiers patrolling
// each camp tile ("barbarian" / "Planetary Defense" are still the internal
// names; players see "Insurgents" — garrisons of the planet's own defense
// force that survived the Court's purge). The camp's frontier instead gets
// the faint raised-fist mark (client-map-3d-insurgent-insignia-overlay.ts),
// which this overlay owns so both share one clear/commit/dispose lifecycle.
// So is the camp's own structure (client-map-3d-planetary-defense-camp/):
// the outpost on open land, or only the war banner over a captured town or
// dock.
// Replaces the earlier Voidcrystal Colossus monster.
//
// The soldiers are the Planetary Defense sentry model the battle overlay
// (popup-marine-overlay-fx.ts) and the march (client-map-3d-muster-transit-
// overlay.ts) give any Planetary Defense squad (PLANETARY_DEFENSE_SQUAD_GEAR
// -> marineModelFor), in the same material, tinted
// PLANETARY_DEFENSE_ARMOR_COLOR. That is deliberate: syncBattleOverlayFx
// tints any Planetary Defense side of a real fight with the same armor color,
// so when combat happens the squad that marches out and fights IS these
// soldiers. If the sentry fails to load they fall back to the standard
// marine, as the battle squad does (marineModelFallbacks).
//
// While a tile is engaged in a battle (as its origin or target — see
// client-map-3d-planetary-defense-engagement.ts), its patrol is hidden so
// the battle squad stands in for it instead of the same soldiers appearing
// twice.
//
// There is no discrete "barbarian unit" server-side — territory changes
// tile by tile. As before, a capture is synthesized by diffing which tile
// keys are barbarian-owned between rebuilds: a tile that drops out while an
// adjacent one appears is read as that patrol moving across, and its pooled
// slot jogs (PistolRun) from where it stood to its new patrol route instead
// of popping. A move into an engaged (fought-over) tile skips the jog —
// the battle squad already showed the advance — and the patrol simply
// appears there once the fight ends. Otherwise each soldier walks
// (PistolWalk) between waypoints inside its tile and pauses (PistolIdle).
//
// On a slow device or with OS reduced motion (see client-map-3d-unit-motion-
// gate.ts) the soldiers instead stand still at a fixed spot in their tile:
// posed once when the slot is placed, then skipped every frame, and a
// capture move just re-places them on the new tile with no jog.
const MAX_RENDERED_TILES = 32;
export const MOVE_DURATION_MS = 3500;
const UP_AXIS = new Vector3(0, 1, 0);
const CLIP_PHASE_STEP = 0.43;

type TileKey = string;
type Stance = "walk" | "stand" | "run";

type Soldier = {
  root: Object3D;
  material: MeshStandardMaterial;
  mixer: AnimationMixer;
  actions: Partial<Record<Stance, AnimationAction>>;
  phase: number;
};

type Slot = {
  soldiers: Soldier[];
  inUse: boolean;
  tileKey: TileKey;
  worldX: number;
  worldZ: number;
  surfaceY: number;
  wx: number;
  wy: number;
  // Where this camp's soldiers patrol (patrolAreaForCamp); undefined = disc.
  area: PatrolArea | undefined;
  // Per-soldier world positions (current camera frame) the current move
  // started from; undefined when not moving between tiles. moveStartAt is
  // stamped lazily on tick()'s own clock.
  moveFrom: Array<{ x: number; z: number }> | undefined;
  moveStartAt: number | undefined;
  // Standing-still mode only: the soldiers are already posed at this slot's
  // current spot, so the frame can skip them.
  stillPosed: boolean;
};

export type PlanetaryDefenseOverlay = {
  readonly clear: () => void;
  readonly addInstance: (tileKey: TileKey, worldX: number, worldZ: number, surfaceY: number, wx: number, wy: number, area?: PatrolArea) => void;
  /** An Insurgent FRONTIER tile: the flat insignia, no soldiers. */
  readonly addFrontierInsignia: (worldX: number, worldZ: number, flatOverlayY: number) => void;
  /**
   * One Insurgent-owned land tile: a camp (SETTLED) gets the patrol, any other
   * known ownership state the frontier mark, an unknown state nothing. Returns
   * what was placed so the caller can add a camp's contact shadow.
   */
  readonly addTile: (tile: InsurgentTileState, tileKey: TileKey, at: InsurgentTilePlacement) => "camp" | "mark" | undefined;
  readonly commit: () => void;
  readonly tick: (nowMs: number, engagedTileKeys?: ReadonlySet<string>) => void;
  readonly dispose: () => void;
};

export type InsurgentTileState = {
  readonly ownerId?: string | null;
  readonly ownershipState?: string | null;
  readonly town?: unknown;
  readonly townType?: string | undefined;
  readonly dockId?: string | undefined;
};
export type InsurgentTilePlacement = {
  readonly worldX: number; readonly worldZ: number; readonly surfaceY: number; readonly flatOverlayY: number; readonly wx: number; readonly wy: number;
};

const isAdjacent = (aWx: number, aWy: number, bWx: number, bWy: number): boolean =>
  Math.abs(aWx - bWx) <= 1 && Math.abs(aWy - bWy) <= 1 && (aWx !== bWx || aWy !== bWy);

const MAX_CAMP_MODELS = 256;

const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2;

// The model every Planetary Defense squad wears, best first.
const PATROL_MODELS: readonly MarineModelKey[] = marineModelFallbacks(marineModelFor(PLANETARY_DEFENSE_SQUAD_GEAR));

// The battle marine's material (createMarineMaterial, surface mask included
// for a masked model), fixed to the armor color.
const buildMaterial = (model: MarineModelKey, envMap: Texture | undefined): MeshStandardMaterial => {
  const material = createMarineMaterial(marineModelSurfaceMasked(model), envMap);
  material.color.set(PLANETARY_DEFENSE_ARMOR_COLOR);
  return material;
};

// The first of `models` that loads, with its key; rejects only if none do.
const loadFirstTemplate = async (models: readonly MarineModelKey[]): Promise<{ model: MarineModelKey; template: PopupMarineTemplate }> => {
  let lastError: unknown = new Error("no marine model to load");
  for (const model of models) {
    try {
      return { model, template: await loadPopupMarineTemplate(model) };
    } catch (err) {
      lastError = err;
      console.error(`popup-marine ${model} model failed to load; Insurgent patrols fall back to the next model`, err);
    }
  }
  throw lastError;
};

export const createPlanetaryDefenseOverlay = (
  scene: Scene,
  motionGate: UnitMotionGate = createUnitMotionGate(),
  maxInsigniaTiles = 4096,
  // What the sentry's bare-metal highlights reflect (the shared building
  // environment map, as the battle overlay gets it).
  envMap?: Texture
): PlanetaryDefenseOverlay => {
  const insignia = createInsurgentInsigniaOverlay(scene, maxInsigniaTiles);
  // Camps are a few dozen per map, not a tile budget: cap the instance buffers.
  const camps = createPlanetaryDefenseCampOverlay(scene, Math.min(maxInsigniaTiles, MAX_CAMP_MODELS));
  let disposed = false;
  let pool: Slot[] = [];
  const byTileKey = new Map<TileKey, Slot>();

  const makeSoldier = (template: PopupMarineTemplate, model: MarineModelKey, index: number): Soldier => {
    const root = cloneSkinned(template.root) as Object3D;
    const material = buildMaterial(model, envMap);
    const mesh = firstSkinnedMesh(root);
    mesh.material = material;
    mesh.frustumCulled = false;
    root.visible = false;
    root.scale.setScalar(MARINE_MODEL_SCALE);
    const mixer = new AnimationMixer(root);
    const actionFor = (clipName: string): AnimationAction | undefined => {
      const clip = template.clips.get(clipName);
      if (!clip) return undefined;
      const action = mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      return action;
    };
    const actions: Partial<Record<Stance, AnimationAction>> = {};
    const walk = actionFor("PistolWalk");
    const stand = actionFor(MARINE_CLIP_NAMES.stand);
    const run = actionFor(MARINE_CLIP_NAMES.run);
    if (walk) actions.walk = walk;
    if (stand) actions.stand = stand;
    if (run) actions.run = run;
    scene.add(root);
    return { root, material, mixer, actions, phase: index * CLIP_PHASE_STEP };
  };

  const makeSlot = (template: PopupMarineTemplate, model: MarineModelKey, slotIndex: number): Slot => ({
    soldiers: Array.from({ length: SOLDIERS_PER_TILE }, (_, i) => makeSoldier(template, model, slotIndex * SOLDIERS_PER_TILE + i)),
    inUse: false,
    tileKey: "",
    worldX: 0,
    worldZ: 0,
    surfaceY: 0,
    wx: 0,
    wy: 0,
    area: undefined,
    moveFrom: undefined,
    moveStartAt: undefined,
    stillPosed: false
  });

  loadFirstTemplate(PATROL_MODELS)
    .then(({ model, template }) => {
      if (disposed) return;
      pool = Array.from({ length: MAX_RENDERED_TILES }, (_, i) => makeSlot(template, model, i));
    })
    .catch((err: unknown) => {
      // Nothing renders rather than crashing the 3D map.
      console.error("popup-marine model failed to load; Insurgent camps will not render soldiers", err);
    });

  type Pending = { tileKey: TileKey; worldX: number; worldZ: number; surfaceY: number; wx: number; wy: number; area?: PatrolArea | undefined };
  let pendingTiles: Pending[] = [];

  const clear = (): void => {
    pendingTiles = [];
    insignia.clear();
    camps.clear();
  };

  const addInstance = (tileKey: TileKey, worldX: number, worldZ: number, surfaceY: number, wx: number, wy: number, area?: PatrolArea): void => {
    pendingTiles.push({ tileKey, worldX, worldZ, surfaceY, wx, wy, area });
  };

  const hideSlot = (slot: Slot): void => {
    for (const soldier of slot.soldiers) soldier.root.visible = false;
    slot.stillPosed = false;
  };

  const resetMove = (slot: Slot): void => {
    slot.moveFrom = undefined;
    slot.moveStartAt = undefined;
  };

  const assign = (slot: Slot, tile: Pending): void => {
    slot.tileKey = tile.tileKey;
    slot.worldX = tile.worldX;
    slot.worldZ = tile.worldZ;
    slot.surfaceY = tile.surfaceY;
    slot.wx = tile.wx;
    slot.wy = tile.wy;
    slot.area = tile.area;
    slot.stillPosed = false;
    byTileKey.set(tile.tileKey, slot);
  };

  const commit = (): void => {
    insignia.commit();
    camps.commit();
    if (pool.length === 0) {
      pendingTiles = [];
      return;
    }
    const nextKeys = new Set(pendingTiles.map((p) => p.tileKey));
    const previousSlots = new Map(byTileKey);
    const departed = [...previousSlots.values()].filter((slot) => !nextKeys.has(slot.tileKey));
    const arrived = pendingTiles.filter((p) => !previousSlots.has(p.tileKey));

    // Tiles present in both rebuilds keep their slot, but world positions are
    // camera-window-relative (toroidal recentering on every rebuild), so
    // refresh them — and shift an in-progress move's start points by the
    // same delta so it doesn't drift off its route while the camera pans.
    for (const pending of pendingTiles) {
      const existing = previousSlots.get(pending.tileKey);
      if (!existing) continue;
      const deltaX = pending.worldX - existing.worldX;
      const deltaZ = pending.worldZ - existing.worldZ;
      existing.worldX = pending.worldX;
      existing.worldZ = pending.worldZ;
      existing.surfaceY = pending.surfaceY;
      existing.wx = pending.wx;
      existing.wy = pending.wy;
      existing.area = pending.area;
      existing.stillPosed = false;
      for (const from of existing.moveFrom ?? []) {
        from.x += deltaX;
        from.z += deltaZ;
      }
    }

    // Pair each departed tile with an adjacent arrived one and move that
    // patrol across instead of despawn+spawn (a cosmetic tell, not a claim
    // about which server-side capture happened).
    const arrivedRemaining = [...arrived];
    for (const slot of departed) {
      byTileKey.delete(slot.tileKey);
      const matchIdx = arrivedRemaining.findIndex((a) => isAdjacent(slot.wx, slot.wy, a.wx, a.wy));
      if (matchIdx === -1) {
        slot.inUse = false;
        resetMove(slot);
        hideSlot(slot);
        continue;
      }
      const dest = arrivedRemaining.splice(matchIdx, 1)[0]!;
      resetMove(slot);
      // Start from where the soldiers were last drawn. Those positions are in
      // the previous rebuild's camera frame; this rebuild may have recentered
      // it, so shift them by the frame delta (the departed tile isn't in this
      // rebuild to diff against, so derive it from the adjacent destination:
      // its old-frame position is the origin's plus their tile offset).
      // Soldiers that weren't drawn (hidden during a fight) have no reliable
      // last position and simply appear on the new tile's patrol.
      const frameDx = dest.worldX - (slot.worldX + (dest.wx - slot.wx));
      const frameDz = dest.worldZ - (slot.worldZ + (dest.wy - slot.wy));
      if (slot.soldiers.every((s) => s.root.visible)) {
        slot.moveFrom = slot.soldiers.map((s) => ({ x: s.root.position.x + frameDx, z: s.root.position.z + frameDz }));
      }
      assign(slot, dest);
    }

    for (const spawn of arrivedRemaining) {
      if (byTileKey.has(spawn.tileKey)) continue;
      const free = pool.find((s) => !s.inUse);
      if (!free) break; // at MAX_RENDERED_TILES, silently drop like other capped overlays
      free.inUse = true;
      resetMove(free);
      assign(free, spawn);
    }
    pendingTiles = [];
  };

  const tmpQuat = new Quaternion();

  const pose = (soldier: Soldier, stance: Stance, nowMs: number): void => {
    for (const [name, action] of Object.entries(soldier.actions) as Array<[Stance, AnimationAction]>) {
      action.setEffectiveWeight(name === stance ? 1 : 0);
      const duration = action.getClip().duration;
      action.time = duration > 0 ? (nowMs * 0.001 + soldier.phase) % duration : 0;
    }
    soldier.mixer.update(0);
  };

  const placeSoldier = (soldier: Soldier, slot: Slot, x: number, z: number, yaw: number, stance: Stance, poseAtMs: number): void => {
    soldier.root.position.set(x, slot.surfaceY, z);
    tmpQuat.setFromAxisAngle(UP_AXIS, yaw);
    soldier.root.quaternion.copy(tmpQuat);
    soldier.root.visible = true;
    pose(soldier, stance, poseAtMs);
    soldier.root.updateMatrixWorld(true);
  };

  // Standing-still mode: each soldier stands where the patrol would put it at
  // t=0, idle pose, no jog. Posed once per placement, then left alone.
  const standStill = (slot: Slot): void => {
    resetMove(slot);
    if (slot.stillPosed) return;
    for (let i = 0; i < slot.soldiers.length; i += 1) {
      const spot = patrolPoseAt(slot.wx, slot.wy, i, 0, slot.area);
      placeSoldier(slot.soldiers[i]!, slot, slot.worldX + spot.offsetX, slot.worldZ + spot.offsetZ, spot.yaw, "stand", 0);
    }
    slot.stillPosed = true;
  };

  const tick = (nowMs: number, engagedTileKeys?: ReadonlySet<string>): void => {
    motionGate.recordFrame(nowMs);
    const animate = motionGate.shouldAnimate();
    for (const slot of byTileKey.values()) {
      if (engagedTileKeys?.has(slot.tileKey)) {
        // The battle squad represents this patrol right now; when it ends,
        // the soldiers are simply back on patrol at this tile.
        resetMove(slot);
        hideSlot(slot);
        continue;
      }
      if (!animate) {
        standStill(slot);
        continue;
      }
      slot.stillPosed = false;
      if (slot.moveFrom && slot.moveStartAt === undefined) slot.moveStartAt = nowMs;
      const moveT =
        slot.moveFrom && slot.moveStartAt !== undefined ? Math.min(1, Math.max(0, (nowMs - slot.moveStartAt) / MOVE_DURATION_MS)) : 1;
      for (let i = 0; i < slot.soldiers.length; i += 1) {
        const soldier = slot.soldiers[i]!;
        const patrol = patrolPoseAt(slot.wx, slot.wy, i, nowMs, slot.area);
        let x = slot.worldX + patrol.offsetX;
        let z = slot.worldZ + patrol.offsetZ;
        let yaw = patrol.yaw;
        let stance: Stance = patrol.walking ? "walk" : "stand";
        const from = slot.moveFrom?.[i];
        if (from && moveT < 1) {
          // Jog toward the live patrol position so arrival hands off to the
          // patrol without a pop.
          const t = easeInOutSine(moveT);
          const dx = x - from.x;
          const dz = z - from.z;
          x = from.x + dx * t;
          z = from.z + dz * t;
          if (dx !== 0 || dz !== 0) yaw = Math.atan2(dx, dz);
          stance = "run";
        }
        placeSoldier(soldier, slot, x, z, yaw, stance, nowMs);
      }
      if (moveT >= 1) resetMove(slot);
    }
  };

  const dispose = (): void => {
    disposed = true;
    insignia.dispose();
    camps.dispose();
    for (const slot of pool) {
      for (const soldier of slot.soldiers) {
        soldier.mixer.stopAllAction();
        soldier.mixer.uncacheRoot(soldier.root);
        scene.remove(soldier.root);
        soldier.root.traverse((child) => {
          if (child instanceof SkinnedMesh) child.geometry.dispose();
        });
        soldier.material.dispose();
      }
    }
    pool = [];
    byTileKey.clear();
  };

  const addTile = (tile: InsurgentTileState, tileKey: TileKey, at: InsurgentTilePlacement): "camp" | "mark" | undefined => {
    if (isPlanetaryDefenseCampTile(tile)) {
      const kind = planetaryDefenseCampKind(tile);
      addInstance(tileKey, at.worldX, at.worldZ, at.surfaceY, at.wx, at.wy, patrolAreaForCamp(kind));
      camps.addCamp(kind, at.worldX, at.worldZ, at.surfaceY, typeof tile.dockId === "string" && tile.dockId.length > 0);
      return "camp";
    }
    if (!tile.ownershipState) return undefined;
    insignia.addInstance(at.worldX, at.worldZ, at.flatOverlayY);
    return "mark";
  };

  return { clear, addInstance, addFrontierInsignia: insignia.addInstance, addTile, commit, tick, dispose };
};
