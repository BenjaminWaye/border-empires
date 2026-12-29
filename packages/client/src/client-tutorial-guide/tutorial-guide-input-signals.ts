// Player-input signals for the guide's "Look around" chapter. Set from the
// shared map input binding (client-map-input.ts), which both the 2D canvas
// and the true-3D renderer use, so a drag/zoom counts the same in either.
// Programmatic camera moves (Center, AFC drop, alert jumps) never set these:
// only the player's own gestures do.

const signals = { panned: false, zoomed: false, gaugeTapped: false };

export type GuideInputSignals = Readonly<typeof signals>;

export const noteGuideMapPanned = (): void => {
  signals.panned = true;
};

export const noteGuideMapZoomed = (): void => {
  signals.zoomed = true;
};

/** The manpower gauge's "I'm done" sheet was opened. */
export const noteGuideGaugeTapped = (): void => {
  signals.gaugeTapped = true;
};

export const guideInputSignals = (): GuideInputSignals => signals;

/** Clears the signals (account switch, and tests). */
export const resetGuideInputSignalsForTests = (): void => {
  signals.panned = false;
  signals.zoomed = false;
  signals.gaugeTapped = false;
};
