// Renderer-agnostic particle physics for one-shot map effects (bombard
// impacts today; monument and crystal effects next). Both map renderers drive
// the same simulation: the true-3D map draws particles as instanced meshes
// (client-map-3d-fx-particles/) and the 2D canvas draws them as projected
// shapes (client-map-render-2d-bombard-fx/), so an explosion throws debris
// the same way whichever renderer the player is on.
//
// Units are map tiles (1 = one tile edge) and seconds. +y is up, the ground
// plane is y = 0 in the emitter's local space. Physics is deliberately
// simple: gravity, exponential air drag, spin, and a bouncy ground with
// friction. Particles never collide with each other: a full rigid-body engine
// would cost far more than it adds for debris that lives two seconds.

/** How a particle is drawn. The simulation treats every kind the same. */
export type FxParticleKind = "debris" | "spark" | "fire" | "smoke";

export type Rgb = readonly [number, number, number];

export type FxParticleSpawn = {
  readonly kind: FxParticleKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  /** Seconds the particle stays alive once it appears. */
  readonly life: number;
  /** Seconds before it appears; lets one call script a whole timeline (shell, impact, aftermath). */
  readonly delay?: number;
  /** Radius in tiles at birth. */
  readonly size: number;
  /** Radius multiplier reached at end of life (smoke billows: >1, embers shrink: <1). */
  readonly grow?: number;
  /** Downward acceleration in tiles/s². Negative values make a particle rise (hot smoke). */
  readonly gravity?: number;
  /** Air drag per second; velocity is multiplied by e^(-drag·dt). */
  readonly drag?: number;
  /** Fraction of vertical speed kept on each ground bounce (0 = sticks, 1 = perfectly elastic). */
  readonly restitution?: number;
  /** Fraction of horizontal speed lost on each ground contact. */
  readonly friction?: number;
  /** Tumble speed, radians per second. */
  readonly spin?: number;
  readonly color: Rgb;
  /** Colour at end of life; defaults to `color`. */
  readonly colorEnd?: Rgb;
  /** Peak opacity, 0..1. */
  readonly alpha?: number;
  /** When false the particle passes through the ground (falling shells, rising smoke). */
  readonly collides?: boolean;
};

export type FxParticle = {
  kind: FxParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  spin: number;
  age: number;
  delay: number;
  life: number;
  size0: number;
  grow: number;
  gravity: number;
  drag: number;
  restitution: number;
  friction: number;
  color: Rgb;
  colorEnd: Rgb;
  alpha: number;
  collides: boolean;
  /** True once a bounce has bled off nearly all vertical speed; the particle now slides to rest. */
  resting: boolean;
};

/** What a renderer needs for one live particle this frame. */
export type FxParticleVisual = {
  readonly radius: number;
  readonly opacity: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
};

export type FxParticleSim = {
  readonly emit: (spawn: FxParticleSpawn) => void;
  /** Advances every particle by `dtSec` (clamped so a backgrounded tab does not teleport debris). */
  readonly step: (dtSec: number) => void;
  /** Live particles, including ones still waiting out their delay; check `isVisible` before drawing. */
  readonly particles: () => readonly FxParticle[];
  readonly count: () => number;
  readonly clear: () => void;
};

/** Longest step integrated at once; larger frame gaps are split into sub-steps. */
export const FX_MAX_STEP_SEC = 1 / 30;
/** At most this many sub-steps per call, so a long-hidden tab costs a bounded amount when it returns. */
const MAX_SUBSTEPS = 4;
/** Below this upward speed after a bounce the particle stops bouncing. */
const REST_SPEED = 0.25;
const FADE_IN_FRACTION = 0.06;
const FADE_OUT_FRACTION = 0.35;

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

export const isVisible = (particle: FxParticle): boolean => particle.delay <= 0;

/** Size, fade and colour for a particle at its current age. */
export const particleVisual = (particle: FxParticle): FxParticleVisual => {
  const t = clamp01(particle.age / particle.life);
  const radius = particle.size0 * (1 + (particle.grow - 1) * easeOut(t));
  const fadeIn = clamp01(t / FADE_IN_FRACTION);
  const fadeOut = clamp01((1 - t) / FADE_OUT_FRACTION);
  const [r0, g0, b0] = particle.color;
  const [r1, g1, b1] = particle.colorEnd;
  return {
    radius,
    opacity: particle.alpha * fadeIn * fadeOut,
    r: r0 + (r1 - r0) * t,
    g: g0 + (g1 - g0) * t,
    b: b0 + (b1 - b0) * t
  };
};

const integrate = (particle: FxParticle, dt: number): void => {
  if (particle.delay > 0) {
    particle.delay -= dt;
    if (particle.delay > 0) return;
    // Carry the overshoot into this step so delayed spawns stay on schedule.
    dt = -particle.delay;
    particle.delay = 0;
  }
  particle.age += dt;
  if (!particle.resting) particle.vy -= particle.gravity * dt;
  const dragFactor = Math.exp(-particle.drag * dt);
  particle.vx *= dragFactor;
  particle.vz *= dragFactor;
  if (!particle.resting) particle.vy *= dragFactor;
  particle.x += particle.vx * dt;
  particle.y += particle.vy * dt;
  particle.z += particle.vz * dt;
  particle.rotation += particle.spin * dt;

  if (!particle.collides) return;
  const floor = particle.size0;
  if (particle.resting) {
    // Sliding along the ground: friction bleeds off speed and tumbling.
    const slide = Math.exp(-6 * dt);
    particle.vx *= slide;
    particle.vz *= slide;
    particle.spin *= slide;
    particle.y = floor;
    return;
  }
  if (particle.y >= floor || particle.vy >= 0) return;
  particle.y = floor;
  particle.vy = -particle.vy * particle.restitution;
  particle.vx *= 1 - particle.friction;
  particle.vz *= 1 - particle.friction;
  particle.spin *= 0.55;
  if (particle.vy < REST_SPEED) {
    particle.vy = 0;
    particle.resting = true;
  }
};

export const createFxParticleSim = (capacity: number): FxParticleSim => {
  const live: FxParticle[] = [];

  const emit = (spawn: FxParticleSpawn): void => {
    // Over capacity, drop the oldest particle rather than the new one: the
    // newest burst is the one the player is looking at.
    if (live.length >= capacity) live.shift();
    live.push({
      kind: spawn.kind,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: spawn.vx,
      vy: spawn.vy,
      vz: spawn.vz,
      rotation: 0,
      spin: spawn.spin ?? 0,
      age: 0,
      delay: Math.max(0, spawn.delay ?? 0),
      life: Math.max(0.001, spawn.life),
      size0: spawn.size,
      grow: spawn.grow ?? 1,
      gravity: spawn.gravity ?? 0,
      drag: spawn.drag ?? 0,
      restitution: spawn.restitution ?? 0,
      friction: spawn.friction ?? 0,
      color: spawn.color,
      colorEnd: spawn.colorEnd ?? spawn.color,
      alpha: spawn.alpha ?? 1,
      collides: spawn.collides ?? spawn.kind === "debris",
      resting: false
    });
  };

  const step = (dtSec: number): void => {
    if (!(dtSec > 0)) return;
    const total = Math.min(dtSec, FX_MAX_STEP_SEC * MAX_SUBSTEPS);
    const substeps = Math.ceil(total / FX_MAX_STEP_SEC);
    const dt = total / substeps;
    for (let s = 0; s < substeps; s += 1) {
      for (const particle of live) integrate(particle, dt);
    }
    // Swap-free compaction keeps draw order stable (smoke stays behind sparks).
    let write = 0;
    for (const particle of live) {
      if (particle.age < particle.life) live[write++] = particle;
    }
    live.length = write;
  };

  return {
    emit,
    step,
    particles: () => live,
    count: () => live.length,
    clear: () => {
      live.length = 0;
    }
  };
};
