class_name BldyAfcFinish
extends RefCounted
## M57: the AFC's roughness/bump finish. The web gives the iron, steel and two
## brass materials of the fabrication complex a 64x64 "brushed metal
## microfinish" (createAfcMetalSurface in client-map-3d-afc-surface.ts, applied
## in client-map-3d-fabrication-complex.ts): its G channel is a roughness map
## (roughness x 0.8..1), its R channel a bump map (scale 0.0012), repeated 3x3
## over each piece's UVs. The baked glb carries neither textures nor UVs, so
## the same texture is applied here triplanar (no geometry change): G drives
## roughness, a normal map derived from R drives the relief. Re-shade only; the
## models are shared, so the AFC on the map, the join-drop rig and the landing
## pose all pick it up. Applied once per material.

const MODELS := ["afc", "bld-afc-rig-core", "bld-afc-rig-bay", "bld-afc-rig-cable", "bld-afc-rig-upper", "bld-afc-rig-shin", "bld-afc-rig-toe"]
## [metallic, roughness] of the web's iron, steel, brass and dark brass materials.
const METALS := [[0.72, 0.38], [0.65, 0.46], [0.8, 0.36], [0.75, 0.43]]
const SIZE := 64
## The web repeats the texture 3x over a piece's UVs; a piece is about a unit wide.
const TRIPLANAR_SCALE := 2.4
## Relief strength of the normal map (the web's bump scale is nearly invisible at play zoom).
const RELIEF := 1.5

static var _rough: ImageTexture
static var _normal: ImageTexture


## createAfcMetalSurface: R = relief, G = roughness, the same LCG noise as the web.
static func _make() -> void:
	var seed := 0x9e3779b9
	var height := PackedFloat32Array()
	var data := PackedByteArray()
	height.resize(SIZE * SIZE)
	data.resize(SIZE * SIZE * 4)
	for y in SIZE:
		var grain := sin(y * 2.39) * 12.0
		for x in SIZE:
			seed = (seed * 1664525 + 1013904223) & 0xFFFFFFFF
			var noise := float(seed >> 24) / 255.0
			var at := y * SIZE + x
			var relief := roundi(128.0 + grain + noise * 7.0)
			height[at] = relief / 255.0
			data[at * 4] = relief
			data[at * 4 + 1] = clampi(roundi(205.0 + grain + noise * 25.0), 0, 255)
			data[at * 4 + 2] = 255
			data[at * 4 + 3] = 255
	var rough := Image.create_from_data(SIZE, SIZE, false, Image.FORMAT_RGBA8, data)
	rough.generate_mipmaps()
	_rough = ImageTexture.create_from_image(rough)
	# A tangent-space normal map from the relief (wrapping, like the texture).
	var normal := Image.create(SIZE, SIZE, false, Image.FORMAT_RGB8)
	for y in SIZE:
		for x in SIZE:
			var dx := height[y * SIZE + (x + 1) % SIZE] - height[y * SIZE + (x + SIZE - 1) % SIZE]
			var dy := height[((y + 1) % SIZE) * SIZE + x] - height[((y + SIZE - 1) % SIZE) * SIZE + x]
			var n := Vector3(-dx * RELIEF, -dy * RELIEF, 1.0).normalized()
			normal.set_pixel(x, y, Color(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5))
	normal.generate_mipmaps()
	_normal = ImageTexture.create_from_image(normal)


static func _is_metal(material: StandardMaterial3D) -> bool:
	for metal: Array in METALS:
		if is_equal_approx(material.metallic, metal[0]) and is_equal_approx(material.roughness, metal[1]):
			return true
	return false


## Re-shades the AFC body's metal materials in `library`'s cached meshes.
static func apply(library: ModelLibrary) -> void:
	if _rough == null:
		_make()
	for model: String in MODELS:
		if not library.has(model):
			continue
		for part: Array in library.parts(model):
			var mesh: Mesh = part[0]
			for surface in mesh.get_surface_count():
				var material := mesh.surface_get_material(surface) as StandardMaterial3D
				if material == null or material.has_meta("bldy_finish") or not _is_metal(material):
					continue
				material.set_meta("bldy_finish", true)
				material.roughness_texture = _rough
				material.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
				material.normal_enabled = true
				material.normal_texture = _normal
				material.normal_scale = 1.0
				material.uv1_triplanar = true
				material.uv1_scale = Vector3.ONE * TRIPLANAR_SCALE
