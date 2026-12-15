# Diorama slice scanned textures

Photo-scanned PBR textures from Poly Haven (https://polyhaven.com), licence
CC0 (public domain, no attribution required). Downloaded 2026-12-14 at 2K and
recompressed. Used only by the Diorama visual slice (`client-map-3d-diorama`).

- `rock_face_03_*` — https://polyhaven.com/a/rock_face_03 — the massif rock.
- `gray_rocks_*` — https://polyhaven.com/a/gray_rocks — scree and rubble.
- `leafy_grass_*` — https://polyhaven.com/a/leafy_grass — grass detail and tree foliage (1K, 2026-12-15).
- `aerial_beach_01_*` — https://polyhaven.com/a/aerial_beach_01 — beach sand (1K, 2026-12-15).

`diff` is colour, `nor_gl` the OpenGL normal map, `arm` packs ambient
occlusion (R), roughness (G) and metalness (B).

`tree_broadleaf.png` and `tree_fir.png` are sprite strips (four turns each)
rendered in Blender from the CC0 Poly Haven models
https://polyhaven.com/a/island_tree_02 and https://polyhaven.com/a/fir_sapling
with `docs/visual-upgrade/phase2/tools/bake_tree.py` (2026-12-15). The models
themselves (about 70 MB) are not in the repository.
