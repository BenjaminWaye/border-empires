class_name LeafTrees
extends Node3D
## Diorama look: forests as soft round-crowned trees. A crown is a cloud of
## small leaf-cluster cards, each turned to face the camera and lit as part of
## one smooth rounded crown, so the scene's own sun shades it from any heading.
## Ported from the web Diorama spike's diorama-leaf-card-trees.ts (spike deleted 2026-12-17).
## Purely visual, placed from tile data; nothing here is a photograph.

const BLOCK := 24
const VISIBLE_DISTANCE := 230.0
const PALETTE := {
	"broadleaf": [Color(0.255, 0.375, 0.2), Color(0.06, 0.15, 0.11)],
	"fir": [Color(0.215, 0.38, 0.235), Color(0.07, 0.18, 0.14)],
}

var world: WorldData
var fog: FogOfWar
## Live play: nothing is planted at setup; add_tiles plants as tiles appear.
var live := false
var _planted := {}
var _meshes := {}
var _materials := {}
var _pending := {}
var _seed := 0
var _clearing := {}
## M57/M59: AFC pad centres (world tile coords); no tree stands within PAD_RADIUS of one.
var _pads: Array = []
const PAD_RADIUS := 1.65


## capitals and sites are tile indices: forests open into a clearing round a
## capital and thin out beside towns and docks, so buildings stay readable.
func setup(world_data: WorldData, fog_of_war: FogOfWar, sun: DirectionalLight3D, capitals: Array, sites: Array) -> void:
	world = world_data
	fog = fog_of_war
	for index: int in capitals:
		_open_round(index, 2, 1.0, 0.5)
	for index: int in sites:
		_open_round(index, 1, 0.75, 0.75)
	for kind: String in PALETTE:
		_meshes[kind] = _build_mesh(_broadleaf_cards() if kind == "broadleaf" else _fir_cards(), 29 if kind == "broadleaf" else 41)
		var material := ShaderMaterial.new()
		material.shader = load("res://shaders/leaf_tree.gdshader")
		material.set_shader_parameter("leaf_tex", _leaf_texture(kind))
		material.set_shader_parameter("lit_color", PALETTE[kind][0])
		material.set_shader_parameter("shade_color", PALETTE[kind][1])
		material.set_shader_parameter("sun_direction", sun.global_transform.basis.z)
		_materials[kind] = material
	if live:
		return
	var all := PackedInt32Array()
	for index in world.width * world.height:
		if fog == null or fog.is_explored(index):
			all.append(index)
	var count := add_tiles(all)
	print("leaf trees: %d" % count)


## Plants the trees of tiles not planted before; live play calls this as the
## storm clears. Returns how many trees went in.
func add_tiles(indices: PackedInt32Array) -> int:
	var count := 0
	for index in indices:
		if _planted.has(index):
			continue
		_planted[index] = true
		if world.town_set.has(index) or world.dock_set.has(index) or world.resource[index] != 0:
			continue
		if world.is_forest(index):
			count += _plant(index % world.width, index / world.width, world.biome[index] == WorldData.BIOME_JUNGLE)
		else:
			count += _straggle(index)
	for key: String in _pending:
		_flush(key)
	_pending.clear()
	return count


## Thins the forest round a town, dock or structure found after login.
func open_site(index: int) -> void:
	_open_round(index, 1, 0.75, 0.75)


## An AFC's footprint (the web clears the forest under its 3x3 pad): drops
## every tree already standing within PAD_RADIUS of the centre and keeps later
## plantings out. Runs once per new AFC; scans only the tree blocks near it.
func clear_pad(index: int) -> void:
	var center := Vector2(index % world.width + 0.5, index / world.width + 0.5)
	for pad: Vector2 in _pads:
		if pad == center:
			return
	_pads.append(center)
	for child in get_children():
		var instance := child as MultiMeshInstance3D
		if instance == null or instance.multimesh == null:
			continue
		var box := instance.get_aabb()
		if center.x < box.position.x - 2.0 or center.x > box.end.x + 2.0 or center.y < box.position.z - 2.0 or center.y > box.end.z + 2.0:
			if absf(center.x - world.width) > 4.0 and absf(center.y - world.height) > 4.0 and center.x > 4.0 and center.y > 4.0:
				continue
		var multimesh := instance.multimesh
		for i in multimesh.instance_count:
			var at := multimesh.get_instance_transform(i)
			if _in_pad(at.origin.x, at.origin.z, center):
				multimesh.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ZERO), at.origin))


func _in_pad(px: float, pz: float, center: Vector2) -> bool:
	var dx := absf(px - center.x)
	var dz := absf(pz - center.y)
	dx = minf(dx, world.width - dx)
	dz = minf(dz, world.height - dz)
	return dx <= PAD_RADIUS and dz <= PAD_RADIUS


func _padded(px: float, pz: float) -> bool:
	for pad: Vector2 in _pads:
		if _in_pad(px, pz, pad):
			return true
	return false


## A tile's trees: a jittered 4 x 4 grid with a few gaps, so crowns overlap
## into one canopy without standing in rows.
func _plant(x: int, y: int, jungle: bool) -> int:
	var planted := 0
	# Ragged edges: a forest thins out where it meets open ground.
	var open := 0
	for offset in Territory.NEIGHBORS:
		if not world.is_forest(WorldWrap.index(world, x + offset.x, y + offset.y)):
			open += 1
	# Clumps and glades: density drifts over a few tiles, taller in the thick of it.
	var thick := world.relief(x * 0.031 + 0.27, y * 0.031 + 0.64)
	var gaps := 0.2 + minf(open, 5.0) * 0.035 + smoothstep(0.45, 0.2, thick) * 0.35 + float(_clearing.get(world.index_of(x, y), 0.0))
	for i in 16:
		if WorldData.hash01(x, y, 1300 + i) < gaps:
			continue
		var px := x + (i % 4 + 0.5) / 4.0 + (WorldData.hash01(x, y, 1320 + i) - 0.5) * 0.26
		var pz := y + (i / 4 + 0.5) / 4.0 + (WorldData.hash01(x, y, 1340 + i) - 0.5) * 0.26
		var ground := world.height_at(px, pz)
		# No trees up on a mountain flank, or under an AFC.
		if ground > 0.36 or world.rock_rise(px, pz) > 0.02 or (not _pads.is_empty() and _padded(px, pz)):
			continue
		# The outline is worn back unevenly, so it never follows the tile line.
		var depth := _forest_depth(px, pz)
		if depth < 0.36 * smoothstep(0.35, 0.65, world.relief(px * 0.9 + 3.1, pz * 0.9 + 9.2)):
			continue
		var fir := WorldData.hash01(x, y, 1360 + i) < (0.05 if jungle else 0.08) + smoothstep(0.47, 0.57, world.relief(x * 0.06 + 0.71, y * 0.06 + 0.13)) * 0.86
		var height := (0.56 if fir else 0.43) * lerpf(0.7, 1.5, WorldData.hash01(x, y, 1380 + i)) * (1.25 if open >= 6 else 1.0) * lerpf(0.85, 1.15, smoothstep(0.3, 0.7, thick))
		var kind := "fir" if fir else "broadleaf"
		var key := "%s:%d:%d" % [kind, x / BLOCK, y / BLOCK]
		if not _pending.has(key):
			_pending[key] = []
		height *= lerpf(0.78, 1.0, smoothstep(0.0, 0.4, depth))
		var basis := Basis(Vector3.UP, WorldData.hash01(x, y, 1400 + i) * TAU).scaled(Vector3(height, height, height))
		_pending[key].append([Transform3D(basis, Vector3(px, ground - 0.01, pz)), WorldData.hash01(x, y, 360 + i)])
		planted += 1
	return planted


## Distance in tiles from a point in a forest tile to the nearest open ground.
func _forest_depth(px: float, pz: float) -> float:
	var x := floori(px)
	var y := floori(pz)
	var best := 1.0
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if (dx == 0 and dy == 0) or world.is_forest(WorldWrap.index(world, x + dx, y + dy)):
				continue
			var near := Vector2(clampf(px, x + dx, x + dx + 1.0), clampf(pz, y + dy, y + dy + 1.0))
			best = minf(best, near.distance_to(Vector2(px, pz)))
	return best


## Lone trees and pairs on the open ground beside a forest, nearer the trees
## than not, so the forest thins out instead of ending at a wall.
func _straggle(index: int) -> int:
	var planted := 0
	for once in 1:
		if not world.is_land(index) or world.hills[index] == 1 or _clearing.has(index):
			continue
		var x := index % world.width
		var y := index / world.width
		var toward := Vector2.ZERO
		for offset in Territory.NEIGHBORS:
			if world.is_forest(WorldWrap.index(world, x + offset.x, y + offset.y)):
				toward += Vector2(offset.x, offset.y)
		if toward == Vector2.ZERO:
			continue
		# One tile in three gets a small group, set close together.
		if WorldData.hash01(x, y, 1490) > 0.34:
			continue
		toward = toward.normalized()
		var cx := x + 0.5 + toward.x * 0.28 + (WorldData.hash01(x, y, 1491) - 0.5) * 0.3
		var cz := y + 0.5 + toward.y * 0.28 + (WorldData.hash01(x, y, 1492) - 0.5) * 0.3
		for i in 5:
			if WorldData.hash01(x, y, 1500 + i) > 0.7:
				continue
			var px := cx + (WorldData.hash01(x, y, 1520 + i) - 0.5) * 0.36
			var pz := cz + (WorldData.hash01(x, y, 1540 + i) - 0.5) * 0.36
			var ground := world.height_at(px, pz)
			if ground > 0.36 or world.rock_rise(px, pz) > 0.02 or (not _pads.is_empty() and _padded(px, pz)):
				continue
			var fir := WorldData.hash01(x, y, 1560 + i) < 0.08 + smoothstep(0.47, 0.57, world.relief(x * 0.06 + 0.71, y * 0.06 + 0.13)) * 0.86
			var height := (0.5 if fir else 0.37) * lerpf(0.65, 1.1, WorldData.hash01(x, y, 1580 + i))
			var key := "%s:%d:%d" % ["fir" if fir else "broadleaf", x / BLOCK, y / BLOCK]
			if not _pending.has(key):
				_pending[key] = []
			var basis := Basis(Vector3.UP, WorldData.hash01(x, y, 1600 + i) * TAU).scaled(Vector3(height, height, height))
			_pending[key].append([Transform3D(basis, Vector3(px, ground - 0.01, pz)), WorldData.hash01(x, y, 1620 + i)])
			planted += 1
	return planted


func _flush(key: String) -> void:
	var kind: String = key.split(":")[0]
	var trees: Array = _pending[key]
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_custom_data = true
	multimesh.mesh = _meshes[kind]
	multimesh.instance_count = trees.size()
	for i in trees.size():
		multimesh.set_instance_transform(i, trees[i][0])
		multimesh.set_instance_custom_data(i, Color(trees[i][1], 0.0, 0.0, 0.0))
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	instance.material_override = _materials[kind]
	instance.extra_cull_margin = 1.0
	instance.visibility_range_end = VISIBLE_DISTANCE
	add_child(instance)


func _open_round(index: int, radius: int, inner: float, outer: float) -> void:
	var cx := index % world.width
	var cy := index / world.width
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			var amount := inner if maxi(absi(dx), absi(dy)) <= 1 else outer
			var tile := WorldWrap.index(world, cx + dx, cy + dy)
			_clearing[tile] = maxf(_clearing.get(tile, 0.0), amount)


func _random() -> float:
	_seed = (_seed * 1664525 + 1013904223) & 0xFFFFFFFF
	return _seed / 4294967296.0


## A card: [centre, crown normal, size, core]. Core 1 is a dark heart card,
## core 2 the trunk (its normal.x then holds width / height).
func _trunk(height: float, width: float) -> Array:
	return [Vector3(0.0, height / 2.0, 0.0), Vector3.UP, height, 2.0, width / height]


## A broadleaf crown, one unit tall: overlapping puffs of cards round dark cores.
func _broadleaf_cards() -> Array:
	_seed = 7
	var puffs := [[0.0, 0.74, 0.0, 0.27], [0.27, 0.6, 0.1, 0.21], [-0.23, 0.63, -0.15, 0.22], [0.03, 0.6, 0.28, 0.2], [-0.06, 0.58, -0.28, 0.19], [0.2, 0.68, -0.2, 0.17], [-0.2, 0.7, 0.18, 0.17]]
	var cards := [_trunk(0.5, 0.13)]
	for puff: Array in puffs:
		var centre := Vector3(puff[0], puff[1], puff[2])
		var radius: float = puff[3]
		cards.append([centre, Vector3.UP, radius * 1.9, 1.0, 0.0])
		var count := roundi(7.0 + radius * 26.0)
		for i in count:
			var dy := 1.0 - ((i + 0.5) / count) * 1.5
			var ring := sqrt(maxf(0.0, 1.0 - dy * dy))
			var angle := i * 2.39996 + _random() * 0.6
			var direction := Vector3(cos(angle) * ring, dy, sin(angle) * ring)
			var at := centre + direction * radius * 0.74
			var whole := (at - Vector3(0.0, 0.54, 0.0)).normalized()
			cards.append([at, (whole * 0.45 + direction * 0.55).normalized(), radius * (0.85 + _random() * 0.4), 0.0, 0.0])
	return cards


## A fir, one unit tall: tiers of cards narrowing to a point round a dark spine.
func _fir_cards() -> Array:
	_seed = 19
	var cards := [_trunk(0.26, 0.06)]
	var tiers := 6
	for k in tiers:
		var t := k / float(tiers - 1)
		var y := 0.2 + 0.72 * t
		var radius := 0.25 * (1.0 - t) + 0.025
		cards.append([Vector3(0.0, y, 0.0), Vector3.UP, radius * 1.7 + 0.05, 1.0, 0.0])
		var count := roundi(6.0 - 3.0 * t)
		for i in count:
			var angle := (i / float(count)) * TAU + k * 0.9 + _random() * 0.4
			var normal := Vector3(cos(angle), 0.5, sin(angle)).normalized()
			cards.append([Vector3(cos(angle) * radius * 0.72, y + (_random() - 0.5) * 0.03, sin(angle) * radius * 0.72), normal, radius * 1.15 + 0.05, 0.0, 0.0])
	cards.append([Vector3(0.0, 0.98, 0.0), Vector3.UP, 0.09, 0.0, 0.0])
	return cards


## Each card is a quad whose four corners all sit at the card's centre; the
## shader spreads them toward the camera. CUSTOM0 = size, spin (or the trunk's
## width / height), per-card variation, core. UV2.x keeps the card's height in
## the tree, which the shader cannot read once positions are in world space.
func _build_mesh(cards: Array, seed_value: int) -> ArrayMesh:
	_seed = seed_value
	var positions := PackedVector3Array()
	var normals := PackedVector3Array()
	var uvs := PackedVector2Array()
	var uv2s := PackedVector2Array()
	var looks := PackedFloat32Array()
	var indices := PackedInt32Array()
	var corners := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
	for c in cards.size():
		var card: Array = cards[c]
		var trunk: bool = card[3] > 1.5
		var spin: float = card[4] if trunk else _random() * TAU
		var vary := _random()
		for corner: Vector2 in corners:
			positions.append(card[0])
			normals.append(card[1])
			uvs.append(corner)
			uv2s.append(Vector2((card[0] as Vector3).y, 0.0))
			looks.append_array([card[2], spin, vary, card[3]])
		indices.append_array([c * 4, c * 4 + 1, c * 4 + 2, c * 4, c * 4 + 2, c * 4 + 3])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = positions
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_TEX_UV2] = uv2s
	arrays[Mesh.ARRAY_CUSTOM0] = looks
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	mesh.custom_aabb = AABB(Vector3(-1.0, -0.2, -1.0), Vector3(2.0, 1.6, 2.0))
	return mesh


## The card's picture, drawn not photographed: red is the cut-out, green the
## shading inside it. Broadleaf: round leaf clumps. Fir: a spray of needles.
func _leaf_texture(kind: String) -> ImageTexture:
	var size := 128
	var half := size / 2.0
	_seed = 5 if kind == "fir" else 3
	var shapes := []
	if kind == "broadleaf":
		for i in 11:
			var angle := (i / 10.0) * TAU + _random() * 0.5
			var reach := 0.0 if i == 0 else half * (0.34 + _random() * 0.2)
			var radius := half * (0.46 if i == 0 else 0.26 + _random() * 0.1)
			shapes.append([Vector2(half + cos(angle) * reach, half + sin(angle) * reach), radius])
	else:
		for i in 13:
			shapes.append([(i / 13.0) * TAU + _random() * 0.3, half * (0.72 + _random() * 0.22)])
	var image := Image.create(size, size, true, Image.FORMAT_RGB8)
	for py in size:
		for px in size:
			var point := Vector2(px + 0.5, py + 0.5)
			var cover := 0.0
			var shade := 96.0 / 255.0
			if kind == "broadleaf":
				for shape: Array in shapes:
					var radius: float = shape[1]
					var inside := clampf(radius - point.distance_to(shape[0]) + 0.5, 0.0, 1.0)
					if inside <= 0.0:
						continue
					# Each clump is lighter toward its upper side, so the card has depth.
					var glow := clampf(point.distance_to((shape[0] as Vector2) - Vector2(radius * 0.25, radius * 0.35)) / radius, 0.0, 1.0)
					shade = lerpf(shade, lerpf(235.0, 120.0, glow) / 255.0, inside)
					cover = maxf(cover, inside)
			else:
				var offset := point - Vector2(half, half)
				for shape: Array in shapes:
					var along := offset.rotated(-shape[0])
					var length: float = shape[1]
					if along.x < 0.0 or along.x > length:
						continue
					var t := along.x / length
					var inside := clampf(half * 0.2 * (1.0 - t * t) - absf(along.y) + 0.5, 0.0, 1.0)
					if inside <= 0.0:
						continue
					shade = lerpf(shade, lerpf(110.0, 230.0, t) / 255.0, inside)
					cover = maxf(cover, inside)
				var heart := clampf(half * 0.34 - offset.length() + 0.5, 0.0, 1.0)
				shade = lerpf(shade, 120.0 / 255.0, heart)
				cover = maxf(cover, heart)
			image.set_pixel(px, py, Color(cover, shade, 0.0))
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)
