class_name AmbientBorderDust
extends MeshInstance3D
## M24 dust in the beam where my reach border runs along a rival's
## (client-map-3d-border-dust-fx.ts, seams from client-map-3d-border-contact-
## render.ts): 32 tiny additive motes per seam, half in my colour and half in
## the rival's, drifting slowly along the seam and back. The seams are the
## stretches ReachBorder already marks as contact (its pale beam); this layer
## rebuilds its one point mesh only when those change, and the motion runs in
## ambient_dust.gdshader. One draw call.

const PARTICLES_PER_SEAM := 32
const MAX_SEAMS := 24
const CHECK_MS := 250
const GOLDEN := 0.6180339887

var game: LiveGame
var session: LiveSession
var world: WorldData
var _border: Node
var _signature := -1
var _checked_at := -100000


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientBorderDust"
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/ambient_dust.gdshader")
	material_override = mat
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visible = false


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	if now - _checked_at < CHECK_MS:
		return
	_checked_at = now
	if _border == null:
		_border = game.get_node_or_null("ReachBorder")
		if _border == null:
			return
	# The Resources lens hides the border, and with it its beam.
	if not _border.visible:
		visible = false
		return
	var contacts: Dictionary = _border.get("_contact_edges")
	var signature := contacts.size() * 7919 + hash(contacts.keys()) if not contacts.is_empty() else 0
	if signature == _signature:
		visible = mesh != null and not contacts.is_empty()
		return
	_signature = signature
	_rebuild(contacts)


## Seams: runs of my border's unit edges that a rival's border shares, each
## with the rival on the other side (computeBorderContactSegments).
func seams(contacts: Dictionary) -> Array:
	var borders: Dictionary = _border.get("_borders")
	var me := session.self_id
	if contacts.is_empty() or not borders.has(me):
		return []
	var rival_of := {}
	for owner: String in borders:
		if owner == me:
			continue
		for chord: Array in borders[owner]["chords"]:
			for edge: Array in ReachBorder._unit_edges(chord[0], chord[1]):
				rival_of[ReachBorder._edge_key(edge[0], edge[1])] = owner
	var out: Array = []
	for chord: Array in borders[me]["chords"]:
		var run: Array = []
		var edges: Array = ReachBorder._unit_edges(chord[0], chord[1])
		for i in edges.size() + 1:  # one step past the end closes the last run
			var edge: Array = edges[i] if i < edges.size() else []
			var key := ReachBorder._edge_key(edge[0], edge[1]) if not edge.is_empty() else ""
			var rival := String(rival_of.get(key, "")) if contacts.has(key) else ""
			if not run.is_empty() and (rival == "" or rival != run[2]):
				out.append(run)
				run = []
			if rival != "":
				run = [run[0] if not run.is_empty() else edge[0], edge[1], rival]
		if out.size() >= MAX_SEAMS:
			break
	return out.slice(0, MAX_SEAMS)


func _rebuild(contacts: Dictionary) -> void:
	var found := seams(contacts)
	if found.is_empty():
		visible = false
		return
	var points := PackedVector3Array()
	var ends := PackedVector2Array()
	var ends_y := PackedVector2Array()
	var colors := PackedColorArray()
	var mine := AmbientKit.owner_color(session, session.self_id).srgb_to_linear()
	for s in found.size():
		var seam: Array = found[s]
		var a: Vector2i = seam[0]
		var b: Vector2i = seam[1]
		# Traced loops come back unwrapped: bring the seam into the world.
		var shift := Vector2i(floori(float(a.x) / world.width) * world.width, floori(float(a.y) / world.height) * world.height)
		a -= shift
		b -= shift
		var theirs := AmbientKit.owner_color(session, String(seam[2])).srgb_to_linear()
		var from := Vector3(a.x, AmbientKit.ground(world, a.x, a.y) + AmbientKit.RISE, a.y)
		var to := Vector3(b.x, AmbientKit.ground(world, b.x, b.y) + AmbientKit.RISE, b.y)
		for p in PARTICLES_PER_SEAM:
			points.append(from)
			ends.append(Vector2(to.x, to.z))
			ends_y.append(Vector2(to.y, (s * PARTICLES_PER_SEAM + p) * GOLDEN))
			colors.append(mine if p % 2 == 0 else theirs)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_TEX_UV] = ends
	arrays[Mesh.ARRAY_TEX_UV2] = ends_y
	arrays[Mesh.ARRAY_COLOR] = colors
	var built := ArrayMesh.new()
	built.add_surface_from_arrays(Mesh.PRIMITIVE_POINTS, arrays)
	mesh = built
	# Motes travel from each seam's start to its end: the box covers both.
	var box := AABB(points[0], Vector3.ZERO)
	for i in points.size():
		box = box.expand(points[i]).expand(Vector3(ends[i].x, ends_y[i].x, ends[i].y))
	custom_aabb = box.grow(0.2)
	visible = true
