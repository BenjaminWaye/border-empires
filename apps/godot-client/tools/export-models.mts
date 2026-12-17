// Exports the production 3D models to GLB for the Godot client.
//
// The game's map models are not authored files: they are built by the
// three.js client's overlay factories (createTownOverlay, createForest, ...).
// This script runs those same factories in Node, places one instance of each
// model at the origin, bakes the instanced meshes into plain geometry and
// writes one GLB per model plus models/manifest.json.
//
// Run from the repo root:
//   apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const clientRoot = join(here, "..", "..", "..", "packages", "client");
const outDir = join(here, "..", "models");
const requireFromClient = createRequire(join(clientRoot, "package.json"));
const fromClient = (specifier: string): string => pathToFileURL(requireFromClient.resolve(specifier)).href;
const clientSrc = (path: string): string => pathToFileURL(join(clientRoot, "src", path)).href;

// The factories touch DOM APIs (canvas textures, FileReader for GLB output).
const { Window } = await import(fromClient("happy-dom"));
const domWindow = new Window() as unknown as Record<string, unknown>;
for (const key of ["document", "FileReader", "Blob", "HTMLCanvasElement", "HTMLImageElement", "Image"]) {
  Object.defineProperty(globalThis, key, { value: domWindow[key], configurable: true, writable: true });
}
(globalThis as { window?: unknown }).window ??= globalThis;

const threeDir = join(clientRoot, "node_modules", "three");
const THREE = await import(pathToFileURL(join(threeDir, "build", "three.module.js")).href);
const { GLTFExporter } = await import(pathToFileURL(join(threeDir, "examples", "jsm", "exporters", "GLTFExporter.js")).href);
const { mergeGeometries, mergeVertices } = await import(pathToFileURL(join(threeDir, "examples", "jsm", "utils", "BufferGeometryUtils.js")).href);
const shared = await import(fromClient("@border-empires/shared"));

const world = JSON.parse(readFileSync(join(here, "..", "data", "world.json"), "utf8"));
shared.setWorldSeed(world.seed, world.mapStyle, shared.CURRENT_WORLDGEN_VERSION);

type Manifest = Record<string, { file: string; size: number[]; min: number[]; surfaces: number; triangles: number; notes: string[]; marks?: number[][] }>;
const manifest: Manifest = {};

// Flattens whatever a factory added to the scene into one merged mesh per
// material: instanced meshes are expanded, instance colours become vertex
// colours, and anything glTF cannot carry (custom shaders) is noted.
let animSurfaces: Array<number[][] | undefined> = [];
let animMode = false;
let currentName = "";
const bake = (scene: InstanceType<typeof THREE.Scene>, notes: string[], approximateShaders: boolean): InstanceType<typeof THREE.Group> => {
  scene.updateMatrixWorld(true);
  const byMaterial = new Map<unknown, { material: any; geometries: any[] }>();
  scene.traverse((object: any) => {
    if (!object.isMesh || !object.visible || !object.geometry?.attributes?.position) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const material = materials[0];
    if (!material || material.visible === false) return;
    // Custom-shader meshes are effects (ground glows, beams, light pools);
    // they need a Godot shader of their own rather than a flat stand-in.
    if (material.isShaderMaterial) {
      object.geometry.computeBoundingBox();
      const flat = object.geometry.boundingBox.max.y - object.geometry.boundingBox.min.y < 0.02;
      if (!approximateShaders || flat) {
        notes.push("custom-shader effect mesh omitted");
        return;
      }
    }
    const count = object.isInstancedMesh ? object.count : 1;
    for (let i = 0; i < count; i += 1) {
      const matrix = new THREE.Matrix4();
      if (object.isInstancedMesh) object.getMatrixAt(i, matrix);
      matrix.premultiply(object.matrixWorld);
      if (Math.abs(matrix.determinant()) < 1e-12) continue; // hidden (zero-scaled) instance
      let geometry = object.geometry.clone();
      if (geometry.index) geometry = geometry.toNonIndexed();
      geometry.applyMatrix4(matrix);
      // The animation attributes live in the factory's own space: carry pivots (a.xyz, a point) and axes /
      // drift vectors (b.xyz, directions) through the same matrix as the positions.
      if (geometry.attributes.animA && geometry.attributes.animB) {
        const animA = geometry.attributes.animA;
        const animB = geometry.attributes.animB;
        const origin = new THREE.Vector3().applyMatrix4(matrix);
        const point = new THREE.Vector3();
        for (let v = 0; v < animA.count; v += 1) {
          point.set(animA.getX(v), animA.getY(v), animA.getZ(v)).applyMatrix4(matrix);
          animA.setXYZ(v, point.x, point.y, point.z);
          point.set(animB.getX(v), animB.getY(v), animB.getZ(v)).applyMatrix4(matrix).sub(origin);
          animB.setXYZ(v, point.x, point.y, point.z);
        }
      }
      const vertexCount = geometry.attributes.position.count;
      const colors = new Float32Array(vertexCount * 3).fill(1);
      const source = material.vertexColors ? geometry.attributes.color : undefined;
      const tint = new THREE.Color(1, 1, 1);
      if (object.isInstancedMesh && object.instanceColor) object.getColorAt(i, tint);
      for (let v = 0; v < vertexCount; v += 1) {
        colors[v * 3] = (source ? source.getX(v) : 1) * tint.r;
        colors[v * 3 + 1] = (source ? source.getY(v) : 1) * tint.g;
        colors[v * 3 + 2] = (source ? source.getZ(v) : 1) * tint.b;
      }
      // Mountain snow caps are painted by a shader patch from these two
      // attributes; bake the same rule into the vertex colours.
      const cap = geometry.attributes.aCap;
      const snowLine = geometry.attributes.aSnowLine;
      if (cap && snowLine) {
        for (let v = 0; v < vertexCount; v += 1) {
          if (cap.getX(v) * (snowLine.getX(v) > 0.001 ? 1 : 0) > 0.5) colors.set([0.94, 0.95, 0.97], v * 3);
        }
      }
      // flatShading derives normals per face in the shader; bake face normals.
      if (material.flatShading) geometry.computeVertexNormals();
      const clean = new THREE.BufferGeometry();
      clean.setAttribute("position", geometry.attributes.position);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      clean.setAttribute("normal", geometry.attributes.normal);
      clean.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const entry = byMaterial.get(material) ?? { material, geometries: [], rows: [[0, 0, 0, 0, 0, 0, 0, 0]], ids: new Map<string, number>() };
      // Town animation (town-animation-shaders.ts): the web's per-vertex pivot / rate / axis / phase. glTF custom
      // attributes and vertex order do not survive Godot's importer, so each vertex carries only an id in its UV
      // (0: not animated) and the surface's table of (animA, animB) rows goes to <model>.anim.bin; the Godot town
      // shader reads the row by id (town_anim.gd).
      if (animMode) {
        const ids = new Float32Array(vertexCount * 2);
        const animA = geometry.attributes.animA;
        const animB = geometry.attributes.animB;
        if (animA && animB) {
          for (let v = 0; v < vertexCount; v += 1) {
            if (animA.getW(v) === 0) continue;
            const row = [animA.getX(v), animA.getY(v), animA.getZ(v), animA.getW(v), animB.getX(v), animB.getY(v), animB.getZ(v), animB.getW(v)].map((value) => Math.round(value * 1e5) / 1e5);
            const key = row.join(",");
            let id = entry.ids.get(key);
            if (id === undefined) { id = entry.rows.length; entry.rows.push(row); entry.ids.set(key, id); }
            ids[v * 2] = id;
          }
        }
        clean.setAttribute("uv", new THREE.BufferAttribute(ids, 2));
      }
      entry.geometries.push(clean);
      byMaterial.set(material, entry);
    }
  });
  const group = new THREE.Group();
  for (const { material, geometries, rows } of byMaterial.values()) {
    let exported = material;
    if (material.isShaderMaterial || !(material.isMeshStandardMaterial || material.isMeshBasicMaterial)) {
      // Custom-shader meshes: keep the real geometry and take the body and
      // glow colours from the shader's own uniforms.
      const uniformColors = Object.entries(material.uniforms ?? {}).filter(([, uniform]: [string, any]) => uniform?.value?.isColor) as Array<[string, any]>;
      const glow = uniformColors.find(([key]) => /glow|orange|(?<!high)light|core|energy|teal|cyan|amber|redhot|verdigris|glass|gold/i.test(key));
      // The body is the metal/stone colour (uCopper, uIron, uBrass...), not whichever uniform comes first.
      const body = uniformColors.find(([key]) => /copper|iron|brass|stone|dark|deep|body|base/i.test(key)) ?? uniformColors[0];
      if (material.isShaderMaterial) notes.push("animated custom shader approximated by a flat material (geometry is exact)");
      exported = new THREE.MeshStandardMaterial({
        color: material.color ?? body?.[1].value ?? (currentName.includes("cartographers") ? new THREE.Color(0xf0d060) : new THREE.Color(0.7, 0.7, 0.7)),
        emissive: material.emissive ?? glow?.[1].value.clone().multiplyScalar(0.35) ?? new THREE.Color(0, 0, 0),
        roughness: 0.85,
        transparent: material.transparent === true,
        opacity: material.opacity ?? 1,
        side: material.side
      });
    } else {
      exported = material.clone();
      // Canvas-generated textures do not exist in Node; colours and vertex
      // colours carry the look, and the dropped maps are recorded.
      for (const slot of ["map", "metalnessMap", "roughnessMap", "normalMap", "emissiveMap", "aoMap", "alphaMap", "bumpMap", "envMap"]) {
        if (exported[slot] && slot !== "envMap") notes.push(`${slot} texture dropped`);
        exported[slot] = null;
      }
      exported.onBeforeCompile = () => {};
    }
    exported.vertexColors = true;
    if (material.flatShading) exported.flatShading = true;
    const merged = mergeVertices(mergeGeometries(geometries, false));
    animSurfaces.push(animMode && rows.length > 1 ? rows : undefined);
    group.add(new THREE.Mesh(merged, exported));
  }
  return group;
};

// EXPORT_ONLY=<regex>: re-export only the models whose names match, keeping
// the rest of models/ and manifest.json as they are.
const only = process.env.EXPORT_ONLY ? new RegExp(process.env.EXPORT_ONLY) : undefined;
if (only) {
  try { Object.assign(manifest, JSON.parse(readFileSync(join(outDir, "manifest.json"), "utf8"))); } catch { /* first export */ }
}

const writeModel = async (name: string, build: (scene: InstanceType<typeof THREE.Scene>) => void, approximateShaders = false): Promise<void> => {
  if (only && !only.test(name)) return;
  const scene = new THREE.Scene();
  const notes: string[] = [];
  try {
    build(scene);
  } catch (error) {
    console.warn(`skip ${name}: ${(error as Error).message}`);
    return;
  }
  currentName = name;
  animSurfaces = [];
  animMode = name.startsWith("town-");
  const group = bake(scene, notes, approximateShaders);
  if (group.children.length === 0) {
    console.warn(`skip ${name}: factory produced no meshes`);
    return;
  }
  const bounds = new THREE.Box3().setFromObject(group);
  const size = bounds.getSize(new THREE.Vector3());
  let triangles = 0;
  for (const child of group.children as any[]) triangles += child.geometry.index.count / 3;
  let glb: ArrayBuffer;
  try {
    glb = await new GLTFExporter().parseAsync(group, { binary: true });
  } catch (error) {
    console.warn(`skip ${name}: ${(error as Error).message}`);
    return;
  }
  writeFileSync(join(outDir, `${name}.glb`), Buffer.from(glb));
  if (animSurfaces.some((entry) => entry !== undefined)) {
    // [surface count], then per surface [row count (0: none), rows of animA xyzw + animB xyzw], little-endian float32.
    const parts: Float32Array[] = [Float32Array.of(animSurfaces.length)];
    for (const rows of animSurfaces) {
      if (!rows) { parts.push(Float32Array.of(0)); continue; }
      parts.push(Float32Array.of(rows.length), Float32Array.from(rows.flat()));
    }
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const all = new Float32Array(total);
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    writeFileSync(join(outDir, `${name}.anim.bin`), Buffer.from(all.buffer));
  }
  const round = (value: number): number => Math.round(value * 1000) / 1000;
  manifest[name] = { file: `${name}.glb`, size: size.toArray().map(round), min: bounds.min.toArray().map(round), surfaces: group.children.length, triangles, notes: [...new Set(notes)] };
  console.log(`${name}: ${group.children.length} surfaces, ${triangles} tris, ${size.toArray().map(round).join(" x ")}`);
};

mkdirSync(outDir, { recursive: true });

const { createTownOverlay } = await import(clientSrc("client-map-3d-town-overlay.ts"));
for (const tier of ["SETTLEMENT", "TOWN", "CITY", "GREAT_CITY", "METROPOLIS"]) {
  await writeModel(`town-${tier.toLowerCase()}`, (scene) => {
    const overlay = createTownOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, tier, 0, 0);
    overlay.commit();
  });
}

// Forest tiles vary by world position (layout, species, latitude), so export
// a handful of real forest tiles from each climate band.
const { createForest } = await import(clientSrc("client-map-3d-forest.ts"));
const forestTiles: Record<string, Array<[number, number]>> = { temperate: [], tropical: [] };
for (let y = 0; y < world.height; y += 1) {
  for (let x = (y * 7) % 5; x < world.width; x += 5) {
    if (!shared.isForestTileAt(x, y)) continue;
    const band = shared.isTropicalForestTileAt(x, y) ? "tropical" : "temperate";
    if (forestTiles[band]!.length < 6 && !forestTiles[band]!.some(([, ty]) => Math.abs(ty - y) < 6)) forestTiles[band]!.push([x, y]);
  }
}
for (const [band, tiles] of Object.entries(forestTiles)) {
  for (const [index, [x, y]] of tiles.entries()) {
    await writeModel(`forest-${band}-${index}`, (scene) => {
      const forest = createForest(scene, 1);
      forest.addInstance(0, 0, 0, x, y);
      forest.commit();
    });
  }
}

const { createDockOverlay } = await import(clientSrc("client-map-3d-dock-overlay.ts"));
await writeModel("dock", (scene) => {
  const overlay = createDockOverlay(scene, 1);
  overlay.addInstance(0, 0, 0, 0, 0, 0);
  overlay.commit();
});

const deposits: Array<[string, string, string, string]> = [
  ["titanium", "client-map-3d-titanium-deposit.ts", "createTitaniumDepositOverlay", "titaniumDepositVariantAt"],
  ["umbrite", "client-map-3d-umbrite-deposit.ts", "createUmbriteDepositOverlay", "umbriteDepositVariantAt"]
];
for (const [name, file, factory, variantAt] of deposits) {
  const module = await import(clientSrc(file));
  for (const variant of [0, 1, 2]) {
    let tile: [number, number] | undefined;
    for (let x = 0; x < 64 && !tile; x += 1) if (module[variantAt](x, 3) === variant) tile = [x, 3];
    if (!tile) continue;
    await writeModel(`${name}-${variant}`, (scene) => {
      const overlay = module[factory](scene, 1);
      overlay.addInstance(0, 0, 0, tile![0], tile![1]);
      overlay.commit();
    });
  }
}
const { createResourceOverlay } = await import(clientSrc("client-map-3d-resource-overlay.ts"));
for (const variant of [0, 1, 2]) {
  await writeModel(`gems-${variant}`, (scene) => {
    const overlay = createResourceOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, "GEMS", variant * 5 + 1, variant * 3 + 2);
    overlay.commit();
  });
}

const mountains = await import(clientSrc("client-map-3d-mountain-models.ts"));
for (const model of mountains.MOUNTAIN_MODELS) {
  for (const climate of ["temperate", "alpine"]) {
    await writeModel(`mountain-${model.role}-${String(model.name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${climate}`, (scene) => {
      scene.add(new THREE.Mesh(mountains.createMountainModelGeometry(model, climate), mountains.createMountainModelMaterial()));
    });
  }
}

// Relic site (scripts/wld_relic*.gd): client-relic-overlay/relic-core-geometry.ts, the
// weathered ziggurat. Six parts, one surface each in this fixed order: shell,
// armour, machinery, salvage, recess, light. The wear and colours are applied
// in Godot (wld_relic_aged.gdshader). Natural wonders are not in the game.
const relicGeometry = await import(clientSrc("client-relic-overlay/relic-core-geometry.ts"));
await writeModel("relic-core", (scene) => {
  const parts = relicGeometry.createRelicCoreGeometry();
  for (const [index, key] of ["shell", "armour", "machinery", "salvage", "recess", "light"].entries()) {
    const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.1 + index * 0.1, 0.5, 0.5), vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(parts[key], material));
  }
});
// The flagpole (relic-map-overlay.ts mastGeometry / barGeometry): iron mast, brass bar.
await writeModel("relic-flagpole", (scene) => {
  const mast = new THREE.CylinderGeometry(0.008, 0.010, 0.78, 6).translate(0, 0.39, 0);
  const bar = new THREE.CylinderGeometry(0.005, 0.005, 0.33, 6).rotateZ(Math.PI / 2).translate(0, 0.78, 0);
  scene.add(new THREE.Mesh(mast, new THREE.MeshStandardMaterial({ color: "#606360", roughness: 0.8, metalness: 0.15 })));
  scene.add(new THREE.Mesh(bar, new THREE.MeshStandardMaterial({ color: "#b39861", roughness: 0.8, metalness: 0.15 })));
});

const { createAfcOverlayGroup } = await import(clientSrc("client-map-3d-afc-module-family.ts"));
await writeModel("afc", (scene) => {
  const afc = createAfcOverlayGroup(scene, 1);
  afc.addAfc(0, 0, 0, 10, 10, []);
  afc.commit();
  afc.update(0);
});

const { createStructureReviewModel } = await import(clientSrc("client-structure-info-catalog/structure-review-model.ts"));
for (const kind of Object.keys(shared.STRUCTURE_DISPLAY_NAMES)) {
  await writeModel(`structure-${kind.toLowerCase().replace(/_/g, "-")}`, (scene) => {
    createStructureReviewModel(scene, kind, undefined, false).update(0);
  });
}

// Map-layer sites (apps/godot-client/scripts/wld_*.gd): watchtowers lit and
// dormant, waystations sealed and opened, the frontier deposits' raw sites,
// and the harbour's landing slipways (full and shrunk beside a structure).
const { createWatchtowerOverlay } = await import(clientSrc("client-map-3d-watchtower-overlay.ts"));
for (const activated of [false, true]) {
  await writeModel(activated ? "watchtower-active" : "watchtower", (scene) => {
    const overlay = createWatchtowerOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, 0, 0, { activated }, true);
    overlay.update(0);
  });
}
const { createWaystationOverlay } = await import(clientSrc("client-map-3d-waystation-overlay.ts"));
for (const activated of [false, true]) {
  await writeModel(activated ? "waystation-open" : "waystation", (scene) => {
    const overlay = createWaystationOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, 0, 0, { activated }, true);
    overlay.commit();
  });
}
const { createNetworkOverlay } = await import(clientSrc("client-resource-networks/network-models.ts"));
for (const kind of shared.NETWORK_RESOURCES as string[]) {
  for (const variant of [0, 1, 2]) {
    await writeModel(`${kind.toLowerCase().replace(/_/g, "-")}-${variant}`, (scene) => {
      const overlay = createNetworkOverlay(scene, 1, false);
      overlay.add({ x: 0, y: 0, z: 0, kind, variant, operational: true, foundation: false });
      overlay.commit();
    });
  }
}
for (const fit of ["full", "shrunk"]) {
  await writeModel(fit === "full" ? "harbour-slipway" : "harbour-slipway-shrunk", (scene) => {
    const overlay = createDockOverlay(scene, 1);
    overlay.addSlipway(0, 0, 0, 0, fit);
    overlay.commit();
  });
}

// Capture aftermath and battle scars (client-wreck-models/, drawn by
// client-map-3d-wreck-overlay.ts; placed by combat_map_aftermath.gd). One GLB
// per model key and variant; the char decals each model leaves on the ground
// are not baked (their texture is a canvas) but listed as `marks`
// ([x, z, radius]) for the Godot side to stamp.
const { createWreckOverlay3D } = await import(clientSrc("client-map-3d-wreck-overlay.ts"));
const wreckModels = await import(clientSrc("client-wreck-models/wreck-models.ts"));
const seedForVariant = (variant: number, variants: number): number => {
  for (let seed = 0; seed < 4096; seed += 1) if ((Math.imul(seed, 2654435761) >>> 0) % variants === variant) return seed;
  return 0;
};
const wreckList: Array<Record<string, unknown>> = [{ kind: "RELAY_BEACON" }, { kind: "FORT_BREACH" }, { kind: "RESOURCE_FIRE" }, { kind: "DOCK_FIRE" }];
for (const variant of ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]) wreckList.push({ kind: "SIEGE", variant });
for (let level = 1; level <= shared.WAR_SCAR_MAX_LEVEL; level += 1) for (const fresh of [false, true]) wreckList.push({ kind: "BATTLE_SCARS", level, fresh });
for (const model of wreckList) {
  const variants = wreckModels.wreckModelVariants(model);
  for (let variant = 0; variant < variants; variant += 1) {
    const name = `wreck-${wreckModels.wreckModelKey(model, variant).toLowerCase().replace(/_/g, "-")}`;
    await writeModel(name, (scene) => {
      const overlay = createWreckOverlay3D(scene);
      overlay.add(model, 0, 0, 0, seedForVariant(variant, variants), 0);
      overlay.commit();
      const marks = scene.getObjectByName("wreck-ground-marks");
      if (marks) marks.visible = false;
    });
    if (manifest[name]) manifest[name].marks = wreckModels.createWreckGeometry(model, variant).marks.map((m: { x: number; z: number; radius: number }) => [m.x, m.z, m.radius]);
  }
}

// Authored GLB files the client loads directly are copied as they are:
// farms and fishing sites (props.gd), the Insurgent camp and captured-town
// banner (live_game.gd), the patrolling marine (insurgent_patrols.gd) and the
// battle / march squads (combat_map_marines.gd: titan is the web's standard
// marine, heavy the titanium-gear one).
const authored = [
  "farmland-detailed.glb",
  "fishing-site.glb",
  "planetary-defense-camp.glb",
  "planetary-defense-banner.glb",
  "popup-marine-planetary-defense-24bone.glb",
  "popup-marine-titan-24bone.glb",
  "popup-marine-heavy-24bone.glb"
];
for (const file of authored.filter((name) => !only || only.test(name))) {
  copyFileSync(join(clientRoot, "public", "models", file), join(outDir, file));
  manifest[file.replace(".glb", "")] = { file, size: [], min: [], surfaces: 0, triangles: 0, notes: ["authored GLB copied from packages/client/public/models"] };
}

// Map-layer buildings (bld-*): AFC modules and landing rig, dimmed Aether Tower, Umbrite rig.
await (await import("./bld-bake.mts")).bakeBuildings({ THREE, writeModel, clientSrc });
await (await import("./bldx-bake.mts")).bakeBuildingsX({ THREE, writeModel, clientSrc });
await (await import("./bldx-hydro-bake.mts")).bakeHydrogarden({ THREE, writeModel, clientSrc });
await (await import("./fxw-bake.mts")).bakeFxw({ THREE, writeModel, clientSrc });

writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(`exported ${Object.keys(manifest).length} models`);
process.exit(0);
