import { createFxParticleSim, isVisible, type FxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { fxDensityFor, fxScriptDurationSec, prefersReducedFxMotion, type FxRandom, type FxScript, type FxScriptOutput } from "../client-fx-physics/fx-script.js";
import { freshParticleCount, fxQualityGovernor, type FxQualityGovernor } from "../client-fx-physics/fx-quality.js";
import { drawFxGroundMark2D, drawFxParticle2D } from "./fx-particle-canvas.js";

// 2D canvas player for fx scripts (client-fx-physics/fx-script.ts), the twin
// of client-map-3d-fx-script-layer/. Driven from the 2D field-fx pass
// (client-runtime-loop-2d-fx-pass.ts), which drains the ability fx queues
// into it through fx-2d-queue-drains.ts.

const MAX_ENTRIES = 16;
const PARTICLE_CAPACITY_PER_ENTRY = 1500;

type Entry2D = {
  readonly wx: number;
  readonly wy: number;
  readonly sim: FxParticleSim;
  readonly output: FxScriptOutput;
  readonly startedAt: number;
  readonly endsAt: number;
  lastStepAt: number;
};

export type FxScriptFrame2D = {
  readonly ctx: CanvasRenderingContext2D;
  /** Screen centre of a world tile. */
  readonly tileCenter: (wx: number, wy: number) => { readonly sx: number; readonly sy: number };
  readonly size: number;
  readonly nowMs: number;
};

export type FxScripts2D = {
  readonly play: (wx: number, wy: number, script: FxScript, nowMs: number) => void;
  readonly draw: (frame: FxScriptFrame2D) => void;
  readonly liveCount: () => number;
};

export type FxScripts2DOptions = {
  readonly random?: FxRandom;
  readonly reducedMotion?: () => boolean;
  /** Adaptive quality and the global particle cap (client-fx-physics/fx-quality.ts); defaults to the shared one. */
  readonly governor?: FxQualityGovernor;
};

export const createFxScripts2D = (options: FxScripts2DOptions = {}): FxScripts2D => {
  const random = options.random ?? Math.random;
  const reducedMotion = options.reducedMotion ?? prefersReducedFxMotion;
  const entries: Entry2D[] = [];
  const governor = options.governor ?? fxQualityGovernor();
  // Lives as long as the 2D field fx pass that owns it (the whole session).
  governor.trackParticles((nowMs) => freshParticleCount(entries, nowMs));

  const play = (wx: number, wy: number, script: FxScript, nowMs: number): void => {
    while (entries.length >= MAX_ENTRIES) entries.shift();
    const sim = createFxParticleSim(PARTICLE_CAPACITY_PER_ENTRY);
    const output = governor.fitToBudget(sim, nowMs, fxDensityFor(entries.length, reducedMotion, governor.quality).scale, (scale) => script(sim, random, { scale }));
    entries.push({ wx, wy, sim, output, startedAt: nowMs, endsAt: nowMs + fxScriptDurationSec(sim, output) * 1000 + 100, lastStepAt: nowMs });
  };

  const draw = (frame: FxScriptFrame2D): void => {
    const { ctx, size, nowMs } = frame;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      if (nowMs >= entry.endsAt) {
        entries.splice(i, 1);
        continue;
      }
      if (nowMs > entry.lastStepAt) {
        entry.sim.step((nowMs - entry.lastStepAt) / 1000);
        entry.lastStepAt = nowMs;
      }
      const { sx, sy } = frame.tileCenter(entry.wx, entry.wy);
      const ageSec = (nowMs - entry.startedAt) / 1000;
      ctx.save();
      for (const mark of entry.output.marks) drawFxGroundMark2D(ctx, mark, ageSec, sx, sy, size);
      for (const particle of entry.sim.particles()) {
        if (isVisible(particle)) drawFxParticle2D(ctx, particle, sx, sy, size);
      }
      ctx.restore();
    }
  };

  return { play, draw, liveCount: () => entries.length };
};
