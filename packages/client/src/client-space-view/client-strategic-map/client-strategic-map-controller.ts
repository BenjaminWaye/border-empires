// Mounts the 2D strategic map (design doc §22) as an overlay canvas on top of
// the 3D Space View canvas. Zooming the 3D camera out past the wide view
// reveals it; clicking a system flies the 3D camera in on that system and
// hides it again. The map is flat, so it doubles as the 2D accessibility path
// for devices that can't run the 3D scene.
import type { SpacePlanetViewModel } from "../client-space-view-state.js";
import type { SystemMarkers } from "../client-space-view-markers.js";
import { drawStrategicMap, type MapRaid, type StrategicMapModel } from "./client-strategic-map-renderer.js";
import {
  buildStarlanes,
  buildStrategicNodes,
  computeTerritoryPatches,
  DEFAULT_MAP_VIEW,
  fitTransform,
  pickNodeAt,
  type MapView
} from "./client-strategic-map-layout.js";
import { DRAG_THRESHOLD_PX, LEAVE_GATHER_MS, LEAVE_PINCH_RATIO, LEAVE_QUIET_MS, LEAVE_WHEEL_PX, atWidest, clampView, wheelPixels, zoomAbout } from "./client-strategic-map-gestures.js";

export type StrategicMapControllerDeps = {
  screen: HTMLElement;
  // Called with a seasonId when a system is clicked; the caller flies the 3D
  // camera in on it. The controller hides itself first.
  onSelectSystem: (seasonId: string) => void;
  // Called when the Court landmark at the centre is pressed.
  onSelectCourt?: () => void;
  // Called when the map closes through its Galaxy View button.
  onClose: () => void;
  // Fires whenever the map appears or disappears, so the chrome button can relabel.
  onVisibleChange?: (visible: boolean) => void;
  // Zooming out further once the map is at its widest: the way on out to the Sector Map. It is handed a callback
  // for when that closes, after which a new gesture must again start after a pause.
  onZoomedOutPastWidest?: (onReturn: () => void) => void;
  // Whether that way out exists in this build; while it does, a hint says so at the widest.
  canZoomOutPastWidest?: () => boolean;
  now?: () => number;
};

export type StrategicMapController = {
  setPlanets: (models: ReadonlyArray<SpacePlanetViewModel>) => void;
  // Marks systems the player's Probes are orbiting (§26.7).
  setOrbiting: (seasonIds: ReadonlySet<string>) => void;
  // Every raid in the air, drawn on the map (§29.4).
  setRaids: (raids: ReadonlyArray<MapRaid>) => void;
  // Smoke after a hit and builds in progress (§31).
  setMarkers: (markers: ReadonlyMap<string, SystemMarkers>) => void;
  show: () => void;
  hide: () => void;
  // Recentres and zooms on the Court landmark at the middle of the map.
  focusCore: () => void;
  isVisible: () => boolean;
  resize: () => void;
  dispose: () => void;
};

export const buildStrategicMapModel = (
  models: ReadonlyArray<SpacePlanetViewModel>,
  orbiting: ReadonlySet<string> = new Set()
): StrategicMapModel => {
  const nodes = buildStrategicNodes(models);
  const lanes = buildStarlanes(nodes);
  return { nodes, lanes, patches: computeTerritoryPatches(nodes, lanes), orbiting };
};

export const createStrategicMapController = (deps: StrategicMapControllerDeps): StrategicMapController => {
  const canvas = document.createElement("canvas");
  canvas.className = "sv-strategic-canvas";
  canvas.dataset.spaceViewStrategicCanvas = "";
  canvas.hidden = true;
  deps.screen.appendChild(canvas);

  // A second way out that lives on the map itself, so it is never scrolled
  // off a narrow top bar.
  const exitButton = document.createElement("button");
  exitButton.type = "button";
  exitButton.className = "sv-btn sv-strategic-exit";
  exitButton.dataset.spaceViewStrategicExit = "";
  exitButton.textContent = "Galaxy View";
  exitButton.hidden = true;
  deps.screen.appendChild(exitButton);

  // Zooming on out is otherwise invisible (review of PR 3217): a hint shows at the widest.
  const zoomOutHint = document.createElement("div");
  zoomOutHint.className = "sv-strategic-zoom-hint";
  zoomOutHint.dataset.spaceViewZoomOutHint = "";
  zoomOutHint.textContent = "Zoom out for the Sector Map";
  zoomOutHint.hidden = true;
  deps.screen.appendChild(zoomOutHint);
  const updateZoomOutHint = (): void => {
    zoomOutHint.hidden = !(visible && deps.onZoomedOutPastWidest && (deps.canZoomOutPastWidest?.() ?? true) && atWidest(view));
  };

  let orbiting: ReadonlySet<string> = new Set();
  let raids: ReadonlyArray<MapRaid> = [];
  let markers: ReadonlyMap<string, SystemMarkers> = new Map();
  let model: StrategicMapModel = buildStrategicMapModel([]);
  let frame = 0;
  let visible = false;
  let width = 1;
  let height = 1;
  let view: MapView = DEFAULT_MAP_VIEW;
  const now = deps.now ?? Date.now;
  // Leaving past the widest (client-strategic-map-gestures.ts): the wheel gesture under way, and the pinch's.
  let lastWheelAt = 0;
  let wheelArmed = false;
  let wheelOutward = 0;
  let pinchOutward = 1;
  let pinchSpent = false;
  const disarm = (): void => {
    lastWheelAt = now();
    wheelArmed = false;
    wheelOutward = 0;
  };
  const leave = (): void => {
    disarm();
    deps.onZoomedOutPastWidest?.(disarm);
  };

  const resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, deps.screen.clientWidth);
    height = Math.max(1, deps.screen.clientHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const render = (): void => {
    if (!visible) return;
    const ctx = canvas.getContext("2d");
    if (ctx) drawStrategicMap(ctx, model, width, height, Date.now(), view);
    frame = requestAnimationFrame(render);
  };

  const hide = (): void => {
    if (!visible) return;
    visible = false;
    canvas.hidden = true;
    exitButton.hidden = true;
    updateZoomOutHint();
    cancelAnimationFrame(frame);
    deps.onVisibleChange?.(false);
  };

  const show = (): void => {
    if (visible) return;
    visible = true;
    view = DEFAULT_MAP_VIEW;
    // The zoom that revealed the map may still be running: it must pause before it can carry on out.
    disarm();
    canvas.hidden = false;
    exitButton.hidden = false;
    updateZoomOutHint();
    resize();
    frame = requestAnimationFrame(render);
    deps.onVisibleChange?.(true);
  };

  const fitScale = (): number => fitTransform(width, height).scale;
  const zoomBy = (factor: number, cx: number, cy: number): void => {
    view = zoomAbout(view, factor, cx, cy, width, height, fitScale());
    updateZoomOutHint();
  };
  // At the widest a pinch in gathers towards leaving; spreading first gives back what it gathered, so a wobble
  // in between does not start the count again, and only then zooms in.
  const pinchBy = (factor: number, cx: number, cy: number): void => {
    if (atWidest(view) && (factor < 1 || pinchOutward < 1)) {
      pinchOutward = Math.min(1, pinchOutward * factor);
      if (!pinchSpent && pinchOutward <= LEAVE_PINCH_RATIO) {
        pinchSpent = true;
        leave();
      }
      return;
    }
    pinchOutward = 1;
    zoomBy(factor, cx, cy);
  };

  const pick = (x: number, y: number) => pickNodeAt(model.nodes, fitTransform(width, height, 28, view).toScreen, x, y);
  const coreHit = (x: number, y: number): boolean => {
    const c = fitTransform(width, height, 28, view).toScreen({ x: 0, y: 0 });
    return Math.hypot(c.x - x, c.y - y) <= 22;
  };

  // Drag to pan, wheel or pinch to zoom; a press that barely moves is a click.
  const pointers = new Map<number, { x: number; y: number }>();
  let dragged = 0;
  let pinchDistance = 0;
  const local = (event: PointerEvent | WheelEvent): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const onPointerDown = (event: PointerEvent): void => {
    pointers.set(event.pointerId, local(event));
    dragged = 0;
    pinchDistance = 0;
    pinchOutward = 1;
    // A pinch that starts zoomed in stops at the widest; leaving takes a new one.
    pinchSpent = !atWidest(view);
    canvas.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent): void => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const now = local(event);
    pointers.set(event.pointerId, now);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinchDistance > 0) pinchBy(distance / pinchDistance, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      pinchDistance = distance;
      dragged = DRAG_THRESHOLD_PX + 1;
      return;
    }
    dragged += Math.hypot(now.x - before.x, now.y - before.y);
    if (dragged > DRAG_THRESHOLD_PX) view = clampView({ ...view, panX: view.panX + now.x - before.x, panY: view.panY + now.y - before.y }, fitScale());
  };
  const onPointerUp = (event: PointerEvent): void => {
    const start = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    pinchDistance = 0;
    canvas.releasePointerCapture?.(event.pointerId);
    if (!start || dragged > DRAG_THRESHOLD_PX) return;
    const node = pick(start.x, start.y);
    if (node) {
      hide();
      deps.onSelectSystem(node.model.seasonId);
    } else if (coreHit(start.x, start.y)) deps.onSelectCourt?.();
  };
  const onPointerCancel = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    pinchDistance = 0;
  };
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // A sideways scroll (deltaY 0) is not a zoom.
    if (event.deltaY === 0) return;
    const at = local(event);
    const time = now();
    const gap = time - lastWheelAt;
    lastWheelAt = time;
    if (gap >= LEAVE_QUIET_MS) {
      // A new gesture: it may leave only if it starts at the widest, and keeps what earlier notches gathered.
      if (!wheelArmed || gap >= LEAVE_GATHER_MS) wheelOutward = 0;
      wheelArmed = atWidest(view);
    }
    if (event.deltaY > 0 && atWidest(view)) {
      wheelOutward += wheelPixels(event);
      if (wheelArmed && wheelOutward >= LEAVE_WHEEL_PX) leave();
      return;
    }
    wheelOutward = 0;
    zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15, at.x, at.y);
  };
  const onExit = (): void => {
    hide();
    deps.onClose();
  };
  exitButton.addEventListener("click", onExit);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  return {
    setPlanets: (models) => {
      model = { ...buildStrategicMapModel(models, orbiting), raids, markers };
    },
    setMarkers: (next) => {
      markers = next;
      model = { ...model, markers };
    },
    setRaids: (next) => {
      raids = next;
      model = { ...model, raids };
    },
    setOrbiting: (seasonIds) => {
      orbiting = seasonIds;
      model = { ...model, orbiting };
    },
    show,
    hide,
    focusCore: () => {
      view = clampView({ zoom: 2.2, panX: 0, panY: 0 }, fitScale());
      updateZoomOutHint();
    },
    isVisible: () => visible,
    resize: () => {
      if (visible) resize();
    },
    dispose: () => {
      hide();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("wheel", onWheel);
      exitButton.removeEventListener("click", onExit);
      exitButton.remove();
      zoomOutHint.remove();
      canvas.remove();
    }
  };
};
