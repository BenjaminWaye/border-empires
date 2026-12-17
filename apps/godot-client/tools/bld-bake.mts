// Building models for the Godot map layer (rows M57, M58, M63, M64 of
// docs/web-ui-map.md), baked from the web client's own factories by
// export-models.mts (which calls bakeBuildings at its end):
//
// - bld-afc-module-<tech>: each of the 22 late-game AFC modules
//   (client-map-3d-afc-module-family.ts) plus the generic cartridge, built at
//   the origin with yaw 0, so Godot can dock it on any socket.
// - bld-afc-rig-<part>: the landing AFC (animated = true) split into rigid
//   parts so Godot can unfold the arms and slide the bays out exactly as
//   client-map-3d-afc-deployment.ts poses them: core, one bay (bay-local), one
//   cable pair (unit stretch along +x), and each leg's three segments (upper,
//   shin, toe) in leg-local space around their hinges.
// - bld-observatory-dim: the Aether Tower with its glow pieces dimmed
//   (client-map-3d-ambaric-transformer-dim.ts), for a tower switched off.
// - bld-umbrite-rig: the Umbrite extraction rig on a refined deposit.
// - bld-mine, bld-crystal-mine: the Mine (Titanium) and Crystal Mine (Gems).
//
// Run only these: EXPORT_ONLY=^bld- apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts

type Three = any;
type WriteModel = (name: string, build: (scene: any) => void, approximateShaders?: boolean) => Promise<void>;

export const MODULE_FACTORIES: Record<string, [string, string]> = {
  trade: ["client-industrial-tooling-module/client-map-3d-industrial-tooling-module.ts", "createIndustrialToolingModuleOverlay"],
  masonry: ["client-map-3d-titanium-forge-module.ts", "createTitaniumForgeModuleOverlay"],
  leatherworking: ["client-map-3d-rigging-works-module.ts", "createRiggingWorksModuleOverlay"],
  "crystal-lattices": ["client-map-3d-aether-resonance-module.ts", "createAetherResonanceModuleOverlay"],
  workshops: ["client-map-3d-umbrite-synthesis-module.ts", "createUmbriteSynthesisModuleOverlay"],
  siegecraft: ["client-map-3d-siege-lens-foundry-module.ts", "createSiegeLensFoundryModuleOverlay"],
  logistics: ["client-map-3d-transposition-array-module.ts", "createTranspositionArrayModuleOverlay"],
  harborcraft: ["client-map-3d-aetherward-coil-module.ts", "createAetherwardCoilModuleOverlay"],
  "terrain-engineering": ["client-map-3d-geoform-engine-module.ts", "createGeoformEngineModuleOverlay"],
  navigation: ["client-map-3d-tideway-lattice-module.ts", "createTidewayLatticeModuleOverlay"],
  aeronautics: ["client-map-3d-stratospheric-dockyard-module.ts", "createStratosphericDockyardModuleOverlay"],
  radar: ["client-map-3d-resonance-grid-module.ts", "createResonanceGridModuleOverlay"],
  "matterwright-retort": ["client-map-3d-matterwright-retort-module.ts", "createMatterwrightRetortModuleOverlay"],
  alchemy: ["client-map-3d-titanium-synthesis-module.ts", "createTitaniumSynthesisModuleOverlay"],
  "fortified-walls": ["client-map-3d-bastion-master-die-module.ts", "createBastionMasterDieModuleOverlay"],
  steelworking: ["client-map-3d-thunderplate-induction-module.ts", "createThunderplateInductionModuleOverlay"],
  "muster-discipline": ["client-map-3d-hive-mind-module.ts", "createHiveMindModuleOverlay"],
  "muster-command": ["client-map-3d-hive-mind-ii-module.ts", "createHiveMindIiModuleOverlay"],
  "global-trade-networks": ["client-map-3d-neural-assembly-core-module.ts", "createNeuralAssemblyCoreModuleOverlay"],
  "conveyor-networks": ["client-map-3d-reserve-lattice-module.ts", "createReserveLatticeModuleOverlay"],
  "remade-concordat": ["client-map-3d-ancillary-control-core-module.ts", "createAncillaryControlCoreModuleOverlay"],
  "advanced-synthetication": ["client-map-3d-catalyst-fabricator-module.ts", "createCatalystFabricatorModuleOverlay"],
  generic: ["client-map-3d-afc-generic-module.ts", "createAfcGenericModuleOverlay"]
};

// Slot keys of createFabricationComplexOverlay in the order it adds them to the scene.
const AFC_BASE_SLOTS = [
  "baseDisc", "bodyLow", "chamberGlass", "tierLow", "tierMid", "tierHigh", "topCap", "core", "dot",
  "socketPad", "socketRing", "socketCollar", "cable", "shoulder", "upperArm", "elbow", "forearm", "claw"
];
const RIG_GROUPS: Record<string, { slots: string[]; instances: number[] }> = {
  core: { slots: ["baseDisc", "bodyLow", "chamberGlass", "tierLow", "tierMid", "tierHigh", "topCap", "core", "dot", "body-*"], instances: [] },
  bay: { slots: ["socketPad", "socketRing", "socketCollar", "bay-*"], instances: [0] },
  cable: { slots: ["cable"], instances: [0, 1] },
  upper: { slots: ["shoulder", "upperArm", "upper-*"], instances: [0] },
  shin: { slots: ["elbow", "forearm", "shin-*"], instances: [0] },
  toe: { slots: ["claw", "toe-*"], instances: [0] }
};

export const bakeBuildings = async ({ THREE, writeModel, clientSrc }: { THREE: Three; writeModel: WriteModel; clientSrc: (path: string) => string }): Promise<void> => {
  for (const [tech, [file, factory]] of Object.entries(MODULE_FACTORIES)) {
    const module = await import(clientSrc(file));
    await writeModel(`bld-afc-module-${tech}`, (scene) => {
      const overlay = module[factory](scene, 1);
      overlay.addInstance(0, 0, 0, 0, 10, 10, true);
      overlay.commit();
      overlay.update(0);
    });
  }

  const { createFabricationComplexOverlay, AFC_SOCKET_RING_RADIUS } = await import(clientSrc("client-map-3d-fabrication-complex.ts"));
  const { createAfcFinishGeometry, AFC_FINISHES } = await import(clientSrc("client-map-3d-afc-finish.ts"));
  const { AFC_ARM_JOINTS, afcLegAzimuth } = await import(clientSrc("client-map-3d-afc-legs.ts"));
  const finishes = createAfcFinishGeometry(true, 8, AFC_SOCKET_RING_RADIUS);
  const slotKeys = [...AFC_BASE_SLOTS];
  for (const [part, geometries] of Object.entries(finishes) as Array<[string, Record<string, unknown>]>) {
    for (const finish of AFC_FINISHES) if (geometries[finish]) slotKeys.push(`${part}-${finish}`);
  }
  const legYaw = afcLegAzimuth(0);
  const pivots: Record<string, { radius: number; height: number }> = { upper: AFC_ARM_JOINTS.shoulder, shin: AFC_ARM_JOINTS.elbow, toe: AFC_ARM_JOINTS.wrist };
  for (const [group, { slots, instances }] of Object.entries(RIG_GROUPS)) {
    const local = new THREE.Matrix4();
    if (group === "bay") local.makeTranslation(-AFC_SOCKET_RING_RADIUS, 0, 0);
    if (group === "cable") local.makeTranslation(-0.47, 0, 0);
    const pivot = pivots[group];
    if (pivot) local.makeTranslation(-pivot.radius, -pivot.height, 0).multiply(new THREE.Matrix4().makeRotationY(legYaw));
    const wanted = (key: string): boolean => slots.some((slot) => slot.endsWith("*") ? key.startsWith(slot.slice(0, -1)) : key === slot);
    await writeModel(`bld-afc-rig-${group}`, (scene) => {
      const added: any[] = [];
      const add = scene.add.bind(scene);
      scene.add = (...objects: any[]) => { added.push(...objects); return add(...objects); };
      const overlay = createFabricationComplexOverlay(scene, 1, undefined, true);
      overlay.addInstance(0, 0, 0, 10, 10, true);
      overlay.commit();
      if (added.length !== slotKeys.length) throw new Error(`AFC slot order changed (${added.length} meshes, ${slotKeys.length} keys)`);
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const matrix = new THREE.Matrix4();
      added.forEach((mesh, slot) => {
        const keep = wanted(slotKeys[slot]!);
        for (let i = 0; i < mesh.count; i += 1) {
          if (!keep || (instances.length > 0 && !instances.includes(i))) { mesh.setMatrixAt(i, zero); continue; }
          mesh.getMatrixAt(i, matrix);
          mesh.setMatrixAt(i, matrix.premultiply(local));
        }
      });
    });
  }

  const { createAmbaricTransformerOverlay } = await import(clientSrc("client-map-3d-ambaric-transformer-overlay.ts"));
  await writeModel("bld-observatory-dim", (scene) => {
    const overlay = createAmbaricTransformerOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, 0, 0, true, true);
    overlay.commit();
  });

  const { createUmbriteExtractionRigOverlay } = await import(clientSrc("client-map-3d-umbrite-extraction-rig.ts"));
  await writeModel("bld-umbrite-rig", (scene) => {
    const overlay = createUmbriteExtractionRigOverlay(scene, 1);
    overlay.addInstance(0, 0, 0, 0, 0);
    overlay.commit();
  });

  // M56: the Mine (Titanium) and Crystal Mine (Gems) of the web's infrastructure models; a refined deposit and a MINE structure.
  const { createDistrictOverlay } = await import(clientSrc("client-town-district/district-overlay.ts"));
  for (const [name, kind] of [["bld-mine", "MINE"], ["bld-crystal-mine", "CRYSTAL_MINE"]] as const) {
    await writeModel(name, (scene) => {
      const overlay = createDistrictOverlay(scene, 1);
      overlay.add({ kind, x: 0, y: 0, z: 0, foundation: false, operational: true });
      overlay.commit();
    });
  }
};
