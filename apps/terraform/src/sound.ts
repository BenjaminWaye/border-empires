// Every sound is made here from oscillators and filtered noise, so there is nothing to download.
export type Cue = "tap" | "order" | "land" | "coins" | "seal" | "pour" | "warm" | "flood" | "drop" | "morning" | "good" | "bad" | "win";

const KEY = "terraform-prototype-muted";
const readMuted = (): boolean => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

export type Sound = {
  readonly play: (cue: Cue) => void;
  /** Wind on a dead world gives way to water and birds. Both run from 0 to 1. */
  readonly climate: (life: number, water: number) => void;
  readonly muted: () => boolean;
  readonly toggle: () => void;
};

export const createSound = (): Sound => {
  let muted = readMuted();
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let noise: AudioBuffer | undefined;
  let wind: GainNode | undefined;
  let waves: GainNode | undefined;
  let life = 0;
  let water = 0;
  const lastAt = new Map<Cue, number>();

  const hiss = (ctx: AudioContext, out: AudioNode, type: BiquadFilterType, frequency: number, loop: boolean): { gain: GainNode; filter: BiquadFilterNode; source: AudioBufferSourceNode } => {
    const source = new AudioBufferSourceNode(ctx, { buffer: noise ?? null, loop });
    const filter = new BiquadFilterNode(ctx, { type, frequency, Q: 0.8 });
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(filter).connect(gain).connect(out);
    source.start();
    return { gain, filter, source };
  };
  const balance = (): void => {
    if (!context) return;
    wind?.gain.setTargetAtTime(0.05 * (1 - life * 0.75), context.currentTime, 1.5);
    waves?.gain.setTargetAtTime(0.035 * water, context.currentTime, 1.5);
  };
  const start = (): void => {
    if (context) { if (context.state === "suspended") void context.resume(); return; }
    try { context = new AudioContext(); } catch { return; }
    master = new GainNode(context, { gain: muted ? 0 : 0.6 });
    master.connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const breath = hiss(context, master, "bandpass", 320, true);
    wind = breath.gain;
    const sway = new OscillatorNode(context, { frequency: 0.09 });
    sway.connect(new GainNode(context, { gain: 160 })).connect(breath.filter.frequency);
    sway.start();
    waves = hiss(context, master, "lowpass", 620, true).gain;
    balance();
  };
  for (const event of ["pointerdown", "keydown"]) addEventListener(event, start, { capture: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) void context?.suspend(); else void context?.resume(); });

  const note = (frequency: number, delay: number, length: number, loud: number, type: OscillatorType = "sine", bend = 1): void => {
    if (!context || !master) return;
    const at = context.currentTime + delay;
    const tone = new OscillatorNode(context, { type, frequency });
    const gain = new GainNode(context, { gain: 0 });
    tone.frequency.setValueAtTime(frequency, at);
    if (bend !== 1) tone.frequency.exponentialRampToValueAtTime(frequency * bend, at + length);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
    tone.connect(gain).connect(master);
    tone.start(at);
    tone.stop(at + length + 0.05);
  };
  const rush = (from: number, to: number, length: number, loud: number): void => {
    if (!context || !master) return;
    const at = context.currentTime;
    const { gain, filter, source } = hiss(context, master, "lowpass", from, true);
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + length * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
    source.stop(at + length + 0.05);
  };

  const cues: Record<Cue, () => void> = {
    tap: () => note(520, 0, 0.07, 0.08, "triangle"),
    order: () => { note(330, 0, 0.12, 0.12, "triangle"); note(495, 0.07, 0.16, 0.12, "triangle"); },
    land: () => { note(120, 0, 0.22, 0.35, "sine", 0.45); rush(900, 200, 0.22, 0.12); },
    coins: () => { note(1320, 0, 0.12, 0.07); note(1760, 0.07, 0.2, 0.07); },
    seal: () => { note(220, 0, 0.16, 0.14, "triangle", 0.8); note(294, 0.1, 0.22, 0.1, "triangle"); },
    pour: () => rush(400, 2400, 0.9, 0.16),
    warm: () => { note(196, 0, 0.7, 0.12, "sawtooth", 1.5); rush(200, 900, 0.7, 0.1); },
    flood: () => { rush(2600, 260, 1.5, 0.3); note(70, 0.35, 0.7, 0.3, "sine", 0.6); },
    drop: () => { rush(200, 1800, 6.4, 0.3); note(52, 6.6, 1.2, 0.6, "sine", 0.5); },
    morning: () => [392, 494, 587].forEach((f, i) => note(f, i * 0.12, 0.6, 0.09)),
    good: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.08, 0.45, 0.1, "triangle")),
    bad: () => [330, 262].forEach((f, i) => note(f, i * 0.16, 0.4, 0.11, "triangle")),
    win: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.13, 1.1, 0.12, "triangle"))
  };

  setInterval(() => {
    if (muted || document.hidden || life < 0.35 || Math.random() > life * 0.6) return;
    const base = 2100 + Math.random() * 1300;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i += 1) note(base * (1 + Math.random() * 0.12), i * 0.13, 0.09, 0.022, "sine", 1.25);
  }, 2600);

  return {
    play: (cue) => {
      if (muted || !context) return;
      // Many drones land together at night; a cue repeats at most every 70 ms.
      const now = performance.now();
      if (now - (lastAt.get(cue) ?? -1000) < 70) return;
      lastAt.set(cue, now);
      cues[cue]();
    },
    climate: (nextLife, nextWater) => { life = nextLife; water = nextWater; balance(); },
    muted: () => muted,
    toggle: () => {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? "1" : "0"); } catch { /* Only forgets the choice. */ }
      if (context && master) master.gain.setTargetAtTime(muted ? 0 : 0.6, context.currentTime, 0.05);
    }
  };
};
