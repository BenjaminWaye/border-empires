class_name BldAether
extends Node
## Row M63 (client-map-3d-ambaric-transformer-network.ts): lit Aether Towers
## standing within LINK.maxLength (2.7 tiles) of each other are strung with a
## cyan conduit on two brass rails with three light nodes and three travelling
## pulses; computeLinks' greedy rule (nearest first, at most three links a
## tower) runs over the lit towers in row-major order, and every connected group
## of three or more gets a synchronisation cluster (ground glyph, orb, spinning
## ring) at its centroid. Redone once per change of a tower (debounced); the
## pulses and the ring ride on a 20 Hz timer only while links exist.

const MAX_LENGTH := 2.7
const MAX_DEGREE := 3
const CLEARANCE := 0.68
const BEAM_Y := 0.72
const BEAM_RADIUS := 0.034
const CABLE_RADIUS := 0.008
const CABLE_DROP := 0.05
const JOINTS := [0.22, 0.5, 0.78]
const TRAVELERS := 3
const SPEEDS := [0.00062, 0.00082, 0.0007]
const CLUSTER_MIN := 3
const RING_SPEED := 0.0007

var batch: BldBatch
var session: LiveSession
var world: WorldData
var _drawn := {}  # "a:b" keys of the links on the map
var _links: Array = []  # [a, b, phase] of the links drawn
var _clusters := {}  # key -> [centre Vector2, phase] of the clusters drawn
var _clock := 0.0
var _queued := false


func _init(into: BldBatch, live: LiveSession, world_data: WorldData) -> void:
	batch = into
	session = live
	world = world_data
	var beam := StandardMaterial3D.new()
	beam.albedo_color = Color("7fe8ff")
	beam.emission_enabled = true
	beam.emission = Color("48d8ff")
	beam.emission_energy_multiplier = 1.6
	beam.roughness = 0.3
	var brass := StandardMaterial3D.new()
	brass.albedo_color = Color("a8803c")
	brass.metallic = 0.8
	brass.roughness = 0.4
	var node := StandardMaterial3D.new()
	node.albedo_color = Color("d8fbff")
	node.emission_enabled = true
	node.emission = Color("bff6ff")
	node.emission_energy_multiplier = 2.2
	batch.define("bld-aether-beam", [[_cylinder(BEAM_RADIUS, beam), Transform3D.IDENTITY]])
	batch.define("bld-aether-cable", [[_cylinder(CABLE_RADIUS, brass), Transform3D.IDENTITY]])
	var bead := SphereMesh.new()
	bead.radius = 0.05
	bead.height = 0.1
	bead.radial_segments = 8
	bead.rings = 4
	bead.material = node
	batch.define("bld-aether-node", [[bead, Transform3D.IDENTITY]])
	var traveler := SphereMesh.new()
	traveler.radius = 0.03
	traveler.height = 0.06
	traveler.radial_segments = 6
	traveler.rings = 3
	traveler.material = node
	batch.define("bld-aether-traveler", [[traveler, Transform3D.IDENTITY]])
	var glyph_material := StandardMaterial3D.new()
	glyph_material.albedo_color = Color("14222a")
	glyph_material.emission_enabled = true
	glyph_material.emission = Color("2fbfe0")
	glyph_material.emission_energy_multiplier = 0.7
	glyph_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	var glyph := CylinderMesh.new()  # CircleGeometry(0.6, 3): a flat triangle
	glyph.top_radius = 0.6
	glyph.bottom_radius = 0.6
	glyph.height = 0.004
	glyph.radial_segments = 3
	glyph.rings = 1
	glyph.material = glyph_material
	batch.define("bld-aether-glyph", [[glyph, Transform3D.IDENTITY]])
	var orb := SphereMesh.new()
	orb.radius = 0.09
	orb.height = 0.18
	orb.radial_segments = 10
	orb.rings = 5
	orb.material = node
	batch.define("bld-aether-orb", [[orb, Transform3D.IDENTITY]])
	var ring := TorusMesh.new()
	ring.inner_radius = 0.43
	ring.outer_radius = 0.45
	ring.rings = 24
	ring.ring_segments = 6
	ring.material = brass
	batch.define("bld-aether-ring", [[ring, Transform3D.IDENTITY]])
	set_process(false)


static func _cylinder(radius: float, material: Material) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = 1.0
	mesh.radial_segments = 8
	mesh.rings = 1
	mesh.material = material
	return mesh


func _lit(index: int) -> bool:
	var tower: Variant = session.tile(index).get("observatory")
	return tower is Dictionary and String(tower.get("status", "")) != "inactive" and String(tower.get("status", "")) != "under_construction"


func _centre(index: int) -> Vector2:
	return Vector2(index % world.width + 0.5, index / world.width + 0.5)


## Asks for a redo of the network on the next frame (one pass for a whole batch of tower changes).
func refresh(_index := -1) -> void:
	if not _queued:
		_queued = true
		_rebuild.call_deferred()


func _rebuild() -> void:
	_queued = false
	var towers: Array = []
	for index: int in session.observatory_tiles:
		if _lit(index):
			towers.append(index)
	towers.sort_custom(func(a: int, b: int) -> bool: return (a / world.width < b / world.width) or (a / world.width == b / world.width and a < b))
	var size := Vector2(world.width, world.height)
	var degree := {}
	var wanted := {}
	var links: Array = []
	for a: int in towers:
		var candidates: Array = []
		for b: int in towers:
			if b == a:
				continue
			var dist := WorldWrap.delta(_centre(a), _centre(b), size).length()
			if dist <= MAX_LENGTH and dist >= 0.01:
				candidates.append([dist, b])
		candidates.sort_custom(func(p: Array, q: Array) -> bool: return p[0] < q[0])
		for entry: Array in candidates:
			var b: int = entry[1]
			if degree.get(a, 0) >= MAX_DEGREE:
				break
			if degree.get(b, 0) >= MAX_DEGREE:
				continue
			var key := "%d:%d" % [mini(a, b), maxi(a, b)]
			if wanted.has(key):
				continue
			degree[a] = degree.get(a, 0) + 1
			degree[b] = degree.get(b, 0) + 1
			wanted[key] = [mini(a, b), maxi(a, b)]
			links.append([mini(a, b), maxi(a, b), _phase(mini(a, b) + 1, maxi(a, b) + 1)])
	for key: String in _drawn.keys():
		if not wanted.has(key):
			_put(key, null)
			_drawn.erase(key)
	for key: String in wanted:
		if not _drawn.has(key):
			_put(key, wanted[key])
			_drawn[key] = true
	_links = links
	_build_clusters(towers, links, size)
	set_process(not _links.is_empty() or not _clusters.is_empty())


static func _phase(a: int, b: int) -> float:
	var h := (a * 92821) ^ (b * 68917)
	h = (h ^ (h >> 16)) * 0x45d9f3b
	h = (h ^ (h >> 16)) & 0xFFFFFFFF
	return float(h % 1000) / 1000.0 * TAU


## computeClusters: connected groups of CLUSTER_MIN or more towers.
func _build_clusters(towers: Array, links: Array, size: Vector2) -> void:
	var parent := {}
	for t: int in towers:
		parent[t] = t
	for link: Array in links:
		var ra := _find(parent, link[0])
		var rb := _find(parent, link[1])
		if ra != rb:
			parent[rb] = ra
	var groups := {}
	for t: int in towers:
		var root := _find(parent, t)
		if not groups.has(root):
			groups[root] = []
		groups[root].append(t)
	var keep := {}
	for root: int in groups:
		var members: Array = groups[root]
		if members.size() < CLUSTER_MIN:
			continue
		var first := _centre(members[0])
		var sum := Vector2.ZERO
		for m: int in members:
			sum += WorldWrap.delta(first, _centre(m), size)
		var centre := first + sum / members.size()
		var key := str(root)
		keep[key] = true
		var phase := _phase((root + 1) * 7, members.size() * 13 + 3)
		_clusters[key] = [centre, phase, members.size()]
		var ground := maxf(world.height_at(centre.x, centre.y), 0.0)
		var radius := (0.6 + members.size() * 0.05) / 0.6
		batch.put("acl:%s:g" % key, "bld-aether-glyph", Transform3D(Basis.from_scale(Vector3(radius, 1, radius)), Vector3(centre.x, ground + 0.02, centre.y)))
		batch.put("acl:%s:o" % key, "bld-aether-orb", Transform3D(Basis.IDENTITY, Vector3(centre.x, ground + 0.52, centre.y)))
	for key: String in _clusters.keys():
		if not keep.has(key):
			batch.put("acl:%s:g" % key, "")
			batch.put("acl:%s:o" % key, "")
			batch.put("acl:%s:r" % key, "")
			_clusters.erase(key)


static func _find(parent: Dictionary, i: int) -> int:
	while parent[i] != i:
		i = parent[i]
	return i


## Travelling pulses along each conduit and the spinning cluster rings, 20 Hz.
func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.05 or ScoutMotionGate.prefers_reduced_motion():
		return
	_clock = 0.0
	var now := float(Time.get_ticks_msec())
	var size := Vector2(world.width, world.height)
	for link: Array in _links:
		var a := _centre(link[0])
		var gap := WorldWrap.delta(a, _centre(link[1]), size)
		var b := a + gap
		var length := maxf(gap.length() - CLEARANCE, 0.05)
		var direction := Vector3(gap.x, 0.0, gap.y).normalized()
		var base := maxf(world.height_at(a.x, a.y), 0.0)
		var top := maxf(world.height_at(b.x, b.y), 0.0)
		var mid := Vector3((a.x + b.x) * 0.5, (base + top) * 0.5 + BEAM_Y, (a.y + b.y) * 0.5)
		for k in TRAVELERS:
			var t := fposmod(now * SPEEDS[k] + float(link[2]) + k / float(TRAVELERS), 1.0)
			batch.put("alink:%d:%d:t%d" % [link[0], link[1], k], "bld-aether-traveler", Transform3D(Basis.IDENTITY, mid + direction * (t - 0.5) * length))
	for key: String in _clusters:
		var entry: Array = _clusters[key]
		var centre: Vector2 = entry[0]
		var ground := maxf(world.height_at(centre.x, centre.y), 0.0)
		var spin := Basis(Vector3.UP, now * RING_SPEED + float(entry[1])) * Basis(Vector3.RIGHT, 0.7 + PI * 0.5)
		batch.put("acl:%s:r" % key, "bld-aether-ring", Transform3D(spin, Vector3(centre.x, ground + 0.84, centre.y)))


func _put(key: String, pair: Variant) -> void:
	if pair == null:
		batch.put("alink:%s:b" % key, "")
		batch.put("alink:%s:c0" % key, "")
		batch.put("alink:%s:c1" % key, "")
		for k in JOINTS.size():
			batch.put("alink:%s:n%d" % [key, k], "")
		for k in TRAVELERS:
			batch.put("alink:%s:t%d" % [key, k], "")
		return
	var a := _centre(pair[0])
	var gap := WorldWrap.delta(a, _centre(pair[1]), Vector2(world.width, world.height))
	var b := a + gap
	var base := maxf(world.height_at(a.x, a.y), 0.0)
	var top := maxf(world.height_at(b.x, b.y), 0.0)
	var length := maxf(gap.length() - CLEARANCE, 0.05)
	var direction := Vector3(gap.x, 0.0, gap.y).normalized()
	var mid := Vector3((a.x + b.x) * 0.5, (base + top) * 0.5 + BEAM_Y, (a.y + b.y) * 0.5)
	var basis := Basis(Quaternion(Vector3.UP, direction))
	batch.put("alink:%s:b" % key, "bld-aether-beam", Transform3D(basis.scaled_local(Vector3(1, length, 1)), mid))
	for c in 2:
		var side := Vector3(-direction.z, 0.0, direction.x) * (0.02 if c == 0 else -0.02)
		batch.put("alink:%s:c%d" % [key, c], "bld-aether-cable", Transform3D(basis.scaled_local(Vector3(1, length, 1)), mid + side + Vector3(0, -CABLE_DROP, 0)))
	for k in JOINTS.size():
		var along: float = (JOINTS[k] - 0.5) * length
		batch.put("alink:%s:n%d" % [key, k], "bld-aether-node", Transform3D(Basis.IDENTITY, mid + direction * along))
