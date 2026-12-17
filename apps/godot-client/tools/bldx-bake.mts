// Moving parts of the AFC modules (row M58 of docs/web-ui-map.md), baked from
// the web client's own module factories by export-models.mts (which calls
// bakeBuildingsX at its end).
//
// Six of the 22 modules animate in update(nowMs) (trade, masonry, siegecraft,
// muster-discipline, muster-command, advanced-synthetication); the rest are
// static. For each, the factory is run at many clock times; an instance whose
// matrix changes is a moving part, and moving parts sharing one motion form a
// group. Written:
//   bldx-mod-<tech>-static   the module without its moving parts
//   bldx-mod-<tech>-m<g>     group g's parts at their rest pose (clock 0)
//   scripts/bldx_mod_tracks.gd  each group's motion over one period as
//       samples of Delta(t) = M(t) * M(0)^-1 in module space (the transform
//       the group's rest pose receives), found by the web's own update().
//
// Run only these: EXPORT_ONLY=^bldx- apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODULE_FACTORIES } from "./bld-bake.mts";

type Three = any;
type WriteModel = (name: string, build: (scene: any) => void, approximateShaders?: boolean) => Promise<void>;

const ANIMATED = ["trade", "masonry", "siegecraft", "muster-discipline", "muster-command", "advanced-synthetication"];
const SAMPLES = 64;
const here = dirname(fileURLToPath(import.meta.url));

export const bakeBuildingsX = async ({ THREE, writeModel, clientSrc }: { THREE: Three; writeModel: WriteModel; clientSrc: (path: string) => string }): Promise<void> => {
  const lines: string[] = [];
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const round = (m: any): string => m.elements.map((v: number) => Math.round(v * 1e4)).join(",");
  for (const tech of ANIMATED) {
    const [file, factory] = MODULE_FACTORIES[tech]!;
    const module = await import(clientSrc(file));
    const open = () => {
      const scene = new THREE.Scene();
      const overlay = module[factory](scene, 1);
      overlay.addInstance(0, 0, 0, 0, 10, 10, false);
      overlay.commit();
      const meshes = scene.children.filter((child: any) => child.isInstancedMesh);
      return { scene, overlay, meshes };
    };
    const read = (meshes: any[]): any[][] => meshes.map((mesh) => Array.from({ length: mesh.count }, (_, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return m; }));
    const probe = open();
    probe.overlay.update(0);
    const rest = read(probe.meshes);
    const delta = (m: any, base: any): any => m.clone().multiply(base.clone().invert());
    const diff = (a: any, b: any): number => a.elements.reduce((worst: number, v: number, k: number) => Math.max(worst, Math.abs(v - b.elements[k])), 0);
    // The motion each instance makes at a few clocks: a moving part differs from its rest pose at some of them.
    const clocks = [137, 911, 2347, 4003, 6151];
    const motion = new Map<string, string>();
    const moved = new Set<string>();
    for (const ms of clocks) {
      probe.overlay.update(ms);
      read(probe.meshes).forEach((list, mi) => list.forEach((m, i) => {
        const key = `${mi}:${i}`;
        if (diff(m, rest[mi]![i]!) > 1e-6) moved.add(key);
        motion.set(key, `${motion.get(key) ?? ""}|${round(delta(m, rest[mi]![i]!))}`);
      }));
    }
    const groups = new Map<string, string[]>();
    for (const key of moved) groups.set(motion.get(key)!, [...(groups.get(motion.get(key)!) ?? []), key]);
    const sets = [...groups.values()];
    const indices = (key: string): [number, number] => key.split(":").map(Number) as [number, number];
    await writeModel(`bldx-mod-${tech}-static`, (scene) => {
      const built = module[factory](scene, 1);
      built.addInstance(0, 0, 0, 0, 10, 10, false);
      built.commit();
      built.update(0);
      const meshes = scene.children.filter((child: any) => child.isInstancedMesh);
      for (const set of sets) for (const key of set) { const [mi, i] = indices(key); meshes[mi].setMatrixAt(i, zero); }
    });
    for (const [g, set] of sets.entries()) {
      await writeModel(`bldx-mod-${tech}-m${g}`, (scene) => {
        const built = module[factory](scene, 1);
        built.addInstance(0, 0, 0, 0, 10, 10, false);
        built.commit();
        built.update(0);
        const meshes = scene.children.filter((child: any) => child.isInstancedMesh);
        meshes.forEach((mesh: any, mi: number) => { for (let i = 0; i < mesh.count; i += 1) if (!set.includes(`${mi}:${i}`)) mesh.setMatrixAt(i, zero); });
      });
      // The period: the first clock the representative part is back where it was, moving the same way.
      const [mi, i] = indices(set[0]!);
      const at = (ms: number): any => { probe.overlay.update(ms); return delta(read(probe.meshes)[mi]![i]!, rest[mi]![i]!); };
      const identity = new THREE.Matrix4();
      const step = at(4);
      // How far the part ever strays sets how close "back where it was" must be.
      let reach = 0;
      for (let ms = 100; ms < 30000; ms += 100) reach = Math.max(reach, diff(at(ms), identity));
      const close = Math.max(1e-6, reach * 0.04);
      let period = 0;
      let left = false;
      for (let ms = 40; ms < 60000 && period === 0; ms += 4) {
        const off = diff(at(ms), identity);
        if (off > reach * 0.5) left = true;
        if (!left || off >= close) continue;
        // ...and heading the same way (a swing back through the rest pose does not count).
        const here0 = at(ms);
        const ahead = at(ms + 4);
        const want = step.elements.map((v: number, k: number) => v - identity.elements[k]);
        const wanted = Math.max(...want.map(Math.abs));
        const sameWay = ahead.elements.every((v: number, k: number) => Math.abs((v - here0.elements[k]) - want[k]) <= 0.5 * wanted + 1e-9);
        if (sameWay) period = ms;
      }
      // Refine to the closest return near the first coarse hit.
      let best = Number.POSITIVE_INFINITY;
      let refined = period;
      for (let ms = period - 400; period > 0 && ms <= period + 400; ms += 0.5) {
        const off = diff(at(ms), identity);
        if (off < best) { best = off; refined = ms; }
      }
      period = Math.round(refined);
      if (period === 0) { console.warn(`${tech} group ${g}: no period found`); period = 20000; }
      const out: string[] = [];
      const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
      for (let s = 0; s < SAMPLES; s += 1) {
        at((s / SAMPLES) * period).decompose(position, quaternion, scale);
        out.push(...[position.x, position.y, position.z, quaternion.x, quaternion.y, quaternion.z, quaternion.w, scale.x, scale.y, scale.z].map((v) => v.toFixed(5)));
      }
      lines.push(`\t"${tech}|${g}": [${period}.0, [${out.join(", ")}]],`);
      console.log(`${tech} m${g}: ${set.length} parts, period ${period} ms`);
    }
  }
  if (!process.env.EXPORT_ONLY || /bldx/.test(process.env.EXPORT_ONLY)) {
    writeFileSync(join(here, "..", "scripts", "bldx_mod_tracks.gd"), `class_name BldxModTracks
extends RefCounted
## Generated by tools/bldx-bake.mts (row M58): the moving parts of the AFC
## modules that animate on the web. "<tech>|<group>" -> [period ms, ${SAMPLES}
## samples of 10 floats: position xyz, rotation xyzw, scale xyz]; each sample
## is the transform the group's rest pose (bldx-mod-<tech>-m<group>) receives
## at that fraction of the period.

const SAMPLES := ${SAMPLES}
const TRACKS := {
${lines.join("\n")}
}
`);
  }
};
