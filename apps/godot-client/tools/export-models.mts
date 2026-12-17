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

type Manifest = Record<string, { file: string; size: number[]; min: number[]; surfaces: number; triangles: number; notes: string[] }>;
const manifest: Manifest = {};

// Flattens whatever a factory added to the scene into one merged mesh per
// material: instanced meshes are expanded, instance colours become vertex
// colours, and anything glTF cannot carry (custom shaders) is noted.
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
      const entry = byMaterial.get(material) ?? { material, geometries: [] };
      entry.geometries.push(clean);
      byMaterial.set(material, entry);
    }
  });
  const group = new THREE.Group();
  for (const { material, geometries } of byMaterial.values()) {
    let exported = material;
    if (material.isShaderMaterial || !(material.isMeshStandardMaterial || material.isMeshBasicMaterial)) {
      // Natural wonders are drawn entirely by animated custom shaders. Until
      // those are ported, keep the real geometry and take the body and glow
      // colours from the shader's own uniforms.
      const uniformColors = Object.entries(material.uniforms ?? {}).filter(([, uniform]: [string, any]) => uniform?.value?.isColor) as Array<[string, any]>;
      const glow = uniformColors.find(([key]) => /glow|orange|light|core|energy/i.test(key));
      if (material.isShaderMaterial) notes.push("animated custom shader approximated by a flat material (geometry is exact)");
      exported = new THREE.MeshStandardMaterial({
        color: material.color ?? uniformColors[0]?.[1].value ?? new THREE.Color(0.7, 0.7, 0.7),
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
    group.add(new THREE.Mesh(mergeVertices(mergeGeometries(geometries, false)), exported));
  }
  return group;
};

const writeModel = async (name: string, build: (scene: InstanceType<typeof THREE.Scene>) => void, approximateShaders = false): Promise<void> => {
  const scene = new THREE.Scene();
  const notes: string[] = [];
  try {
    build(scene);
  } catch (error) {
    console.warn(`skip ${name}: ${(error as Error).message}`);
    return;
  }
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

const wonders = await import(clientSrc("client-map-3d-natural-wonders/client-map-3d-natural-wonder-overlays.ts"));
for (const type of ["FOUNDRY_HEART", "DEEPWATER_ENGINE", "CONSCRIPTION_ENGINE", "WARPRESS", "BASTION_FRAME", "CALCULATING_ENGINE", "QUICKFORGE", "WATCHTOWER_ENGINE", "CARTOGRAPHERS_LENS"]) {
  await writeModel(`wonder-${type.toLowerCase().replace(/_/g, "-")}`, (scene) => {
    const overlays = wonders.createNaturalWonderOverlays(scene, () => 0);
    overlays.addInstance(type, 0, 0, 0, 10, 10);
    overlays.commit();
    overlays.update(0);
  }, true);
}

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

// Authored GLB files the client loads directly are copied as they are:
// farms and fishing sites (props.gd), the Insurgent camp and captured-town
// banner (live_game.gd) and the patrolling marine (insurgent_patrols.gd).
const authored = [
  "farmland-detailed.glb",
  "fishing-site.glb",
  "planetary-defense-camp.glb",
  "planetary-defense-banner.glb",
  "popup-marine-planetary-defense-24bone.glb"
];
for (const file of authored) {
  copyFileSync(join(clientRoot, "public", "models", file), join(outDir, file));
  manifest[file.replace(".glb", "")] = { file, size: [], min: [], surfaces: 0, triangles: 0, notes: ["authored GLB copied from packages/client/public/models"] };
}

writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1));
console.log(`exported ${Object.keys(manifest).length} models`);
process.exit(0);
