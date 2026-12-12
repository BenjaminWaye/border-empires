import { ExtrudeGeometry, Shape } from "three";

/** Centred unit armour block. One bevel segment gives a clean machined edge
 * without the subdivisions of a rounded box. Shared by instanced machinery
 * and the merged town kit; the caller owns the returned geometry. */
export const createChamferedUnitBox = (): ExtrudeGeometry => {
  const face = new Shape();
  face.moveTo(-0.46, -0.46); face.lineTo(0.46, -0.46);
  face.lineTo(0.46, 0.46); face.lineTo(-0.46, 0.46); face.closePath();
  return new ExtrudeGeometry(face, { depth: 0.92, bevelEnabled: true,
    bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, steps: 1, curveSegments: 1 }).translate(0, 0, -0.46);
};
