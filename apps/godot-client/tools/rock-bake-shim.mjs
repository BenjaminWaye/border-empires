// Stands in for the web slice's map (diorama-slice-map.ts) when the massif
// code is run over a real exported world: see tools/bake-rock.mjs.
const world = globalThis.__rockBakeWorld;
// A new name makes the massif code carve again (tools/rock-sculpt.mjs `carve`).
export const dioramaLayout = () => world.layout ?? "godot";
export const dioramaRockRegion = () => world.region;
export const dioramaTileKindAt = (tileX, tileZ) =>
  tileX >= 0 && tileZ >= 0 && tileX < world.width && tileZ < world.height && world.terrain[tileZ * world.width + tileX] === 2 ? "MOUNTAIN" : "GRASS";
