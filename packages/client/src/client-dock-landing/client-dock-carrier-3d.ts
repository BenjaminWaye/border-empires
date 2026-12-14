import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Scene, type Texture } from "three";
import { WATER_SURFACE_Y } from "../client-map-3d-water-surface.js";
import { applyBuildingEnvMap } from "../client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { clamp01 } from "../client-map-3d-popup-marine/popup-marine-timeline.js";
import { landingCarrierPose, landingCarrierScenePoint } from "./client-dock-landing.js";
import type { BattleOverlayRenderEntry, BattleOverlaySkirmishEntry } from "./client-battle-render-types.js";
import {
  buildCarrierHull, buildCarrierRamp, buildRadarDish, CARRIER_HINGE, CARRIER_RADAR, CARRIER_STERN_Z,
  createArmorTexture, createDeckTexture, createHazardTexture, createWakeTexture, type CarrierPartKey, type CarrierRampKey
} from "./client-dock-carrier-model.js";

type CarrierBattle = BattleOverlayRenderEntry | BattleOverlaySkirmishEntry;
const MAX_CARRIERS = 16;
const WAKE_LENGTH = 1.2;
// Route speed (tiles/s) at which the wake and bow lift reach full strength.
const FULL_WAY_TILES_PER_S = 1.5;

/** How hard the carrier is driving: its route speed while sailing, nothing before it leaves or once alongside. */
const carrierWay = (route: ReadonlyArray<{ x: number; z: number }>, sailMs: number, elapsedMs: number): number => {
  if (elapsedMs < 0 || elapsedMs >= sailMs || route.length < 2) return 0;
  let length = 0;
  for (let i = 1; i < route.length; i += 1) length += Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.z - route[i - 1]!.z);
  return clamp01(length / (Math.max(1, sailMs) / 1000) / FULL_WAY_TILES_PER_S);
};

type Carrier = { root: Group; body: Group; hinge: Group; dish: Mesh; accent: MeshStandardMaterial; wake: Mesh; wakeMaterial: MeshBasicMaterial };

/** Fixed pool, updated from tile coordinates every frame just like the marines. Model: client-dock-carrier-model.ts. */
export function createDockCarrierOverlay(scene: Scene, envMap?: Texture): {
  tick: (battles: readonly CarrierBattle[], nowMs: number) => void;
  clear: () => void;
  dispose: () => void;
} {
  const hull = buildCarrierHull();
  const ramp = buildCarrierRamp();
  const dishGeometry = buildRadarDish();
  const wakeGeometry = new PlaneGeometry(0.34, WAKE_LENGTH);
  wakeGeometry.rotateX(-Math.PI / 2);
  // Near (stern) edge at the mesh origin, so scaling the mesh lengthens the wake aft and never pulls it under the hull.
  // The wake texture is unflipped: uv v = 0 (its bright row) is that near edge.
  wakeGeometry.translate(0, 0, -WAKE_LENGTH / 2);
  const textures: Texture[] = [];
  const keep = (texture: Texture | null): Texture | null => { if (texture) textures.push(texture); return texture; };
  const armorMap = keep(createArmorTexture());
  const deckMap = keep(createDeckTexture());
  const hazardMap = keep(createHazardTexture());
  const wakeMap = keep(createWakeTexture());
  const standard = (color: string, roughness: number, metalness: number, map: Texture | null = null, extra: Partial<{ emissive: string; emissiveIntensity: number }> = {}): MeshStandardMaterial => {
    const made = new MeshStandardMaterial({ color: map ? "#ffffff" : color, map, roughness, metalness, ...extra });
    applyBuildingEnvMap(made, envMap);
    return made;
  };
  const hullMaterials: Record<Exclude<CarrierPartKey, "accent">, MeshStandardMaterial> = {
    armor: standard("#5d6b75", 0.55, 0.4, armorMap),
    metal: standard("#2a343b", 0.5, 0.55),
    trim: standard("#9aa7b0", 0.35, 0.6),
    deck: standard("#2a333a", 0.75, 0.3, deckMap),
    glass: standard("#0d2a33", 0.15, 0.3, null, { emissive: "#58d6ff", emissiveIntensity: 1.3 }),
    glow: standard("#ffffff", 0.4, 0, null, { emissive: "#9fe6ff", emissiveIntensity: 1.6 })
  };
  const rampMaterials: Record<CarrierRampKey, MeshStandardMaterial> = {
    armor: hullMaterials.armor,
    metal: hullMaterials.metal,
    hazard: standard("#e3b326", 0.6, 0.3, hazardMap)
  };
  // The dish is an open shell that turns: both faces must render.
  const dishMaterial = hullMaterials.trim.clone();
  dishMaterial.side = DoubleSide;
  const shared = [...Object.values(hullMaterials), rampMaterials.hazard, dishMaterial];

  const mesh = (geometry: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, parent: Group, shadow = true): Mesh => {
    const made = new Mesh(geometry, material);
    made.castShadow = shadow;
    made.receiveShadow = shadow;
    parent.add(made);
    return made;
  };

  const carriers: Carrier[] = Array.from({ length: MAX_CARRIERS }, () => {
    // root: position + heading (one per carrier, directly in the scene). body: bob, squat and roll.
    const root = new Group(); root.name = "dock-assault-carrier"; root.visible = false;
    const body = new Group(); root.add(body);
    const accent = new MeshStandardMaterial({ color: "#8bd5ff", emissive: "#8bd5ff", emissiveIntensity: 1.1, roughness: 0.4 });
    applyBuildingEnvMap(accent, envMap);
    for (const key of Object.keys(hullMaterials) as Array<keyof typeof hullMaterials>) mesh(hull[key], hullMaterials[key], body, key !== "glow" && key !== "glass");
    mesh(hull.accent, accent, body, false);
    const hinge = new Group(); hinge.position.set(0, CARRIER_HINGE.y, CARRIER_HINGE.z); body.add(hinge);
    for (const key of Object.keys(rampMaterials) as CarrierRampKey[]) mesh(ramp[key], rampMaterials[key], hinge);
    const dish = mesh(dishGeometry, dishMaterial, body);
    dish.position.set(CARRIER_RADAR.x, CARRIER_RADAR.y, CARRIER_RADAR.z);
    const wakeMaterial = new MeshBasicMaterial({ toneMapped: false, map: wakeMap, color: "#eef9ff", transparent: true, depthWrite: false, side: DoubleSide, opacity: 0 });
    const wake = mesh(wakeGeometry, wakeMaterial, root, false);
    wake.position.set(0, 0.004, CARRIER_STERN_Z + 0.03);
    wake.renderOrder = 2;
    scene.add(root);
    return { root, body, hinge, dish, accent, wake, wakeMaterial };
  });

  const clear = (): void => { for (const carrier of carriers) carrier.root.visible = false; };
  const tick = (battles: readonly CarrierBattle[], nowMs: number): void => {
    clear(); let slot = 0;
    for (const battle of battles) {
      if (!battle.landing) continue;
      const carrier = carriers[slot++]; if (!carrier) break;
      const landing = battle.landing;
      const pose = landingCarrierPose(landing, nowMs);
      const way = carrierWay(landing.route, landing.sailMs, nowMs - landing.startAt);
      carrier.root.visible = true;
      const beachT = clamp01((nowMs - landing.startAt - landing.sailMs * 0.8) / (landing.sailMs * 0.2));
      const surfaceY = WATER_SURFACE_Y + (battle.tgtSurfaceY - WATER_SURFACE_Y) * beachT;
      const point = landingCarrierScenePoint(battle.tgtWorldX, battle.tgtWorldZ, pose);
      carrier.root.position.set(point.x, surfaceY, point.z);
      carrier.root.rotation.y = pose.yaw;
      // Afloat it rides the swell and lifts its bow under power; beached it sits still.
      const afloat = 1 - beachT;
      // Phase from the battle, not the pool slot, so a carrier doesn't jump when an earlier battle ends.
      const swell = nowMs / 1000 + (battle.hashSeed % 97) * 0.37;
      carrier.body.position.y = Math.sin(swell * 2.4) * 0.006 * afloat;
      carrier.body.rotation.set((-0.05 * way + Math.sin(swell * 1.7) * 0.015) * afloat, 0, Math.sin(swell * 1.2) * 0.02 * afloat);
      // Closed vertical bow door lowers to a gently sloping beach ramp.
      carrier.hinge.rotation.x = -Math.PI / 2 + pose.rampOpen * (Math.PI / 2 + 0.18);
      carrier.dish.rotation.y = nowMs / 700;
      carrier.wake.visible = afloat > 0.05 && way > 0;
      // Any carrier under way shows a wake; faster crossings churn harder.
      carrier.wakeMaterial.opacity = (0.45 + 0.5 * way) * afloat;
      carrier.wake.scale.set(1, 1, 0.4 + way * 0.6);
      carrier.accent.color.set(battle.attackerColor); carrier.accent.emissive.set(battle.attackerColor);
    }
  };
  return { tick, clear, dispose: () => {
    for (const carrier of carriers) { scene.remove(carrier.root); carrier.accent.dispose(); carrier.wakeMaterial.dispose(); }
    for (const geometry of [...Object.values(hull), ...Object.values(ramp), dishGeometry, wakeGeometry]) geometry.dispose();
    for (const material of shared) material.dispose();
    for (const texture of textures) texture.dispose();
  } };
}
