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

export type OrbPulse = { id: number; delta: number };

/** Net change across labels newer than `lastId` and still fresh, tagged with the newest id. */
export const nextOrbPulse = (labels: readonly MusterCaptureLabel[], lastId: number, nowMs: number): OrbPulse | undefined => {
  let id = lastId;
  let delta = 0;
  for (const label of labels) {
    if (label.id <= lastId) continue;
    id = Math.max(id, label.id);
    if (nowMs - label.startedAt < ORB_PULSE_FRESH_MS) delta += label.delta;
  }
  return id > lastId ? { id, delta } : undefined;
};

const formatDelta = (delta: number): string => `${delta > 0 ? "+" : "−"}${Math.round(Math.abs(delta)).toLocaleString("en-US")}`;

export const createOrbGainPulse = (doc: Document = document): ((labels: readonly MusterCaptureLabel[], nowMs: number) => void) => {
  let lastId = 0;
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
  };
};
