class_name CombatMapBoats
extends Node3D
## Troop transport for a company's sea crossing
## (client-map-3d-muster-boat-overlay.ts), built from the same primitives: a
## dark iron-bound hull with a square stern and a pointed bow, a brass rail,
## a deckhouse, a smoking funnel with a brass band, a mast with a pennant
## and six troops on deck in the empire's colour. It sails the crossing
## eased in and out, bobbing and rolling. At most 10 at once, pooled.

const MAX_BOATS := 10
const HULL_LENGTH := 0.62
const HULL_BEAM := 0.2
const HULL_HEIGHT := 0.09
const DECK_Y := HULL_HEIGHT
const SMOKE_PUFFS := 3
const SMOKE_CYCLE_MS := 1800.0
const TROOP_SLOTS := [Vector2(-0.05, 0.1), Vector2(0.05, 0.1), Vector2(-0.05, 0.02), Vector2(0.05, 0.02), Vector2(-0.05, -0.06), Vector2(0.05, -0.06)]
## The sea surface the boats float on (scene units).
const WATER_Y := 0.0

var _boats: Array = []
var _used := 0


func begin() -> void:
	_used = 0


func end() -> void:
	for i in range(_used, _boats.size()):
		(_boats[i]["root"] as Node3D).visible = false


## One boat `t` (0..1, eased here) of the way along `path`.
func sail(path: Array[Vector3], t: float, color: Color) -> void:
	if path.size() < 2 or _used >= MAX_BOATS:
		return
	if _used >= _boats.size():
		_boats.append(_build())
	var boat: Dictionary = _boats[_used]
	var index := _used
	_used += 1
	var lengths: Array[float] = []
	var total := 0.0
	for i in range(1, path.size()):
		var length := Vector2(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z).length()
		lengths.append(length)
		total += length
	var along := (-(cos(PI * clampf(t, 0.0, 1.0)) - 1.0) / 2.0) * maxf(total, 0.0001)
	var seg := 0
	while seg < lengths.size() - 1 and along > lengths[seg]:
		along -= lengths[seg]
		seg += 1
	var from := path[seg]
	var to := path[seg + 1]
	var local := minf(1.0, along / lengths[seg]) if lengths[seg] > 0.0 else 1.0
	var now := float(Time.get_ticks_msec())
	var root: Node3D = boat["root"]
	root.position = Vector3(lerpf(from.x, to.x, local), WATER_Y + sin(now / 420.0 + index) * 0.008, lerpf(from.z, to.z, local))
	root.rotation = Vector3(sin(now / 610.0 + index) * 0.03, atan2(to.x - from.x, to.z - from.z), 0)
	(boat["owner"] as StandardMaterial3D).albedo_color = color
	var puffs: Array = boat["smoke"]
	for i in puffs.size():
		var phase := fmod(now / SMOKE_CYCLE_MS + float(i) / SMOKE_PUFFS, 1.0)
		var puff: Node3D = puffs[i]
		puff.position = Vector3(0, DECK_Y + 0.17 + phase * 0.16, -0.19 - phase * 0.08)
		puff.scale = Vector3.ONE * (0.6 + phase * 1.1)
	root.visible = true


static func _material(color: Color, metal := 0.1, rough := 0.8, alpha := 1.0) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(color, alpha)
	material.metallic = metal
	material.roughness = rough
	if alpha < 1.0:
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	return material


## hullShape: square stern, straight sides to the shoulder, curved bow to a point.
static func _hull() -> ArrayMesh:
	var half := HULL_BEAM / 2.0
	var stern := -HULL_LENGTH / 2.0
	var shoulder := HULL_LENGTH * 0.18
	var bow := HULL_LENGTH / 2.0
	var outline := PackedVector2Array([Vector2(-half, stern), Vector2(half, stern), Vector2(half, shoulder)])
	for i in range(1, 7):
		var t := i / 6.0
		outline.append(Vector2(half, bow * 0.85).lerp(Vector2(0, bow), t) * t + Vector2(half, shoulder).lerp(Vector2(half, bow * 0.85), t) * (1.0 - t))
	for i in range(1, 7):
		var t := i / 6.0
		outline.append(Vector2(-half, bow * 0.85).lerp(Vector2(-half, shoulder), t) * t + Vector2(0, bow).lerp(Vector2(-half, bow * 0.85), t) * (1.0 - t))
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var deck := Geometry2D.triangulate_polygon(outline)
	for y: float in [0.0, HULL_HEIGHT]:
		for i in range(0, deck.size(), 3):
			for k in 3:
				var p := outline[deck[i + (k if y > 0.0 else 2 - k)]]
				tool.add_vertex(Vector3(p.x, y, p.y))
	for i in outline.size():
		var a := outline[i]
		var b := outline[(i + 1) % outline.size()]
		for p: Vector3 in [Vector3(a.x, 0, a.y), Vector3(b.x, 0, b.y), Vector3(b.x, HULL_HEIGHT, b.y), Vector3(a.x, 0, a.y), Vector3(b.x, HULL_HEIGHT, b.y), Vector3(a.x, HULL_HEIGHT, a.y)]:
			tool.add_vertex(p)
	tool.generate_normals()
	return tool.commit()


func _build() -> Dictionary:
	var root := Node3D.new()
	add_child(root)
	var owner := _material(Color.WHITE, 0.0, 0.7)
	owner.cull_mode = BaseMaterial3D.CULL_DISABLED
	var rail := _material(Color("b08a46"), 0.6, 0.4)
	var add := func(mesh: Mesh, material: Material, at: Vector3) -> MeshInstance3D:
		var node := MeshInstance3D.new()
		node.mesh = mesh
		node.material_override = material
		node.position = at
		root.add_child(node)
		return node
	add.call(_hull(), _material(Color("3b2a1e")), Vector3(0, -0.03, 0))
	add.call(_box(Vector3(HULL_BEAM * 1.02, 0.012, HULL_LENGTH * 0.62)), rail, Vector3(0, DECK_Y - 0.024, -0.04))
	add.call(_box(Vector3(0.12, 0.07, 0.12)), _material(Color("7a5a3a")), Vector3(0, DECK_Y - 0.03 + 0.035, -0.19))
	add.call(_cylinder(0.022, 0.026, 0.13), _material(Color("262626"), 0.4, 0.6), Vector3(0, DECK_Y + 0.1, -0.19))
	add.call(_cylinder(0.028, 0.028, 0.014), rail, Vector3(0, DECK_Y + 0.15, -0.19))
	add.call(_cylinder(0.005, 0.005, 0.2), rail, Vector3(0, DECK_Y + 0.07, 0.17))
	var pennant := QuadMesh.new()
	pennant.size = Vector2(0.08, 0.045)
	(add.call(pennant, owner, Vector3(0.04, DECK_Y + 0.14, 0.17)) as Node3D).rotation.y = PI / 2.0
	var troop := _box(Vector3(0.03, 0.045, 0.03))
	for slot: Vector2 in TROOP_SLOTS:
		add.call(troop, owner, Vector3(slot.x, DECK_Y - 0.03 + 0.022, slot.y))
	var puff := SphereMesh.new()
	puff.radius = 0.03
	puff.height = 0.06
	puff.radial_segments = 8
	puff.rings = 6
	var smoke_material := _material(Color("9a9a9a"), 0.1, 0.8, 0.45)
	var smoke: Array = []
	for i in SMOKE_PUFFS:
		smoke.append(add.call(puff, smoke_material, Vector3(0, DECK_Y + 0.18, -0.19)))
	root.visible = false
	return {"root": root, "owner": owner, "smoke": smoke}


static func _box(size: Vector3) -> BoxMesh:
	var box := BoxMesh.new()
	box.size = size
	return box


static func _cylinder(top: float, bottom: float, height: float) -> CylinderMesh:
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = top
	cylinder.bottom_radius = bottom
	cylinder.height = height
	cylinder.radial_segments = 10
	return cylinder
