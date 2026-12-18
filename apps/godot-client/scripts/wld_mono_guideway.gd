class_name WldMonoGuideway
extends RefCounted
## The maglev line's static structure (client-map-3d-monorail-guideway.ts):
## twin graphite guideway beams on Y-forked pylons along every road tile, a
## lit levitation line on each beam, a heavy pylon with a switching deck and
## red beacon on each junction, a freight gantry where a line meets a town.
## One MultiMesh per part, rebuilt only when the road network or what is in
## sight changes.

const RAIL_HEIGHT := WldMonoLines.RAIL_HEIGHT
const TRACK_GAP := 0.112
const BEAM_W := 0.028
const BEAM_H := 0.036
const DECK_RADIUS := 0.165

var graphite := _mat(Color("#2b3038"), 0.55, 0.35)
var plinth := _mat(Color("#1c2026"), 0.4, 0.5)
var beam_mat := _mat(Color("#3e4650"), 0.6, 0.3)
var glow := _glow(Color("#8ff6ff"))
var warning := _glow(Color("#ff3b2f"))
var footing := WldMonoPool.new(_hex(), plinth)
var foot_ring := WldMonoPool.new(_hex(), glow)
var column := WldMonoPool.new(_column(), graphite)
var arm := WldMonoPool.new(BoxMesh.new(), graphite)
var seam := WldMonoPool.new(BoxMesh.new(), glow)
var beam := WldMonoPool.new(BoxMesh.new(), beam_mat)
var light := WldMonoPool.new(BoxMesh.new(), glow)
var deck := WldMonoPool.new(_hex(), graphite)
var rim := WldMonoPool.new(_hex(), glow)
var beacon := WldMonoPool.new(BoxMesh.new(), warning)
var world: WorldData


func pools() -> Array[WldMonoPool]:
	return [footing, foot_ring, column, arm, seam, beam, light, deck, rim, beacon]


static func _mat(color: Color, metallic: float, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = rough
	return m


static func _glow(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m


static func _hex() -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.5
	mesh.bottom_radius = 0.5
	mesh.height = 1.0
	mesh.radial_segments = 6
	mesh.rings = 1
	return mesh


## Spans go a (base, radius 1) to b (top, radius 0.62).
static func _column() -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.31
	mesh.bottom_radius = 0.5
	mesh.height = 1.0
	mesh.radial_segments = 6
	mesh.rings = 1
	return mesh


func begin() -> void:
	for pool in pools():
		pool.begin()


func flush() -> void:
	for pool in pools():
		pool.flush()


func _ground(x: float, z: float) -> float:
	return maxf(world.height_at(posmod(x, world.width), posmod(z, world.height)), 0.0)


func _foot(ground: Vector3, r: float) -> void:
	foot_ring.upright(ground + Vector3(0, 0.006, 0), r * 2.5, 0.006, r * 2.5, true)
	footing.upright(ground + Vector3(0, 0.012, 0), r * 2.2, 0.024, r * 2.2, true)


static func _side(forward: Vector3) -> Vector3:
	return Vector3(-forward.z, 0, forward.x).normalized()


## Slim tapered column forking into two arms, one under each beam.
func _pylon(ground: Vector3, forward: Vector3) -> void:
	var fork_y := ground.y + RAIL_HEIGHT * 0.6
	var underside := ground.y + RAIL_HEIGHT - BEAM_H * 0.5
	_foot(ground, 0.02)
	column.column(ground, Vector3(ground.x, fork_y, ground.z), 0.04)
	var side := _side(forward)
	seam.span(ground + forward * 0.016 + Vector3(0, 0.03, 0), Vector3(ground.x, fork_y - 0.01, ground.z) + forward * 0.013, 0.004, 0.004)
	for sign in [-1.0, 1.0]:
		var top: Vector3 = ground + side * (sign * TRACK_GAP * 0.5)
		top.y = underside
		arm.span(Vector3(ground.x, fork_y - 0.008, ground.z), top, 0.016, 0.02)
		arm.place(top + Vector3(0, -0.006, 0), side, Vector3.UP, BEAM_W + 0.014, 0.012, 0.03)


## Twin beams and their lit lines along a centreline.
func _beams(line: PackedVector2Array) -> void:
	var pts: Array[Vector3] = []
	for pt in line:
		pts.append(Vector3(pt.x, _ground(pt.x, pt.y) + RAIL_HEIGHT, pt.y))
	for i in range(1, pts.size()):
		var t := (pts[i] - pts[i - 1]).normalized()
		var side := _side(t)
		for sign in [-1.0, 1.0]:
			var a: Vector3 = pts[i - 1] + side * (sign * TRACK_GAP * 0.5) - t * 0.003
			var b: Vector3 = pts[i] + side * (sign * TRACK_GAP * 0.5) + t * 0.003
			beam.span(a, b, BEAM_W, BEAM_H)
			light.span(a + Vector3(0, BEAM_H * 0.5, 0), b + Vector3(0, BEAM_H * 0.5, 0), 0.006, 0.003)


func _tangent(line: PackedVector2Array, i: int) -> Vector3:
	var p0 := line[maxi(0, i - 1)]
	var p1 := line[mini(line.size() - 1, i + 1)]
	return Vector3(p1.x - p0.x, 0, p1.y - p0.y).normalized()


## Freight gantry where the line meets a town.
func _station_gate(line: PackedVector2Array) -> void:
	var start := line[0]
	var ground := Vector3(start.x, _ground(start.x, start.y), start.y)
	var forward := _tangent(line, 0)
	var side := _side(forward)
	var half := TRACK_GAP * 0.5 + BEAM_W + 0.02
	var top := RAIL_HEIGHT + 0.12
	for sign in [-1.0, 1.0]:
		var leg: Vector3 = ground + side * (sign * half)
		_foot(leg, 0.018)
		column.column(leg, leg + Vector3(0, top, 0), 0.032)
		beacon.upright(leg + Vector3(0, top + 0.004, 0), 0.014, 0.014, 0.014)
	arm.place(ground + Vector3(0, top - 0.012, 0), side, Vector3.UP, half * 2.0 + 0.03, 0.026, 0.05)
	seam.place(ground + Vector3(0, top - 0.028, 0), side, Vector3.UP, half * 2.0 - 0.02, 0.005, 0.03)
	arm.place(ground + Vector3(0, RAIL_HEIGHT - BEAM_H * 0.5 - 0.012, 0), side, Vector3.UP, half * 2.0, 0.02, 0.04)


## One road tile's guideway.
func add_tile(tx: int, ty: int, mask: int) -> void:
	var arms := WldRoadNet.arms(mask)
	if arms.is_empty():
		return
	var centre := Vector2(tx + 0.5, ty + 0.5)
	if WldRoadNet.is_through(mask):
		var line := WldRoadCurves.through_points(centre, arms[0], arms[1])
		_beams(line)
		var mid := line[line.size() / 2]
		_pylon(Vector3(mid.x, _ground(mid.x, mid.y), mid.y), _tangent(line, line.size() / 2))
		return
	if mask & WldRoadNet.TERMINAL:
		for dir in arms:
			var line := WldMonoLines.trim_to_station(WldRoadCurves.arm_points(tx, ty, centre, dir), centre)
			if line.size() < 2:
				continue
			_beams(line)
			_station_gate(line)
		return
	for dir in arms:  # a junction: heavy column, switching deck, beacon spire
		_beams(WldRoadCurves.arm_points(tx, ty, centre, dir))
	var ground := Vector3(centre.x, _ground(centre.x, centre.y), centre.y)
	var deck_y := ground.y + RAIL_HEIGHT - BEAM_H * 0.5 - 0.012
	_foot(ground, 0.03)
	column.column(ground, Vector3(ground.x, deck_y, ground.z), 0.06)
	deck.upright(Vector3(ground.x, deck_y, ground.z), DECK_RADIUS, 0.022, DECK_RADIUS, true)
	rim.upright(Vector3(ground.x, deck_y, ground.z), DECK_RADIUS + 0.007, 0.008, DECK_RADIUS + 0.007, true)
	column.column(Vector3(ground.x, deck_y, ground.z), Vector3(ground.x, deck_y + 0.14, ground.z), 0.016)
	beacon.upright(Vector3(ground.x, deck_y + 0.146, ground.z), 0.022, 0.022, 0.022)
