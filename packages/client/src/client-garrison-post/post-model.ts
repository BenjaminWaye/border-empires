import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Dimensions in thousandths of a tile. The buried base seats the bunker on
// uneven slopes. Keep the cloth separate so its crest can vary per instance.
export function postModel(simplified = false) {
  const parts: BufferGeometry[] = [];
  const navy = 0x20324b;
  const brass = 0xc39e5c;
  const black = 0x131a22;
  const slate = 0x3c4653;
  function paint(part: BufferGeometry, tint: number) {
    const color = new Color(tint);
    const colors = new Float32Array(part.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    part.setAttribute("color", new Float32BufferAttribute(colors, 3));
    parts.push(part);
  }
  function tier(top: number, bottom: number, y: number, height: number, tint: number) {
    paint(new CylinderGeometry(top, bottom, height, 8, 1, false, Math.PI / 8).translate(0, y, 0), tint);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, angle = 0) {
    paint(new BoxGeometry(w, h, d).translate(x, y, z).rotateY(angle), tint);
  }

  tier(86, 88, -31, 74, 0x49453f);
  tier(89, 89, 6, 6, slate);
  tier(86, 87, 10, 3, brass);
  tier(71, 86, 33, 45, 0xa69e89);
  tier(73, 74, 56, 4, brass);
  tier(71, 73, 60, 5, navy);
  if (!simplified) {
    tier(56, 58, 64, 4, slate);
    tier(54, 55, 66, 2, brass);
    tier(53, 53, 68, 3, navy);
  }
  if (!simplified) for (let i = 1; i <= 7; i++) {
    const angle = i * Math.PI / 4;
    box(0, 35, 72, 35, 12, 4, slate, angle);
    box(0, 35, 74, 31, 7, 3, black, angle);
    box(0, 41, 73, 36, 2, 4, brass, angle);
  }
  if (!simplified) for (const x of [-18, 18]) {
    box(x, 71, 4, 20, 3, 25, brass);
    for (let i = -2; i <= 2; i++) box(x, 73, 4 + i * 4, 16, 2, 2, black);
    box(x * 1.23, 25, 76, 5, 44, 13, slate);
    box(x * 1.23, 26, 83, 2, 40, 2, brass);
  }
  box(0, 24, 79, 40, 39, 5, black);
  box(0, 46, 74, 52, 6, 17, brass);
  box(0, 49, 74, 54, 3, 17, navy);
  box(0, 42, 82, 16, 2, 2, 0xffdb8b);
  box(0, 3, 90, 49, 5, 20, slate);
  if (!simplified) for (let i = 0; i < 4; i++) box(0, 6, 83 + i * 5, 42, 1.3, 1.5, 0x8e8879);
  box(0, 72, -19, 13, 7, 13, slate);
  box(0, 105, -19, 3, 65, 3, brass);
  box(0, 138, -19, 5, 5, 5, brass);
  const geometry = mergeGeometries(parts).scale(0.001, 0.001, 0.001);
  for (const part of parts) part.dispose();
  return geometry;
}
