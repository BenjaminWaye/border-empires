// One-shot "a Module arrives at your AFC" sequence (docs/manifest-afc-module-delivery-animation-plan.md,
// "Update 2026-12-27"): the module's own model falls wrapped in a re-entry
// streak, brakes on its thrusters to a near-hover over its socket, drops the
// last stretch, then lands in a flash/shockwave/dust cloud with a lingering
// warm glow standing in for "the module powering on". Timing comes from
// client-afc-module-landing-timeline.ts; the permanent model takes over at
// touchdown (AfcOverlayGroup.settleLanded). Built entirely from techniques already used elsewhere in this
// codebase -- no custom shaders, no new geometry types:
//   - the concentric tapered-cylinder "beam that grows as it descends"
//     trick from popup-marine-strike-fx.ts
//   - a CanvasTexture radial-gradient Sprite for glow, exactly like
//     client-map-3d-aether-bridge-pylon-overlay.ts's aura sprite
//   - the impact ring/flash + staggered rising/drifting smoke puffs from
//     client-map-3d-bombard-fx.ts
// The one new ingredient is a vertical (not radial) gradient CanvasTexture
// mapped onto the streak's own cylinder UVs (V runs 0..1 along the
// height already), giving a white-hot-near-the-object-cooling-into-the-
// trail look for a few hundred bytes of texture instead of a shader.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  RingGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Object3D,
  type Texture
} from "three";
import { AFC_MODULE_DESCENT_MS, AFC_MODULE_LEAD_MS, AFC_MODULE_TOUCHDOWN_MS, afcModuleBrakeIntensity, afcModuleHeight, afcModuleStreakAlpha, isAfcModuleFalling } from "./client-afc-module-delivery/client-afc-module-landing-timeline.js";
import { createAfcModuleModel } from "./client-map-3d-afc-module-family.js";

const DROP_HEIGHT = 3.2;
const STREAK_LENGTH = 1.8;
/** The streak and its glow start inside the hull, above its base. */
const HULL_CENTRE = 0.15;
const IMPACT_FLASH_MS = 160;
const SHOCKWAVE_MS = 900;
const SMOKE_MS = 1600;
const REVEAL_GLOW_MS = 1400; // starts at impact, glows through the smoke as it thins
const TOTAL_MS = AFC_MODULE_TOUCHDOWN_MS + Math.max(SHOCKWAVE_MS, SMOKE_MS, REVEAL_GLOW_MS) + 50;

const EMBER_COUNT = 5;
// A thin skirt of dust that rolls out from the socket and stays below the module: the module just landed is what
// the player is here to see, so nothing may cover it.
const SMOKE_PUFF_COUNT = 16;
const SMOKE_SPREAD_RADIUS = 0.8;
const SMOKE_DRIFT_HEIGHT = 0.12;
const SMOKE_PEAK_OPACITY = 0.3;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeIn = (t: number): number => t * t;
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

const setOpacity = (material: Mesh["material"] | Sprite["material"], opacity: number): void => {
  if (Array.isArray(material)) return;
  (material as MeshBasicMaterial | SpriteMaterial).opacity = clamp01(opacity);
};

/** Vertical gradient for the streak: white-hot near the falling end (v=0,
 * the cylinder's base) cooling through amber to a smoky fade at the
 * trailing end (v=1, the top). Built once, shared by every entry. */
export const makeStreakTexture = (): CanvasTexture | null => {
  if (typeof document === "undefined") return null;
  const w = 8;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.22, "rgba(255,214,140,0.9)");
  grad.addColorStop(0.55, "rgba(255,140,60,0.55)");
  grad.addColorStop(1, "rgba(120,60,30,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

/** Radial glow, reused for both the streak's head and the post-landing
 * reveal glow (different colors/opacities via each Sprite's own tint). */
export const makeGlowTexture = (): CanvasTexture | null => {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.4, "rgba(255,190,110,0.55)");
  grad.addColorStop(1, "rgba(255,140,60,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

/** Soft grey puff: opaque core fading to nothing, so overlapping puffs blend into a cloud instead of a stack of visible discs. */
export const makeSmokeTexture = (): CanvasTexture | null => {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(176,160,142,0.95)");
  grad.addColorStop(0.5, "rgba(160,146,130,0.55)");
  grad.addColorStop(1, "rgba(150,138,124,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

type Ember = { readonly mesh: Mesh; readonly delayMs: number; readonly driftX: number; readonly driftZ: number };
type SmokePuff = { readonly mesh: Sprite; readonly delayMs: number; readonly riseHeight: number; readonly driftX: number; readonly driftZ: number };

/** The module to show coming down: which model, turned to its socket, and the AFC tile it lands on. */
export type LandingModule = { readonly techId: string; readonly yaw: number; readonly worldX: number; readonly worldY: number };

type DeliveryEntry = {
  readonly group: Group;
  readonly module: LandingModule;
  readonly container: Scene;
  readonly model: ReturnType<typeof createAfcModuleModel>;
  readonly burn: Mesh;
  readonly streak: Mesh;
  readonly streakCore: Mesh;
  readonly headGlow: Sprite;
  readonly embers: Ember[];
  readonly ring: Mesh;
  readonly flash: Mesh;
  readonly shockwave: Mesh;
  readonly smoke: SmokePuff[];
  readonly revealGlow: Sprite;
  readonly startedAt: number;
};

export type AfcModuleDeliveryFxLayer = {
  readonly group: Group;
  /** Starts a landing whose timeline began at `startedAtMs` (performance.now()); a late start plays the remainder. */
  readonly spawn: (sceneX: number, sceneZ: number, surfaceY: number, startedAtMs: number, module: LandingModule) => void;
  /** Whether this module is still short of its touchdown here. */
  readonly isLanding: (worldX: number, worldY: number, techId: string, nowMs: number) => boolean;
  readonly update: (nowMs: number) => void;
  readonly clear: () => void;
  readonly dispose: () => void;
};

export const createAfcModuleDeliveryFxLayer = (scene: Object3D, buildingEnvironmentTexture?: Texture): AfcModuleDeliveryFxLayer => {
  const group = new Group();
  group.name = "afc-module-delivery-fx";
  scene.add(group);

  const streakTexture = makeStreakTexture();
  const glowTexture = makeGlowTexture();

  const streakGeometry = new CylinderGeometry(0.2, 0.2, 1, 12, 1, true);
  const streakCoreGeometry = new CylinderGeometry(0.08, 0.08, 1, 10, 1, true);
  const burnGeometry = new CylinderGeometry(0.14, 0.03, 0.4, 12, 1, true);
  const emberGeometry = new BoxGeometry(0.03, 0.03, 0.03);
  const ringGeometry = new RingGeometry(0.08, 0.32, 24);
  const flashGeometry = new CylinderGeometry(0.38, 0.38, 0.04, 16);
  const shockwaveGeometry = new RingGeometry(0.1, 0.2, 28);
  const smokeTexture = makeSmokeTexture();

  const entries: DeliveryEntry[] = [];

  const makeGlowMaterial = (color: string, opacity: number): SpriteMaterial =>
    new SpriteMaterial({ toneMapped: false, map: glowTexture, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });
  const makeStreakMaterial = (opacity: number): MeshBasicMaterial =>
    new MeshBasicMaterial({ toneMapped: false, map: streakTexture, color: "#ffb066", transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });
  const makeImpactMaterial = (color: string, opacity: number): MeshBasicMaterial =>
    new MeshBasicMaterial({ toneMapped: false, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });
  const makeEmberMaterial = (): MeshBasicMaterial =>
    new MeshBasicMaterial({ toneMapped: false, color: "#ffcf8a", transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  const makeSmokeMaterial = (): SpriteMaterial =>
    new SpriteMaterial({ toneMapped: false, map: smokeTexture, color: "#ffffff", transparent: true, opacity: 0, blending: NormalBlending, depthWrite: false });

  const spawn = (sceneX: number, sceneZ: number, surfaceY: number, startedAtMs: number, module: LandingModule): void => {
    const entryGroup = new Group();
    entryGroup.position.set(sceneX, surfaceY, sceneZ);

    const container = new Scene();
    container.visible = false;
    entryGroup.add(container);
    const model = createAfcModuleModel(container, module.techId, module.yaw, module.worldX, module.worldY, buildingEnvironmentTexture);
    const burn = new Mesh(burnGeometry, makeImpactMaterial("#ff9a3d", 0));
    entryGroup.add(burn);

    const streak = new Mesh(streakGeometry, makeStreakMaterial(0));
    entryGroup.add(streak);
    const streakCore = new Mesh(streakCoreGeometry, makeStreakMaterial(0));
    entryGroup.add(streakCore);

    const headGlow = new Sprite(makeGlowMaterial("#ffe0b0", 0));
    headGlow.scale.set(1.1, 1.1, 1.1);
    entryGroup.add(headGlow);

    const embers: Ember[] = [];
    for (let i = 0; i < EMBER_COUNT; i += 1) {
      const mesh = new Mesh(emberGeometry, makeEmberMaterial());
      entryGroup.add(mesh);
      embers.push({
        mesh,
        delayMs: AFC_MODULE_LEAD_MS + (i / EMBER_COUNT) * AFC_MODULE_DESCENT_MS * 0.6,
        driftX: (Math.random() - 0.5) * 0.5,
        driftZ: (Math.random() - 0.5) * 0.5
      });
    }

    const ring = new Mesh(ringGeometry, makeImpactMaterial("#ff9a3d", 0));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    entryGroup.add(ring);

    const flash = new Mesh(flashGeometry, makeImpactMaterial("#ffe0a8", 0));
    flash.position.y = 0.02;
    entryGroup.add(flash);

    const shockwave = new Mesh(shockwaveGeometry, makeImpactMaterial("#d99a5c", 0));
    shockwave.rotation.x = -Math.PI / 2;
    shockwave.position.y = 0.004;
    entryGroup.add(shockwave);

    const smoke: SmokePuff[] = [];
    for (let i = 0; i < SMOKE_PUFF_COUNT; i += 1) {
      const mesh = new Sprite(makeSmokeMaterial());
      mesh.position.y = 0.04;
      entryGroup.add(mesh);
      // Evenly spaced round the socket plus jitter, so the dust rolls out as a ring.
      const angle = (i / SMOKE_PUFF_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const radius = SMOKE_SPREAD_RADIUS * (0.6 + Math.random() * 0.4);
      smoke.push({
        mesh,
        delayMs: i * 22 + Math.random() * 40,
        riseHeight: SMOKE_DRIFT_HEIGHT * (0.55 + Math.random() * 0.6),
        driftX: Math.cos(angle) * radius,
        driftZ: Math.sin(angle) * radius
      });
    }

    const revealGlow = new Sprite(makeGlowMaterial("#ffcf8a", 0));
    revealGlow.scale.set(0.5, 0.5, 0.5);
    revealGlow.position.y = 0.05;
    entryGroup.add(revealGlow);

    group.add(entryGroup);
    entries.push({ group: entryGroup, module, container, model, burn, streak, streakCore, headGlow, embers, ring, flash, shockwave, smoke, revealGlow, startedAt: startedAtMs });
  };

  const disposeEntry = (entry: DeliveryEntry): void => {
    entry.model.dispose();
    entry.group.remove(entry.container);
    group.remove(entry.group);
    entry.group.traverse((child) => {
      const target = child as Mesh | Sprite;
      if (!("material" in target)) return;
      const material = target.material;
      if (Array.isArray(material)) for (const m of material) m.dispose();
      else material?.dispose();
    });
  };

  const update = (nowMs: number): void => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      const age = nowMs - entry.startedAt;
      if (age >= TOTAL_MS) {
        disposeEntry(entry);
        entries.splice(i, 1);
        continue;
      }

      const baseY = DROP_HEIGHT * afcModuleHeight(age);
      const falling = isAfcModuleFalling(age);
      entry.container.visible = falling;
      entry.container.position.y = baseY;
      if (falling) entry.model.update(nowMs);
      const streakAlpha = falling ? afcModuleStreakAlpha(age) : 0;
      const streakLength = STREAK_LENGTH * (0.3 + 0.7 * streakAlpha);
      for (const beam of [entry.streak, entry.streakCore]) {
        beam.position.y = baseY + HULL_CENTRE + streakLength / 2;
        beam.scale.set(1, streakLength, 1);
      }
      entry.headGlow.position.y = baseY + HULL_CENTRE;
      setOpacity(entry.streak.material, 0.45 * streakAlpha);
      setOpacity(entry.streakCore.material, 0.7 * streakAlpha);
      setOpacity(entry.headGlow.material, 0.6 * streakAlpha);
      const burn = falling ? afcModuleBrakeIntensity(age) : 0;
      entry.burn.position.y = baseY - 0.2;
      entry.burn.scale.set(1, 0.7 + 0.3 * burn, 1);
      setOpacity(entry.burn.material, 0.6 * burn * (0.9 + 0.1 * Math.sin(nowMs * 0.03)));

      const impactAge = age - AFC_MODULE_TOUCHDOWN_MS;
      for (const ember of entry.embers) {
        const emberAge = age - ember.delayMs;
        if (emberAge <= 0 || emberAge > 260) {
          setOpacity(ember.mesh.material, 0);
          continue;
        }
        const t = clamp01(emberAge / 260);
        ember.mesh.position.set(ember.driftX * t, baseY + HULL_CENTRE + t * 0.3, ember.driftZ * t);
        setOpacity(ember.mesh.material, 0.85 * (1 - t));
      }

      if (impactAge < 0) {
        setOpacity(entry.flash.material, 0);
        setOpacity(entry.ring.material, 0);
        setOpacity(entry.shockwave.material, 0);
        setOpacity(entry.revealGlow.material, 0);
        for (const puff of entry.smoke) setOpacity(puff.mesh.material, 0);
        continue;
      }

      const flashT = clamp01(impactAge / IMPACT_FLASH_MS);
      setOpacity(entry.flash.material, impactAge < IMPACT_FLASH_MS ? 0.9 * (1 - flashT) : 0);

      const ringT = clamp01(impactAge / (IMPACT_FLASH_MS * 3));
      const ringScale = 1 + easeOut(ringT) * 1.6;
      entry.ring.scale.set(ringScale, ringScale, ringScale);
      setOpacity(entry.ring.material, impactAge < IMPACT_FLASH_MS ? 0.9 : 0.9 * (1 - ringT));

      const shockT = clamp01(impactAge / SHOCKWAVE_MS);
      const shockScale = 1 + easeOut(shockT) * 5;
      entry.shockwave.scale.set(shockScale, shockScale, shockScale);
      setOpacity(entry.shockwave.material, 0.35 * (1 - shockT));

      for (const puff of entry.smoke) {
        const puffAge = impactAge - puff.delayMs;
        if (puffAge <= 0) {
          setOpacity(puff.mesh.material, 0);
          continue;
        }
        const puffT = clamp01(puffAge / SMOKE_MS);
        // Fast outward billow (most of the spread happens in the first
        // third of the puff's life), then a slow fade while it lingers and thins.
        const spreadT = easeOut(clamp01(puffAge / (SMOKE_MS * 0.35)));
        puff.mesh.position.y = 0.04 + spreadT * puff.riseHeight;
        puff.mesh.position.x = spreadT * puff.driftX;
        puff.mesh.position.z = spreadT * puff.driftZ;
        const scale = 0.25 + spreadT * 0.45;
        puff.mesh.scale.set(scale, scale, scale);
        const fizzleIn = clamp01(puffAge / 150);
        setOpacity(puff.mesh.material, SMOKE_PEAK_OPACITY * fizzleIn * (1 - easeIn(puffT)));
      }

      const glowT = clamp01(impactAge / REVEAL_GLOW_MS);
      const glowFadeIn = clamp01(impactAge / 120);
      setOpacity(entry.revealGlow.material, 0.55 * glowFadeIn * (1 - easeIn(glowT)));
    }
  };

  const clear = (): void => {
    while (entries.length > 0) disposeEntry(entries.pop()!);
  };

  const dispose = (): void => {
    clear();
    scene.remove(group);
    streakGeometry.dispose();
    streakCoreGeometry.dispose();
    burnGeometry.dispose();
    emberGeometry.dispose();
    ringGeometry.dispose();
    flashGeometry.dispose();
    shockwaveGeometry.dispose();
    smokeTexture?.dispose();
    streakTexture?.dispose();
    glowTexture?.dispose();
  };

  const isLanding = (worldX: number, worldY: number, techId: string, nowMs: number): boolean =>
    entries.some(({ module, startedAt }) => module.worldX === worldX && module.worldY === worldY && module.techId === techId && nowMs - startedAt < AFC_MODULE_TOUCHDOWN_MS);

  return { group, spawn, isLanding, update, clear, dispose };
};
