import { ACESFilmicToneMapping, AdditiveBlending, Color, CylinderGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, PCFSoftShadowMap, PMREMGenerator, RingGeometry, Scene, WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createAfcOverlayGroup } from "@client/client-map-3d-afc-module-family.js";
import { createAfcDropFxLayer } from "@client/client-map-3d-afc-drop-fx/client-map-3d-afc-drop-fx.js";
import { AFC_JOIN_DESCENT_MS, AFC_JOIN_TOTAL_MS } from "@client/client-afc-join-drop/client-afc-join-drop-timeline.js";
import { createConstructionPodFxLayer } from "@client/client-map-3d-construction/client-map-3d-construction-pod-fx.js";
import { planPodFlight } from "@client/client-map-3d-construction/client-map-3d-construction-pod-flight.js";
import { PROJECTS, projectOf, RULES } from "../rules/content.js";
import { neighbours, xOf, yOf, type Grid } from "../rules/hex.js";
import type { Hex } from "../rules/types.js";
import { createBorders } from "./borders.js";
import { createCamera, type CameraRig } from "./camera.js";
import { centreOf, clamp01, hash, HEX, mapDepth, mapWidth, wrapDelta } from "./layout.js";
import { landmarksOf, type Landmark } from "./landmarks.js";
import { inThickWood, joinsOf } from "./joins.js";
import { createMarkers, type Marker } from "./markers.js";
import { createPieces, type Standing } from "./pieces.js";
import { takePicture } from "./snapshot.js";
import { createTerrain } from "./terrain.js";
import { createWildlife } from "./wildlife.js";

export type Climate = { readonly temperature: number; readonly oxygen: number; readonly oceans: number };
export type Afc = { readonly hex: number; readonly color: string; readonly modules: readonly string[]; readonly owner: number; readonly life: readonly string[]; readonly landsAt: number };
export type Overlay = { readonly places: readonly Landmark[]; readonly reach: ReadonlySet<number> | undefined; readonly allowed: ReadonlySet<number> | undefined; readonly glow?: string | undefined; readonly selected: number; readonly doomed: readonly number[]; /** Low ground already filling with the water ordered today. */ readonly wet: readonly number[]; readonly markers: readonly Marker[] };

export type Stage = {
  readonly rig: CameraRig;
  readonly show: (hexes: readonly Hex[], colors: readonly string[], climate: Climate, afcs: readonly Afc[], overlay: Overlay, bornAt: ReadonlyMap<number, number>, instant?: boolean) => void;
  /** The AFC falls from orbit; returns when its landing gear is down. */
  readonly dropAfc: (hex: number, startAt: number) => number;
  /** A courier drone flies from an AFC to a site; returns when its load touches down. */
  readonly deliver: (from: number, to: number, startAt: number) => number;
  readonly waterfall: (hex: number, startAt: number) => void;
  /** Fire over a hex a House has struck. */
  readonly blaze: (hex: number, startAt: number) => void;
  readonly pulse: (hex: number, color: string, startAt: number) => void;
  readonly float: (hex: number, text: string, color: string, startAt: number) => void;
  readonly skipEffects: () => void;
  /** A small picture of the ground around a hex, without labels, once the land has settled. */
  readonly picture: (hex: number) => Promise<string>;
  readonly setNight: (night: boolean) => void;
  /** Drifts slowly around the planet until the player touches the map. */
  readonly drift: (on: boolean) => void;
};

const MODEL_IDS = [...new Set(PROJECTS.flatMap((project) => (project.model ? [project.model] : [])))];
const MOONLIGHT = new Color("#9db8ff");
const DUST_SKY = new Color("#6d3a29");
const BLUE_SKY = new Color("#5f9fc0");

const FLAMES: readonly (readonly [number, number])[] = [[-0.3, 0.1], [0.28, 0.2], [0, -0.28], [0.05, 0.3]];

export const createStage = (canvas: HTMLCanvasElement, grid: Grid, onTap: (hex: number) => void): Stage => {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.autoClear = false;
  const scene = new Scene();
  const width = mapWidth(grid);
  const depth = mapDepth(grid);
  const sky = DUST_SKY.clone();
  const skyGoal = DUST_SKY.clone();
  const shownSky = DUST_SKY.clone();
  const fog = new Fog(sky, 40, 90);
  scene.fog = fog;
  const environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  const sun = new DirectionalLight("#ffe2bd", 3.1);
  sun.position.set(width / 2 - 26, 34, depth / 2 - 14);
  sun.target.position.set(width / 2, 0, depth / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 4, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const fill = new HemisphereLight("#ffd9b8", "#5a3527", 1.15);
  scene.add(sun, sun.target, fill);

  const terrain = createTerrain(scene, grid);
  const borders = createBorders(scene, grid, terrain);
  const pieces = createPieces(scene, grid, terrain, environment);
  const wildlife = createWildlife(scene, grid, terrain);
  const markers = createMarkers(scene, grid);
  const afcGroup = createAfcOverlayGroup(scene, RULES.houses, environment, MODEL_IDS);
  const drops = createAfcDropFxLayer(scene, environment);
  const pods = createConstructionPodFxLayer(scene);
  const heightOf = (hex: number): number => { const at = centreOf(grid, hex); return terrain.heightAt(at.x, at.z, hex); };

  const rig = createCamera(canvas, width, depth, (x, z, ray) => {
    const marked = markers.hexAt(ray);
    if (marked !== undefined) { onTap(marked); return; }
    let best = -1;
    let near = Infinity;
    for (let hex = 0; hex < grid.width * grid.height; hex += 1) {
      const at = centreOf(grid, hex);
      const gap = Math.hypot(wrapDelta(at.x - x, width), at.z - z);
      if (gap < near) { near = gap; best = hex; }
    }
    if (near <= HEX) onTap(best);
  });

  let wanted: { hex: number; done: (image: string) => void } | undefined;
  let dark = 0;
  let darkGoal = 0;
  let drifting = false;
  canvas.addEventListener("pointerdown", () => { drifting = false; });
  let standing: Standing[] = [];
  let shownAfcs: readonly Afc[] = [];
  let lastBorders: Parameters<typeof borders.draw>[0] | undefined;
  let lastMarkers: readonly Marker[] = [];
  let settled = false;
  let landedCount = -1;
  type Burst = { mesh: Mesh<CylinderGeometry | RingGeometry, MeshBasicMaterial>; start: number; ms: number; kind: "fall" | "ring" | "flame" };
  const bursts: Burst[] = [];
  const fallGeometry = new CylinderGeometry(0.12, 0.62, 1, 18, 1, true);
  const ringGeometry = new RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);

  const greenOf = (hexes: readonly Hex[], hex: number, climate: Climate): number => {
    const at = hexes[hex];
    if (!at || at.terrain !== "land") return 0;
    if (at.piece?.kind === "forest") return 1;
    const around = neighbours(grid, hex);
    const lush = around.filter((n) => hexes[n]?.piece?.kind === "forest").length * 0.16 + around.filter((n) => hexes[n]?.terrain === "ocean").length * 0.07;
    // Mosses creep in on their own as the air thickens and the ground warms.
    const spread = clamp01((climate.oxygen * 0.75 + climate.temperature * 0.25 - hash(hex, 21) * 0.55) * 1.25);
    return Math.min(0.92, lush + spread);
  };

  const redrawGround = (): void => {
    if (lastBorders) borders.draw(lastBorders);
    markers.set(lastMarkers, heightOf);
  };
  const placeAfcs = (nowMs: number): void => {
    afcGroup.clear();
    landedCount = 0;
    for (const afc of shownAfcs) {
      if (nowMs < afc.landsAt) continue;
      landedCount += 1;
      const at = centreOf(grid, afc.hex);
      afcGroup.addAfc(at.x, at.z, heightOf(afc.hex), xOf(grid, afc.hex), yOf(grid, afc.hex), afc.modules.map((id) => projectOf(id).model ?? ""));
    }
    afcGroup.commit();
  };

  const burst = (kind: Burst["kind"], hex: number, color: string, start: number, ms: number, [dx, dz]: readonly [number, number] = [0, 0]): void => {
    const at = centreOf(grid, hex);
    const mesh = new Mesh<CylinderGeometry | RingGeometry, MeshBasicMaterial>(kind === "ring" ? ringGeometry : fallGeometry, new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    mesh.position.set(at.x + dx, heightOf(hex) + 0.08, at.z + dz);
    mesh.userData["ground"] = mesh.position.y;
    // Fire is brighter than any leaf, so trees never hide it.
    if (kind === "flame") { mesh.material.depthTest = false; mesh.renderOrder = 4; }
    mesh.visible = false;
    scene.add(mesh);
    bursts.push({ mesh, start, ms, kind });
  };
  const updateBursts = (nowMs: number): void => {
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const entry = bursts[i];
      if (!entry) continue;
      const age = (nowMs - entry.start) / entry.ms;
      if (age >= 1) { scene.remove(entry.mesh); entry.mesh.material.dispose(); bursts.splice(i, 1); continue; }
      entry.mesh.visible = age >= 0;
      if (entry.kind === "ring") { entry.mesh.scale.setScalar(0.4 + age * 2.3); entry.mesh.material.opacity = 0.8 * (1 - age); }
      else if (entry.kind === "flame") {
        // Licks up from the ground, flickers, and sinks.
        const tall = Math.min(1, age * 5) * (1 - age * age) * (2.3 + 0.4 * Math.sin(nowMs / 45 + i * 2));
        entry.mesh.scale.set(0.85, tall, 0.85);
        entry.mesh.position.y = (entry.mesh.userData["ground"] as number) + tall / 2;
        entry.mesh.material.opacity = 0.85 * Math.min(1, (1 - age) * 2);
      } else {
        const drop = Math.min(1, age * 3);
        entry.mesh.scale.set(1, 14 * drop, 1);
        entry.mesh.position.y = 14 - 7 * drop;
        entry.mesh.material.opacity = 0.75 * Math.min(1, (1 - age) * 2.2);
      }
    }
  };

  const resize = (): void => {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 2 : 1.75));
    renderer.setSize(w, h, false);
    rig.resize(w, h);
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  let last = performance.now();
  const frame = (nowMs: number): void => {
    const dt = Math.min(0.5, (nowMs - last) / 1000);
    last = nowMs;
    const moved = terrain.update(dt, nowMs);
    if (moved) { settled = false; } else if (!settled) { settled = true; redrawGround(); placeAfcs(nowMs); }
    if (shownAfcs.filter((afc) => nowMs >= afc.landsAt).length !== landedCount) placeAfcs(nowMs);
    pieces.update(nowMs, moved);
    afcGroup.update(nowMs);
    drops.update(nowMs);
    pods.update(nowMs);
    wildlife.update(nowMs);
    dark += (darkGoal - dark) * (1 - Math.exp(-dt * 2));
    sun.intensity = 3.1 - dark * 2.1;
    fill.intensity = 1.15 - dark * 0.45;
    sun.color.set("#ffe2bd").lerp(MOONLIGHT, dark);
    pieces.night(dark);
    if (drifting) rig.nudge(dt * 0.9);
    updateBursts(nowMs);
    markers.update(nowMs, rig.zoom());
    sky.lerp(skyGoal, 1 - Math.exp(-dt * 0.9));
    fog.color.copy(sky);
    fog.near = rig.zoom() + 14;
    fog.far = rig.zoom() + 58;
    rig.update(dt, nowMs);
    // The planet wraps, so the same map is drawn again to the east and west where it shows.
    shownSky.copy(sky).multiplyScalar(1 - dark * 0.62);
    fog.color.copy(shownSky);
    renderer.setClearColor(shownSky);
    if (wanted && settled && dark < 0.05) {
      const { hex, done } = wanted;
      wanted = undefined;
      markers.show(false);
      done(takePicture(renderer, scene, fog, centreOf(grid, hex), width));
      markers.show(true);
      fog.near = rig.zoom() + 14;
      fog.far = rig.zoom() + 58;
    }
    renderer.clear();
    const { camera } = rig;
    markers.arrange(camera);
    const home = camera.position.x;
    const half = rig.zoom() * Math.max(0.75, camera.aspect * 0.75) + 4;
    renderer.shadowMap.autoUpdate = true;
    for (const copy of [0, -1, 1]) {
      if (copy === -1 && rig.target.x - half > -HEX) continue;
      if (copy === 1 && rig.target.x + half < width - HEX) continue;
      camera.position.x = home - copy * width;
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = false;
    }
    camera.position.x = home;
    camera.updateMatrixWorld();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    rig,
    show: (hexes, colors, climate, afcs, overlay, bornAt, instant = false) => {
      const cold = 1 - climate.temperature;
      hexes.forEach((hex, i) => {
        const built = hex.piece !== undefined && hex.piece.kind !== "forest";
        const pole = Math.min(yOf(grid, i), grid.height - 1 - yOf(grid, i));
        terrain.setTarget(i, {
          height: hex.terrain === "ocean" ? -0.75 : hex.terrain === "ice" ? 0.42 : overlay.wet.includes(i) ? -0.42 : hex.basin >= 0 ? -0.24 : 0.2 + hex.height * 0.42,
          water: hex.terrain === "ocean" ? 1 : overlay.wet.includes(i) ? 0.62 : 0,
          green: greenOf(hexes, i, climate),
          frost: hex.terrain === "ice" ? 1 : hex.terrain === "ocean" ? 0 : pole <= 2 ? cold * (0.62 - pole * 0.18) : 0,
          damp: hex.basin >= 0 ? 1 : 0,
          flat: built ? 1 : hex.terrain === "ocean" ? 0.6 : 0
        }, instant);
      });
      standing = hexes.flatMap((hex, i): Standing[] => {
        const color = colors[hex.owner] ?? "#ffffff";
        const born = bornAt.get(i) ?? -1e6;
        const levee: Standing[] = hex.walled && hex.terrain === "land" ? [{ hex: i, what: "levee", color, bornAt: born }] : [];
        if (hex.owner < 0) return [];
        if (!hex.piece) return [{ hex: i, what: "camp", color, bornAt: born }, ...levee];
        if (hex.piece.kind === "afc") return [];
        if (hex.piece.kind === "forest") return [{ hex: i, what: "forest", color, bornAt: born, lush: hex.piece.grown === true, open: inThickWood(hexes, grid, i) }, ...levee];
        if (hex.piece.kind === "building") return [{ hex: i, what: projectOf(hex.piece.project ?? "").look ?? "lab", color, bornAt: born, grand: hex.piece.grown === true || (projectOf(hex.piece.project ?? "").points ?? 0) >= 5 }, ...levee];
        const green = neighbours(grid, i).filter((n) => hexes[n]?.piece?.kind === "forest").length;
        return [{ hex: i, what: hex.piece.grown ? "city3" : green >= 4 ? "city2" : green >= 2 ? "city1" : "city0", color, bornAt: born }];
      }).concat(joinsOf(hexes, grid, colors, bornAt), landmarksOf(overlay.places, bornAt));
      pieces.set(standing);
      const lives = (id: string): Set<number> => new Set(afcs.flatMap((afc) => (afc.life.includes(id) ? [afc.owner] : [])));
      const [fish, song, elder, graze, bloom] = [["great-fish", "warm-currents"], ["songbirds"], ["old-growth"], ["herds", "great-migration"], ["pollinators", "orchards"]].map((ids) => new Set(ids.flatMap((id) => [...lives(id)]))) as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];
      const where = (test: (hex: Hex, i: number) => boolean): number[] => hexes.flatMap((hex, i) => (test(hex, i) ? [i] : []));
      const seas = where((hex) => hex.terrain === "ocean");
      const open = (hex: Hex): boolean => hex.terrain === "land" && !hex.piece;
      const from = (owner: number, hex: number): number => { const a = centreOf(grid, afcs.find((afc) => afc.owner === owner)?.hex ?? 0); const b = centreOf(grid, hex); return Math.hypot(wrapDelta(a.x - b.x, width), a.z - b.z); };
      wildlife.set({
        birds: where((hex) => hex.piece?.kind === "forest" && hex.piece.grown === true),
        songbirds: where((hex) => hex.piece?.kind === "forest" && song.has(hex.owner)),
        elders: where((hex) => hex.piece?.kind === "forest" && hex.piece.grown === true),
        herds: where((hex, i) => open(hex) && (graze.has(hex.owner) || (climate.oxygen >= 0.45 && hash(i, 31) < climate.oxygen * 0.45))),
        flowers: where((hex) => (open(hex) && bloom.has(hex.owner)) || (hex.piece?.kind === "forest" && elder.has(hex.owner)) || hex.piece?.grown === true),
        reefs: where((hex) => hex.reef !== undefined && hex.terrain === "ocean"),
        fish: [...new Set([...fish].flatMap((owner) => [...seas].sort((a, b) => from(owner, a) - from(owner, b)).slice(0, 5)))]
      });
      shownAfcs = afcs;
      lastBorders = { owners: hexes.map((hex) => hex.reef ?? hex.owner), colors, ...overlay };
      lastMarkers = overlay.markers;
      redrawGround();
      placeAfcs(performance.now());
      skyGoal.lerpColors(DUST_SKY, BLUE_SKY, clamp01(climate.oxygen * 0.6 + climate.oceans * 0.25 + climate.temperature * 0.15));
      if (instant) sky.copy(skyGoal);
    },
    dropAfc: (hex, startAt) => {
      const at = centreOf(grid, hex);
      drops.spawn(at.x, at.z, heightOf(hex), startAt);
      burst("ring", hex, "#ffcf9a", startAt + AFC_JOIN_DESCENT_MS, 1200);
      setTimeout(() => rig.shake(1), Math.max(0, startAt + AFC_JOIN_DESCENT_MS - performance.now()));
      return startAt + AFC_JOIN_TOTAL_MS;
    },
    deliver: (from, to, startAt) => {
      const a = centreOf(grid, from);
      const b = centreOf(grid, to);
      const offset = { dx: wrapDelta(a.x - b.x, width), dz: a.z - b.z };
      const launch = (): void => pods.spawn(`site-${to}`, b.x, b.z, heightOf(to), startAt, offset, { maxTransitMs: 1300 });
      setTimeout(launch, Math.max(0, startAt - performance.now()));
      return startAt + planPodFlight(offset.dx, offset.dz, 1300).touchdownAtMs;
    },
    waterfall: (hex, startAt) => { burst("fall", hex, "#8fe3ff", startAt, 1700); burst("ring", hex, "#8fe3ff", startAt + 500, 1300); },
    blaze: (hex, startAt) => { ["#ff6a1f", "#ff9a3c", "#ffd27a", "#ff7d2a"].forEach((color, i) => burst("flame", hex, color, startAt + i * 170, 4200 - i * 250, FLAMES[i])); burst("ring", hex, "#ff5a2a", startAt, 1200); },
    pulse: (hex, color, startAt) => burst("ring", hex, color, startAt, 1000),
    float: (hex, text, color, startAt) => markers.float(hex, text, color, startAt, heightOf(hex)),
    setNight: (night) => { darkGoal = night ? 1 : 0; },
    picture: (hex) => new Promise((done) => { wanted = { hex, done }; }),
    drift: (on) => { drifting = on; },
    skipEffects: () => { pods.clear(); for (const entry of bursts) entry.start = -1e6; }
  };
};
