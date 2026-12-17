// Effect models for the Godot map layer (rows M18, M19 of docs/web-ui-map.md),
// baked from the web client's own factories by export-models.mts (which calls
// bakeFxw at its end):
//
// - fxw-holo-body / fxw-holo-door / fxw-holo-lock: the Holo-Locked Stack
//   (client-waystation-holo-crates/holo-crate-model-3d.ts HOLO_CRATE_PARTS) split
//   by role so the opening can swing the door (door parts are hinge-local) and
//   burst the seal orb (lock parts are anchor-local).
// - fxw-dropship: the Imperial dropship hull (client-map-3d-salvage-dropship.ts)
//   with its ramp, legs, thruster plumes and lights switched off; Godot adds
//   those back as moving parts.
//
// Run only these: EXPORT_ONLY=^fxw- apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts

type Three = any;
type WriteModel = (name: string, build: (scene: any) => void, approximateShaders?: boolean) => Promise<void>;

export const bakeFxw = async ({ THREE, writeModel, clientSrc }: { THREE: Three; writeModel: WriteModel; clientSrc: (path: string) => string }): Promise<void> => {
  const crate = await import(clientSrc("client-waystation-holo-crates/holo-crate-model-3d.ts"));
  const roles: Array<[string, string[]]> = [["body", ["static", "interior"]], ["door", ["door"]], ["lock", ["lock"]]];
  for (const [name, wanted] of roles) {
    await writeModel(`fxw-holo-${name}`, (scene) => {
      const geometries = crate.createHoloCrateGeometries();
      const materials = crate.createHoloCrateMaterials(undefined);
      for (const part of crate.HOLO_CRATE_PARTS) {
        if (!wanted.includes(part.role)) continue;
        const mesh = new THREE.Mesh(geometries[part.geometry], materials[part.material]);
        part.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
        scene.add(mesh);
      }
    });
  }

  const { createSalvageDropship } = await import(clientSrc("client-salvage-delivery-fx/client-map-3d-salvage-dropship.ts"));
  await writeModel("fxw-dropship", (scene) => {
    const ship = createSalvageDropship(null, undefined);
    ship.update({ visible: true, height: 0, offsetDy: 0, pitch: 0, alpha: 1, rampOpen: 0, burn: 0, heat: 0, legs: 0, dust: 0 }, 0);
    ship.group.traverse((object: any) => {
      if (object.isMesh && object.material?.blending === THREE.AdditiveBlending) object.visible = false;
    });
    scene.add(ship.group);
  });
};
