// Single source of truth for "which AFC-Module tech id docks which 3D
// module family" (Manifest plan §10 step 10), plus a thin wrapper that
// fans an AFC instance + its docked modules out to the right overlays.
// A future branch adding the remaining module families only needs to add
// one entry here -- client-map-3d.ts never needs to change.
import type { Scene, Texture } from "three";
import type { AfcDeploymentPose } from "./client-afc-join-drop/client-afc-join-drop-timeline.js";
import { createFabricationComplexOverlay, AFC_SOCKET_COUNT, type FabricationComplexOverlay } from "./client-map-3d-fabrication-complex.js";
import { createAfcGenericModuleOverlay } from "./client-map-3d-afc-generic-module.js";
import { createIndustrialToolingModuleOverlay } from "./client-industrial-tooling-module/client-map-3d-industrial-tooling-module.js";
import { createAetherResonanceModuleOverlay } from "./client-map-3d-aether-resonance-module.js";
import { createAetherwardCoilModuleOverlay } from "./client-map-3d-aetherward-coil-module.js";
import { createAncillaryControlCoreModuleOverlay } from "./client-map-3d-ancillary-control-core-module.js";
import { createBastionMasterDieModuleOverlay } from "./client-map-3d-bastion-master-die-module.js";
import { createCatalystFabricatorModuleOverlay } from "./client-map-3d-catalyst-fabricator-module.js";
import { createGeoformEngineModuleOverlay } from "./client-map-3d-geoform-engine-module.js";
import { createHiveMindIiModuleOverlay } from "./client-map-3d-hive-mind-ii-module.js";
import { createHiveMindModuleOverlay } from "./client-map-3d-hive-mind-module.js";
import { createMatterwrightRetortModuleOverlay } from "./client-map-3d-matterwright-retort-module.js";
import { createNeuralAssemblyCoreModuleOverlay } from "./client-map-3d-neural-assembly-core-module.js";
import { createReserveLatticeModuleOverlay } from "./client-map-3d-reserve-lattice-module.js";
import { createResonanceGridModuleOverlay } from "./client-map-3d-resonance-grid-module.js";
import { createRiggingWorksModuleOverlay } from "./client-map-3d-rigging-works-module.js";
import { createSiegeLensFoundryModuleOverlay } from "./client-map-3d-siege-lens-foundry-module.js";
import { createStratosphericDockyardModuleOverlay } from "./client-map-3d-stratospheric-dockyard-module.js";
import { createThunderplateInductionModuleOverlay } from "./client-map-3d-thunderplate-induction-module.js";
import { createTidewayLatticeModuleOverlay } from "./client-map-3d-tideway-lattice-module.js";
import { createTitaniumForgeModuleOverlay } from "./client-map-3d-titanium-forge-module.js";
import { createTitaniumSynthesisModuleOverlay } from "./client-map-3d-titanium-synthesis-module.js";
import { createTranspositionArrayModuleOverlay } from "./client-map-3d-transposition-array-module.js";
import { createUmbriteSynthesisModuleOverlay } from "./client-map-3d-umbrite-synthesis-module.js";

type ModuleFamilyOverlay = {
  readonly clear: () => void;
  readonly addInstance: (sceneX: number, sceneZ: number, surfaceY: number, yaw: number, worldTileX: number, worldTileY: number, frozen?: boolean) => number;
  readonly commit: () => void;
  readonly update: (nowMs: number) => void;
  readonly dispose: () => void;
};

type ModuleFamilyFactory = (scene: Scene, maxInstances: number, buildingEnvironmentTexture?: Texture) => ModuleFamilyOverlay;

// Tech id -> module family factory. Every AFC_MODULE tech in tech-tree.json
// has an entry except `cryptography` (Counterphase Core), which has no model
// yet; a tech docked with no entry here gets a generic cartridge instead,
// see docs/manifest-afc-overlay-wiring-plan.md.
const MODULE_FAMILY_FACTORIES: Readonly<Record<string, ModuleFamilyFactory>> = {
  trade: createIndustrialToolingModuleOverlay,
  masonry: createTitaniumForgeModuleOverlay,
  leatherworking: createRiggingWorksModuleOverlay,
  "crystal-lattices": createAetherResonanceModuleOverlay,
  workshops: createUmbriteSynthesisModuleOverlay,
  siegecraft: createSiegeLensFoundryModuleOverlay,
  logistics: createTranspositionArrayModuleOverlay,
  harborcraft: createAetherwardCoilModuleOverlay,
  "terrain-engineering": createGeoformEngineModuleOverlay,
  navigation: createTidewayLatticeModuleOverlay,
  aeronautics: createStratosphericDockyardModuleOverlay,
  radar: createResonanceGridModuleOverlay,
  "matterwright-retort": createMatterwrightRetortModuleOverlay,
  alchemy: createTitaniumSynthesisModuleOverlay,
  "fortified-walls": createBastionMasterDieModuleOverlay,
  steelworking: createThunderplateInductionModuleOverlay,
  "muster-discipline": createHiveMindModuleOverlay,
  "muster-command": createHiveMindIiModuleOverlay,
  "global-trade-networks": createNeuralAssemblyCoreModuleOverlay,
  "conveyor-networks": createReserveLatticeModuleOverlay,
  "remade-concordat": createAncillaryControlCoreModuleOverlay,
  "advanced-synthetication": createCatalystFabricatorModuleOverlay
};

export const AFC_MODULE_FAMILY_TECH_IDS: readonly string[] = Object.keys(MODULE_FAMILY_FACTORIES);

/** One free-standing module model at the origin of `container` (rotated to its socket), for the landing sequence. */
export const createAfcModuleModel = (container: Scene, techId: string, yaw: number, worldTileX: number, worldTileY: number, buildingEnvironmentTexture?: Texture): Pick<ModuleFamilyOverlay, "update" | "dispose"> => {
  const model: ModuleFamilyOverlay = (MODULE_FAMILY_FACTORIES[techId] ?? createAfcGenericModuleOverlay)(container, 1, buildingEnvironmentTexture);
  model.addInstance(0, 0, 0, yaw, worldTileX, worldTileY);
  model.commit();
  return model;
};

type SocketAttachment = { x: number; y: number; z: number; yaw: number };

export type AfcOverlayGroup = {
  readonly clear: () => void;
  readonly commit: () => void;
  readonly update: (nowMs: number) => void;
  readonly dispose: () => void;
  readonly hasAt: (worldTileX: number, worldTileY: number) => boolean;
  // Docks the AFC itself plus up to AFC_SOCKET_COUNT of moduleTechIds (in
  // order) into their matching family overlay's next socket attachment.
  // `frozen`: remembered under fog -- every part holds its rest pose.
  readonly addAfc: (sceneX: number, sceneZ: number, surfaceY: number, worldTileX: number, worldTileY: number, moduleTechIds: readonly string[], frozen?: boolean, deployment?: AfcDeploymentPose) => void;
  /** Current scene-space socket for a rendered module. The delivery FX reads
   * this after the visible-terrain rebuild, so a cargo streak lands on the
   * same socket as the permanent module rather than the AFC tile centre. */
  readonly attachmentFor: (worldTileX: number, worldTileY: number, techId: string) => SocketAttachment | undefined;
  /** Which docked modules are still coming down. Such a module keeps its socket but is not drawn until settleLanded finds it seated. */
  readonly setLandingCheck: (isLanding: (worldTileX: number, worldTileY: number, techId: string) => boolean) => void;
  /** Call every frame: draws each held-back module whose landing is over, without waiting for a terrain rebuild. */
  readonly settleLanded: () => void;
};

export const createAfcOverlayGroup = (scene: Scene, maxAfcInstances: number, buildingEnvironmentTexture?: Texture, landingModuleIds?: readonly string[]): AfcOverlayGroup => {
  const afc: FabricationComplexOverlay = createFabricationComplexOverlay(scene, maxAfcInstances, buildingEnvironmentTexture, landingModuleIds !== undefined);
  const familyCapacity = maxAfcInstances * AFC_SOCKET_COUNT;
  const families = new Map<string, ModuleFamilyOverlay>(
    Object.entries(MODULE_FAMILY_FACTORIES)
      .filter(([techId]) => !landingModuleIds || landingModuleIds.includes(techId))
      .map(([techId, factory]) => [techId, factory(scene, familyCapacity, buildingEnvironmentTexture)])
  );
  // Any docked tech without a bespoke family still occupies its socket with
  // a plain generic cartridge, so an unlocked module is never invisible.
  const genericFamily = createAfcGenericModuleOverlay(scene, familyCapacity, buildingEnvironmentTexture);
  const allFamilies = [...families.values(), genericFamily];
  const attachmentsByModule = new Map<string, SocketAttachment>();
  let isLanding: (worldTileX: number, worldTileY: number, techId: string) => boolean = () => false;
  let held: Array<{ worldTileX: number; worldTileY: number; techId: string; attachment: SocketAttachment }> = [];
  const attachmentKey = (worldTileX: number, worldTileY: number, techId: string): string => `${worldTileX},${worldTileY}:${techId}`;

  const addAfc = (sceneX: number, sceneZ: number, surfaceY: number, worldTileX: number, worldTileY: number, moduleTechIds: readonly string[], frozen = false, deployment?: AfcDeploymentPose): void => {
    const index = afc.addInstance(sceneX, sceneZ, surfaceY, worldTileX, worldTileY, frozen, deployment);
    const attachments = afc.moduleSocketAttachments(index);
    moduleTechIds.slice(0, attachments.length).forEach((techId, i) => {
      const family = families.get(techId) ?? genericFamily;
      const attachment = attachments[i];
      if (!attachment) return;
      attachmentsByModule.set(attachmentKey(worldTileX, worldTileY, techId), attachment);
      if (!frozen && isLanding(worldTileX, worldTileY, techId)) {
        held.push({ worldTileX, worldTileY, techId, attachment });
        return;
      }
      family.addInstance(attachment.x, attachment.z, attachment.y, attachment.yaw, worldTileX, worldTileY, frozen);
    });
  };

  const settleLanded = (): void => {
    if (held.length === 0) return;
    held = held.filter(({ worldTileX, worldTileY, techId, attachment }) => {
      if (isLanding(worldTileX, worldTileY, techId)) return true;
      const family = families.get(techId) ?? genericFamily;
      family.addInstance(attachment.x, attachment.z, attachment.y, attachment.yaw, worldTileX, worldTileY);
      family.commit();
      return false;
    });
  };

  return {
    addAfc,
    setLandingCheck: (check) => { isLanding = check; },
    settleLanded,
    hasAt: afc.hasAt,
    attachmentFor: (worldTileX, worldTileY, techId) => attachmentsByModule.get(attachmentKey(worldTileX, worldTileY, techId)),
    clear: () => { held = []; attachmentsByModule.clear(); afc.clear(); for (const family of allFamilies) family.clear(); },
    commit: () => { afc.commit(); for (const family of allFamilies) family.commit(); },
    update: (nowMs) => { afc.update(nowMs); for (const family of allFamilies) family.update(nowMs); },
    dispose: () => { afc.dispose(); for (const family of allFamilies) family.dispose(); }
  };
};
