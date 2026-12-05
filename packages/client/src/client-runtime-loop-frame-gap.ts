import { true3DFrameGate } from "./client-map-3d-frame-gate/client-map-3d-frame-gate.js";

// The 2D canvas draw() loop in client-runtime-loop.ts throttles its own
// redraw cadence.
//
// In 3D mode it only draws a thin badge/marker/corner-icon layer over the
// WebGL canvas, placed from the same camera, so it draws on exactly the
// frames the WebGL renderLoop draws: both ask the shared true-3D frame gate
// (client-map-3d-frame-gate.ts, 60fps moving / 30 still). A separate
// throttle drifted against the terrain's cadence and made icons lag or jump
// ahead of the land during a pan.
//
// The full 2D-canvas renderer keeps its own heavier caps.
export const drawLoopMinFrameGapMs = (isMobile: boolean): number => (isMobile ? 40 : 24);

/** Whether the draw loop should draw this frame, given the time since its last draw. */
export const drawLoopFrameDue = (sinceLastDrawMs: number, isTrue3DActive: boolean, isMobile: boolean): boolean =>
  isTrue3DActive ? true3DFrameGate.due() : sinceLastDrawMs >= drawLoopMinFrameGapMs(isMobile);

/** Device budgets (frame gaps, pixel counts) follow the phone viewport, not the HUD layout drawn on it. */
export { isPhoneViewport } from "./client-panel-nav/client-phone-viewport.js";
/** Draw-loop guards: the tile size a frame draws with, and a loop that survives one throwing frame. */
export { renderTileSize, startGuardedDrawLoop } from "./client-render-frame-guard/client-render-frame-guard.js";
