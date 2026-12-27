import { type Fog, PerspectiveCamera, type Scene, type WebGLRenderer } from "three";

const ZOOM = 15;
const TILT = 0.72;
const SIZE = { width: 640, height: 480 };

/** Takes a small picture of the planet around a point. Must run inside a frame, before the screen is drawn. */
export const takePicture = (renderer: WebGLRenderer, scene: Scene, fog: Fog, at: { readonly x: number; readonly z: number }, worldWidth: number): string => {
  const screen = renderer.domElement;
  const ratio = renderer.getPixelRatio();
  const [wide, tall] = [screen.width / ratio, screen.height / ratio];
  const w = Math.min(wide, (tall * 4) / 3);
  const h = (w * 3) / 4;
  const camera = new PerspectiveCamera(38, 4 / 3, 0.5, 220);
  Object.assign(fog, { near: ZOOM + 14, far: ZOOM + 58 });
  renderer.setViewport(0, 0, w, h);
  renderer.clear();
  // The planet wraps, so its edges are drawn again on either side.
  for (const copy of [0, -1, 1]) {
    camera.position.set(at.x - copy * worldWidth, Math.sin(TILT) * ZOOM, at.z + Math.cos(TILT) * ZOOM);
    camera.lookAt(at.x - copy * worldWidth, 0.2, at.z);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }
  const picture = document.createElement("canvas");
  Object.assign(picture, SIZE);
  picture.getContext("2d")?.drawImage(screen, 0, screen.height - h * ratio, w * ratio, h * ratio, 0, 0, SIZE.width, SIZE.height);
  renderer.setViewport(0, 0, wide, tall);
  return picture.toDataURL("image/jpeg", 0.9);
};
