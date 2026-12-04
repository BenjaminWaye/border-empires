// Pulses the manpower orb when a muster capture changes this player's manpower: the orb swells with a
// ring burst and a "+50" / "−50" chip rises from it, so the gain shown on the map lands on the gauge too.
// Driven by the same `musterCaptureLabels` the map labels use (client-muster-capture/). The pulse plays on
// the orb's wrapper, which the HUD never rewrites, so an orb re-render mid-pulse doesn't restart it.
import type { MusterCaptureLabel } from "../client-muster-capture/client-muster-capture.js";
import "./client-hud-v2-orb-gain.css";

/** A label older than this (tab was hidden, HUD was off) is not pulsed late. */
export const ORB_PULSE_FRESH_MS = 1_500;
export const ORB_WRAP_ID = "hud-v2-orb-wrap";
export const ORB_GAIN_CHIP_ID = "hud-v2-orb-gain";
const GAIN_CLASS = "hud-v2-orb-pulse-gain";
const LOSS_CLASS = "hud-v2-orb-pulse-loss";
/** Longest pulse animation (the chip, 2200ms) plus slack. The class is dropped after it: left on, the
 * animation would replay each time the orb comes back from display:none (tile sheet, screens). */
export const ORB_PULSE_CLEAR_MS = 2_300;

export type OrbPulse = { id: number; delta: number };

/**
 * Labels newer than `lastId`, tagged with the newest id. The delta sums only fresh labels on the same side
 * (gain or loss) as the newest fresh one, so a gain and a loss in one HUD tick never net into a misleading
 * "+10" or cancel to nothing.
 */
export const nextOrbPulse = (labels: readonly MusterCaptureLabel[], lastId: number, nowMs: number): OrbPulse | undefined => {
  const fresh = labels.filter((label) => label.id > lastId);
  if (fresh.length === 0) return undefined;
  const id = Math.max(...fresh.map((label) => label.id));
  const live = fresh.filter((label) => nowMs - label.startedAt < ORB_PULSE_FRESH_MS);
  const sign = Math.sign(live[live.length - 1]?.delta ?? 0);
  const delta = live.filter((label) => Math.sign(label.delta) === sign).reduce((sum, label) => sum + label.delta, 0);
  return { id, delta };
};

const formatDelta = (delta: number): string => `${delta > 0 ? "+" : "−"}${Math.round(Math.abs(delta)).toLocaleString("en-US")}`;

export const createOrbGainPulse = (
  doc: Document = document,
  schedule: (run: () => void, ms: number) => unknown = (run, ms) => setTimeout(run, ms)
): ((labels: readonly MusterCaptureLabel[], nowMs: number) => void) => {
  let lastId = 0;
  let pulseSeq = 0;
  return (labels, nowMs) => {
    const pulse = nextOrbPulse(labels, lastId, nowMs);
    if (!pulse) return;
    lastId = pulse.id;
    if (Math.round(pulse.delta) === 0) return;
    const wrap = doc.getElementById(ORB_WRAP_ID);
    const chip = doc.getElementById(ORB_GAIN_CHIP_ID);
    if (!wrap || !chip) return;
    chip.textContent = `${formatDelta(pulse.delta)} MP`;
    // Drop the class and force a reflow so back-to-back captures replay the animation.
    wrap.classList.remove(GAIN_CLASS, LOSS_CLASS);
    void wrap.offsetWidth;
    wrap.classList.add(pulse.delta > 0 ? GAIN_CLASS : LOSS_CLASS);
    const seq = (pulseSeq += 1);
    schedule(() => {
      if (seq === pulseSeq) wrap.classList.remove(GAIN_CLASS, LOSS_CLASS);
    }, ORB_PULSE_CLEAR_MS);
  };
};
