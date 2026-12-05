// Dirty check for everything the 3D camera is placed from.
//
// applyCamera() (client-map-3d.ts) runs before every worldToScreen /
// worldTileRawFromPointer so it stays correct whichever requestAnimationFrame
// loop calls it first -- and client-runtime-loop.ts's 2D HUD calls
// worldToScreen once per visible tile, every frame. applyPerspectiveCamera
// does a real camera.lookAt + updateProjectionMatrix + updateMatrixWorld(true),
// so skipping it when nothing changed turns O(visible tiles) back into O(1)
// per frame. The true-3D frame gate (client-map-3d-frame-gate.ts) uses its own
// instance to tell a moving camera from a still one.
//
// Reads the fields straight off the caller's objects: no allocation per call,
// since applyCamera runs per visible tile.

export type CameraInputsState = {
  readonly zoom: number;
  readonly camX: number;
  readonly camY: number;
  readonly camSubX: number;
  readonly camSubY: number;
};

export type CameraSceneOrigin = { readonly camX: number; readonly camY: number };

/**
 * A check that remembers the inputs it last saw: true when any of them
 * differs from the previous call (the first call is always true).
 */
export const createCameraInputsChangeCheck = (): ((
  state: CameraInputsState,
  width: number,
  height: number,
  sceneOrigin: CameraSceneOrigin
) => boolean) => {
  const last = { zoom: Number.NaN, width: -1, height: -1, camX: Number.NaN, camY: Number.NaN, camSubX: Number.NaN, camSubY: Number.NaN, sceneOriginCamX: Number.NaN, sceneOriginCamY: Number.NaN };
  return (state, width, height, sceneOrigin) => {
    const unchanged =
      last.zoom === state.zoom &&
      last.width === width &&
      last.height === height &&
      last.camX === state.camX &&
      last.camY === state.camY &&
      last.camSubX === state.camSubX &&
      last.camSubY === state.camSubY &&
      last.sceneOriginCamX === sceneOrigin.camX &&
      last.sceneOriginCamY === sceneOrigin.camY;
    if (unchanged) return false;
    last.zoom = state.zoom;
    last.width = width;
    last.height = height;
    last.camX = state.camX;
    last.camY = state.camY;
    last.camSubX = state.camSubX;
    last.camSubY = state.camSubY;
    last.sceneOriginCamX = sceneOrigin.camX;
    last.sceneOriginCamY = sceneOrigin.camY;
    return true;
  };
};
