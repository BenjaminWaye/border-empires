import { CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, NormalBlending, RingGeometry, type Object3D } from "three";
import { createFxParticleSim, type FxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { BOMBARD_SCRIPT_MAX_SEC, DEFAULT_BOMBARD_PALETTE, hexToRgb, scriptBombardTile, type BombardPalette, type FxRandom } from "../client-fx-physics/fx-bombard-recipes.js";
import { fxDensityFor } from "../client-fx-physics/fx-script.js";
import { freshParticleCount, fxQualityGovernor, type FxQualityGovernor } from "../client-fx-physics/fx-quality.js";
import { capacityFor, createFxParticleMeshes3D, createFxParticleShared3D, type FxParticleMeshes3D } from "../client-map-3d-fx-particles/fx-particle-meshes-3d.js";
import { createFxGlowMark3D, type FxGlowMark3D } from "../client-map-3d-fx-particles/fx-glow-mark-3d.js";

// True-3D bombard impacts. Each strike is scripted into a small particle
// simulation (client-fx-physics/fx-bombard-recipes.ts): shells streak in,
// hits detonate into a fireball, sparks and tumbling rock debris that
// bounces on the ground, then a smoke column; misses throw up dirt and dust.
// On top of the particles each hit tile keeps a shockwave ring and flash at
// the moment its shell lands, and leaves a scorch mark that fades out. Ring
// and flash glow over a darker underlay so their hue reads on bright ground.

/** Hard cap on how long a strike can stay on screen, in ms. */
export const BOMBARD_FX_DURATION_MS = Math.ceil(BOMBARD_SCRIPT_MAX_SEC * 1000) + 200;
const FLASH_MS = 180;
const RING_MS = 600;
const SCORCH_HOLD_MS = 1200;
const MAX_ENTRIES = 12;
const PARTICLE_CAPACITY_PER_ENTRY = 1200;

export type BombardTileOutcome = { dx: number; dy: number; outcome: "hit" | "miss" };

type ImpactMarks = {
  readonly impactMs: number;
  readonly ring: FxGlowMark3D;
  readonly flash: FxGlowMark3D;
  readonly scorch: Mesh;
};

type BombardEntry = {
  readonly group: Group;
  readonly impacts: ImpactMarks[];
  readonly sim: FxParticleSim;
  readonly meshes: FxParticleMeshes3D;
  readonly startedAt: number;
  lastStepAt: number;
};

export type BombardFxLayer = {
  readonly group: Group;
  readonly spawn: (sceneX: number, sceneZ: number, surfaceY: number, tiles: BombardTileOutcome[]) => void;
  readonly update: (nowMs: number) => void;
  readonly clear: () => void;
  readonly dispose: () => void;
};

export type BombardFxHitColors = { readonly ring: string; readonly flash: string };
const DEFAULT_HIT_COLORS: BombardFxHitColors = { ring: "#ff6622", flash: "#ffaa44" };

export type BombardFxOptions = {
  /** Deterministic randomness for tests; defaults to Math.random. */
  readonly random?: FxRandom;
  /** Players who ask for reduced motion get a much lighter burst. */
  readonly reducedMotion?: () => boolean;
  /** Adaptive quality and the global particle cap (client-fx-physics/fx-quality.ts); defaults to the shared one. */
  readonly governor?: FxQualityGovernor;
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

const setOpacity = (mesh: Mesh, opacity: number): void => {
  if (Array.isArray(mesh.material)) return;
  (mesh.material as MeshBasicMaterial).opacity = clamp01(opacity);
};

const prefersReducedMotion = (): boolean => {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
};

export const createBombardFxLayer = (scene: Object3D, hitColors: BombardFxHitColors = DEFAULT_HIT_COLORS, options: BombardFxOptions = {}): BombardFxLayer => {
  const group = new Group();
  group.name = "bombard-fx";
  scene.add(group);

  const random = options.random ?? Math.random;
  const reducedMotion = options.reducedMotion ?? prefersReducedMotion;
  const palette: BombardPalette =
    hitColors === DEFAULT_HIT_COLORS ? DEFAULT_BOMBARD_PALETTE : { hot: hexToRgb(hitColors.ring), flash: hexToRgb(hitColors.flash) };

  const ringGeometry = new RingGeometry(0.3, 0.38, 48);
  const flashGeometry = new CylinderGeometry(0.42, 0.42, 0.04, 16);
  const scorchGeometry = new CircleGeometry(0.42, 20);
  const particles = createFxParticleShared3D();

  const entries: BombardEntry[] = [];
  const governor = options.governor ?? fxQualityGovernor();
  const untrackParticles = governor.trackParticles((nowMs) => freshParticleCount(entries, nowMs));

  const makeScorchMaterial = (): MeshBasicMaterial =>
    new MeshBasicMaterial({ toneMapped: false, color: "#1a1410", transparent: true, opacity: 0, blending: NormalBlending, depthWrite: false });
  const ringRgb = hexToRgb(hitColors.ring);
  const flashRgb = hexToRgb(hitColors.flash);

  const disposeEntry = (entry: BombardEntry): void => {
    group.remove(entry.group);
    entry.meshes.dispose();
    for (const impact of entry.impacts) {
      (impact.scorch.material as MeshBasicMaterial).dispose();
      impact.ring.dispose();
      impact.flash.dispose();
    }
  };

  const spawn = (sceneX: number, sceneZ: number, surfaceY: number, tiles: BombardTileOutcome[]): void => {
    while (entries.length >= MAX_ENTRIES) disposeEntry(entries.shift()!);
    const entryGroup = new Group();
    entryGroup.position.set(sceneX, surfaceY + 0.02, sceneZ);

    const sim = createFxParticleSim(PARTICLE_CAPACITY_PER_ENTRY);
    // Live strikes beyond a few, low fx quality, or a spent particle budget thin new strikes (fx-quality.ts).
    const scripts = governor.fitToBudget(sim, performance.now(), fxDensityFor(entries.length, reducedMotion, governor.quality).scale, (scale) =>
      tiles.map((target) => ({ target, script: scriptBombardTile(sim, random, target.dx, target.dy, target.outcome, palette, { scale }) }))
    );
    const impacts: ImpactMarks[] = [];

    for (const { target, script } of scripts) {
      const tileGroup = new Group();
      tileGroup.position.set(target.dx, 0, target.dy);
      entryGroup.add(tileGroup);
      if (target.outcome !== "hit") continue;

      const scorch = new Mesh(scorchGeometry, makeScorchMaterial());
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.003;
      const ring = createFxGlowMark3D(ringGeometry, ringRgb);
      ring.mesh.rotation.x = -Math.PI / 2;
      ring.mesh.position.y = 0.006;
      const flash = createFxGlowMark3D(flashGeometry, flashRgb, "y");
      flash.mesh.position.y = 0.02;
      tileGroup.add(scorch, ring.mesh, flash.mesh);
      impacts.push({ impactMs: script.impactDelaySec * 1000, ring, flash, scorch });
    }

    const meshes = createFxParticleMeshes3D(particles, capacityFor(sim));
    entryGroup.add(meshes.group);
    group.add(entryGroup);
    const now = performance.now();
    entries.push({ group: entryGroup, impacts, sim, meshes, startedAt: now, lastStepAt: now });
  };

  const updateImpact = (impact: ImpactMarks, age: number): void => {
    const sinceImpact = age - impact.impactMs;
    if (sinceImpact < 0) {
      impact.ring.setOpacity(0);
      impact.flash.setOpacity(0);
      setOpacity(impact.scorch, 0);
      return;
    }
    const flashT = clamp01(sinceImpact / FLASH_MS);
    impact.flash.setOpacity(0.95 * (1 - flashT));
    impact.flash.mesh.scale.setScalar(0.8 + flashT * 0.9);

    const ringT = clamp01(sinceImpact / RING_MS);
    const ringScale = 1 + easeOut(ringT) * 2.4;
    impact.ring.mesh.scale.setScalar(ringScale);
    impact.ring.setOpacity(0.85 * (1 - ringT) * (1 - ringT));

    const scorchIn = clamp01(sinceImpact / 120);
    const scorchOut = clamp01((sinceImpact - SCORCH_HOLD_MS) / (BOMBARD_FX_DURATION_MS - impact.impactMs - SCORCH_HOLD_MS));
    setOpacity(impact.scorch, 0.55 * scorchIn * (1 - scorchOut));
  };

  const update = (nowMs: number): void => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      const age = nowMs - entry.startedAt;
      if (age >= BOMBARD_FX_DURATION_MS) {
        disposeEntry(entry);
        entries.splice(i, 1);
        continue;
      }
      // Never step backwards: a stale timestamp must not rewind the clock and replay time.
      if (nowMs > entry.lastStepAt) {
        entry.sim.step((nowMs - entry.lastStepAt) / 1000);
        entry.lastStepAt = nowMs;
      }
      entry.meshes.sync(entry.sim);
      for (const impact of entry.impacts) updateImpact(impact, age);
    }
  };

  const clear = (): void => {
    while (entries.length > 0) disposeEntry(entries.pop()!);
  };

  const dispose = (): void => {
    clear();
    untrackParticles();
    scene.remove(group);
    ringGeometry.dispose();
    flashGeometry.dispose();
    scorchGeometry.dispose();
    particles.dispose();
  };

  return { group, spawn, update, clear, dispose };
};
