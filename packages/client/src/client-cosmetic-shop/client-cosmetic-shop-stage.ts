// A small live 3D stage for the shop's pictures (client-cosmetic-shop-guard-
// preview.ts, client-cosmetic-shop-flag-preview.ts): its own renderer, lights
// and the map's building environment map, drawn into the slot that holds the
// still picture. The still is replaced only once the first frame has drawn;
// on any failure (no WebGL, a model fails to load) the still stays. It draws
// only while on screen, and once only when the player asks for reduced motion.
import { AmbientLight, Clock, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer, type Texture } from "three";
import { createBuildingEnvironmentTexture } from "../client-map-3d-atmosphere.js";

export type ShopStageScene = {
  /** Advances the scene by `dt` seconds; `nowMs` is the page clock. */
  tick: (dt: number, nowMs: number) => void;
  dispose: () => void;
};

export type ShopStageSetup = (scene: Scene, envMap: Texture, camera: PerspectiveCamera) => Promise<ShopStageScene>;

export type ShopStage = { dispose: () => void };

/** The stage's first draw marks the slot `is-live` and adds the canvas. */
export const mountShopStage = (slot: HTMLElement, setup: ShopStageSetup): ShopStage => {
  let disposed = false;
  let frame = 0;
  let renderer: WebGLRenderer | undefined;
  let envMap: Texture | undefined;
  let content: ShopStageScene | undefined;
  let observer: IntersectionObserver | undefined;
  const dispose = (): void => {
    disposed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    content?.dispose();
    envMap?.dispose();
    // dispose() alone keeps the GL context; browsers cap live contexts and drop
    // the oldest (the map's) once a reopened shop has piled up enough of them.
    renderer?.forceContextLoss();
    renderer?.dispose();
    renderer?.domElement.remove();
  };
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return { dispose };
  }
  const canvas = renderer.domElement;
  canvas.className = "shop-stage-live";
  canvas.setAttribute("aria-hidden", "true");
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(0.3, 0.6, 0.5);
  scene.add(sun);
  envMap = createBuildingEnvironmentTexture(renderer);
  const camera = new PerspectiveCamera(28, 1, 0.001, 100);

  void setup(scene, envMap, camera)
    .then((loaded) => {
      content = loaded;
      if (disposed || !renderer) {
        loaded.dispose();
        return;
      }
      const clock = new Clock();
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      let first = true;
      let onScreen = true;
      let running = false;
      const draw = (): void => {
        running = false;
        if (disposed || !renderer) return;
        const width = slot.clientWidth;
        const height = slot.clientHeight;
        if (width > 0 && height > 0) {
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }
        const dt = Math.min(clock.getDelta(), 0.1);
        if (!still) loaded.tick(dt, performance.now());
        renderer.render(scene, camera);
        if (first) {
          first = false;
          slot.classList.add("is-live");
          slot.appendChild(canvas);
        }
        if (still || !onScreen) return;
        running = true;
        frame = requestAnimationFrame(draw);
      };
      if (typeof IntersectionObserver === "function") {
        observer = new IntersectionObserver((entries) => {
          onScreen = entries.some((entry) => entry.isIntersecting);
          if (onScreen && !running && !still && !first) {
            clock.getDelta();
            draw();
          }
        });
        observer.observe(slot);
      }
      draw();
    })
    .catch(() => dispose());
  return { dispose };
};
