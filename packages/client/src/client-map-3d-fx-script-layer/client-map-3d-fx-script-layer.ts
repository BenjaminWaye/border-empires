import { CircleGeometry, Group, RingGeometry, type Object3D } from "three";
import { createFxParticleSim, type FxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { fxDensityFor, fxMarkFrame, fxScriptDurationSec, prefersReducedFxMotion, type FxGroundMark, type FxRandom, type FxScript } from "../client-fx-physics/fx-script.js";
import { freshParticleCount, fxQualityGovernor, type FxQualityGovernor } from "../client-fx-physics/fx-quality.js";
import { capacityFor, createFxParticleMeshes3D, createFxParticleShared3D, type FxParticleMeshes3D } from "../client-map-3d-fx-particles/fx-particle-meshes-3d.js";
import { createFxGlowMark3D, type FxGlowMark3D } from "../client-map-3d-fx-particles/fx-glow-mark-3d.js";

// Plays fx scripts (client-fx-physics/fx-script.ts) on the true-3D map: the
// particle sim as instanced meshes, ground marks as flat additive rings and
// flash discs over a darker underlay that keeps their hue on bright ground. One layer can play any script, so crystal and monument
// effects share it instead of each owning bespoke meshes. Created under the
// anchored fx root (client-map-3d-anchored-fx-layers.ts) like every one-shot
// effect: each spawn is one direct child placed once at its tile.

const MAX_ENTRIES = 16;
const PARTICLE_CAPACITY_PER_ENTRY = 1500;
/** Safety margin after a script's computed end before the entry is dropped. */
const END_PADDING_MS = 100;

type MarkMesh = {
  readonly mark: FxGroundMark;
  readonly glow: FxGlowMark3D;
  /** Set when the mark needs its own ring geometry (a custom band width); disposed with the entry. */
  readonly ownGeometry: RingGeometry | undefined;
};

type Entry = {
  readonly group: Group;
  readonly sim: FxParticleSim;
  readonly meshes: FxParticleMeshes3D;
  readonly marks: readonly MarkMesh[];
  readonly startedAt: number;
  readonly endsAt: number;
  lastStepAt: number;
};

export type FxScriptLayer = {
  readonly group: Group;
  readonly spawn: (sceneX: number, sceneZ: number, surfaceY: number, script: FxScript) => void;
  readonly update: (nowMs: number) => void;
  readonly liveCount: () => number;
  readonly clear: () => void;
  readonly dispose: () => void;
};

export type FxScriptLayerOptions = {
  readonly random?: FxRandom;
  readonly reducedMotion?: () => boolean;
  readonly now?: () => number;
  /** Adaptive quality and the global particle cap (client-fx-physics/fx-quality.ts); defaults to the shared one. */
  readonly governor?: FxQualityGovernor;
};

export const createFxScriptLayer = (scene: Object3D, name: string, options: FxScriptLayerOptions = {}): FxScriptLayer => {
  const group = new Group();
  group.name = name;
  scene.add(group);

  const random = options.random ?? Math.random;
  const reducedMotion = options.reducedMotion ?? prefersReducedFxMotion;
  const now = options.now ?? (() => performance.now());
  // Unit-radius shapes, scaled per mark: a thin ring band and a filled disc.
  const ringGeometry = new RingGeometry(0.86, 1, 48);
  const discGeometry = new CircleGeometry(1, 32);
  const particles = createFxParticleShared3D();
  const entries: Entry[] = [];
  const governor = options.governor ?? fxQualityGovernor();
  const untrackParticles = governor.trackParticles((nowMs) => freshParticleCount(entries, nowMs));

  const disposeEntry = (entry: Entry): void => {
    group.remove(entry.group);
    entry.meshes.dispose();
    for (const mark of entry.marks) {
      mark.glow.dispose();
      mark.ownGeometry?.dispose();
    }
  };

  const spawn = (sceneX: number, sceneZ: number, surfaceY: number, script: FxScript): void => {
    while (entries.length >= MAX_ENTRIES) disposeEntry(entries.shift()!);
    const entryGroup = new Group();
    entryGroup.position.set(sceneX, surfaceY + 0.02, sceneZ);
    const sim = createFxParticleSim(PARTICLE_CAPACITY_PER_ENTRY);
    const output = governor.fitToBudget(sim, now(), fxDensityFor(entries.length, reducedMotion, governor.quality).scale, (scale) => script(sim, random, { scale }));

    const marks: MarkMesh[] = output.marks.map((mark, index) => {
      // A ring with its own band width gets its own geometry (finer, for wide rings).
      const ownGeometry = mark.kind === "ring" && mark.width !== undefined && mark.radius > 0
        ? new RingGeometry(Math.max(0, 1 - mark.width / mark.radius), 1, 128)
        : undefined;
      const glow = createFxGlowMark3D(ownGeometry ?? (mark.kind === "ring" ? ringGeometry : discGeometry), mark.color);
      const mesh = glow.mesh;
      mesh.rotation.x = -Math.PI / 2;
      // Stagger heights a hair so overlapping marks don't z-fight.
      mesh.position.set(mark.x, 0.004 + index * 0.0005, mark.z);
      mesh.visible = false;
      entryGroup.add(mesh);
      return { mark, glow, ownGeometry };
    });

    const meshes = createFxParticleMeshes3D(particles, capacityFor(sim));
    entryGroup.add(meshes.group);
    group.add(entryGroup);
    const startedAt = now();
    entries.push({ group: entryGroup, sim, meshes, marks, startedAt, endsAt: startedAt + fxScriptDurationSec(sim, output) * 1000 + END_PADDING_MS, lastStepAt: startedAt });
  };

  const update = (nowMs: number): void => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      if (nowMs >= entry.endsAt) {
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
      const ageSec = (nowMs - entry.startedAt) / 1000;
      for (const { mark, glow } of entry.marks) {
        const mesh = glow.mesh;
        const frame = fxMarkFrame(mark, ageSec);
        mesh.visible = Boolean(frame);
        if (!frame) continue;
        mesh.scale.setScalar(Math.max(1e-3, frame.radius));
        glow.setOpacity(frame.opacity);
      }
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
    discGeometry.dispose();
    particles.dispose();
  };

  return { group, spawn, update, liveCount: () => entries.length, clear, dispose };
};
