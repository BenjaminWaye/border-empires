// Photo-scanned rock, rubble, grass and sand textures for the Diorama slice (Poly Haven,
// CC0; sources and licence in public/textures/diorama/README.md).

import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from "three";

const TEXTURE_ROOT = "/textures/diorama";

export type DioramaScanFile =
  | "rock_face_03_diff.jpg" | "rock_face_03_nor_gl.jpg" | "rock_face_03_arm.jpg"
  | "gray_rocks_diff.jpg" | "gray_rocks_nor_gl.jpg" | "gray_rocks_arm.jpg"
  | "leafy_grass_diff.jpg" | "leafy_grass_nor_gl.jpg" | "aerial_beach_01_diff.jpg" | "aerial_beach_01_nor_gl.jpg";

/** A tiling scan. Colour maps are sRGB; normal and packed maps are linear. */
export const loadDioramaScan = (file: DioramaScanFile): Texture => {
  const texture = new TextureLoader().load(`${TEXTURE_ROOT}/${file}`);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  if (file.endsWith("_diff.jpg")) texture.colorSpace = SRGBColorSpace;
  return texture;
};
