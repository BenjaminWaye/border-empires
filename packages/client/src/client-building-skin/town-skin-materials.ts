// A building skin's finish on the town overlay's materials
// (client-map-3d-town-overlay.ts): roughness and metalness per part, and the
// base plate's marble in the skin's stone. Called before the spin, steam and
// growth hooks are added, which chain on top of the marble patch.
import type { MeshStandardMaterial } from "three";
import { applyMarbleFinish } from "../client-map-3d-muster-banner/muster-banner-marble-material.js";
import { VOID_LEGION_MARBLE, VOID_LEGION_TOWN_FINISH } from "./building-skin.js";
import type { SkinnedBuildingSkin } from "./town-skin-geometry.js";

type TownSkinMaterials = {
  readonly body: MeshStandardMaterial;
  readonly metal: MeshStandardMaterial;
  readonly glass: MeshStandardMaterial;
  readonly plinth: MeshStandardMaterial;
};

const FINISHES = { "void-legion": VOID_LEGION_TOWN_FINISH } as const;
const MARBLES = { "void-legion": VOID_LEGION_MARBLE } as const;

export const applyTownSkinFinish = (skin: SkinnedBuildingSkin, materials: TownSkinMaterials, ledges: readonly number[]): void => {
  const finish = FINISHES[skin];
  for (const part of ["body", "metal", "glass"] as const) {
    materials[part].roughness = finish[part].roughness;
    materials[part].metalness = finish[part].metalness;
  }
  applyMarbleFinish(materials.plinth, ledges, MARBLES[skin], skin);
};
