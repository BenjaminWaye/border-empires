class_name ChargeMarks
extends Node3D
## M41 House Charge marks (client-map-3d-map-guide-overlay.ts, with the
## CHARGE_* constants of client-map-guide-overlays-2d.ts): while Show on map
## focuses a charge the map draws, over everything (no depth test):
## - the guide ring markers on its point targets (towns, a Writ's rival AFCs):
##   the same pulsing ring, halo and chevrons a scout find gets;
## - per explored tile of a region or landmass: a dark diamond under a filled
##   green diamond (garrisoned) or a hollow gold diamond (own frontier), a faint
##   dot on land the player does not hold; a gold wash on a Three Monumental Cities
##   landmass; a gold outline band along the area's edge;
## - gold dots round the rough "where to look" circles and pale dots on a
##   Charter's link.
## Cost: one rebuild per change or 1.5 s.

const SHADOW_R := 0.24
const GARRISONED_R := 0.15
const OPEN_INNER := 0.11
const OPEN_OUTER := 0.2
const UNOWNED_R := 0.07
const RING_DOT_R := 0.16
const LINK_DOT_R := 0.12
const OUTLINE_WIDTH := 0.12
const GOLD := Color("f0cf82")
const RING_MS := 3600000.0

var game: LiveGame
var session: LiveSession
var world: WorldData
var _state: ChargeState
var _layers := {}
var _seen := ""


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "ChargeMarks"
	_state = ChargeState.of(session)
	_state.game = live
	_layers["wash"] = AmbientKit.layer(self, AmbientKit.flat(Vector2(1.0, 1.0)), AmbientKit.material(GOLD, 0.28, false, true, 8))
	_layers["shadow"] = AmbientKit.layer(self, _diamond(SHADOW_R), AmbientKit.material(Color("120e08"), 0.55, false, true, 9))
	_layers["garrisoned"] = AmbientKit.layer(self, _diamond(GARRISONED_R), AmbientKit.material(Color("5fd36a"), 1.0, false, true, 10))
	_layers["open"] = AmbientKit.layer(self, _diamond_ring(OPEN_INNER, OPEN_OUTER), AmbientKit.material(GOLD, 1.0, false, true, 10))
	_layers["unowned"] = AmbientKit.layer(self, _disc(UNOWNED_R), AmbientKit.material(Color("ffe8aa"), 0.6, false, true, 10))
	_layers["band"] = AmbientKit.layer(self, AmbientKit.flat(Vector2(1.0 + OUTLINE_WIDTH, OUTLINE_WIDTH)), AmbientKit.material(GOLD, 0.9, false, true, 11))
	_layers["ring_dots"] = AmbientKit.layer(self, _disc(RING_DOT_R), AmbientKit.material(GOLD, 0.92, false, true, 12))
	_layers["link_dots"] = AmbientKit.layer(self, _disc(LINK_DOT_R), AmbientKit.material(Color("fff4d6"), 0.92, false, true, 12))


static func _diamond(radius: float) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for corner: Vector3 in [Vector3(radius, 0, 0), Vector3(0, 0, radius), Vector3(-radius, 0, 0), Vector3(radius, 0, 0), Vector3(-radius, 0, 0), Vector3(0, 0, -radius)]:
		tool.add_vertex(corner)
	return tool.commit()


static func _diamond_ring(inner: float, outer: float) -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var dirs := [Vector3(1, 0, 0), Vector3(0, 0, 1), Vector3(-1, 0, 0), Vector3(0, 0, -1)]
	for i in 4:
		var a: Vector3 = dirs[i]
		var b: Vector3 = dirs[(i + 1) % 4]
		for corner: Vector3 in [a * outer, b * outer, a * inner, b * outer, b * inner, a * inner]:
			tool.add_vertex(corner)
	return tool.commit()


static func _disc(radius: float) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = 0.001
	mesh.radial_segments = 10
	mesh.rings = 1
	return mesh


func _process(_delta: float) -> void:
	var charge := _state.focused()
	var key := "" if charge.is_empty() else "%d|%s|%d|%d" % [_state.revision(), _state.focus_id, session.explored.size(), Time.get_ticks_msec() / 1500]
	if key == _seen:
		return
	_seen = key
	if charge.is_empty():
		for layer: MultiMeshInstance3D in _layers.values():
			layer.multimesh.instance_count = 0
		HudScreenChronicleFinds.clear_ring()
		return
	_build(charge)


func _at(x: float, z: float, lift: float) -> Vector3:
	var px := fposmod(x, float(world.width))
	var pz := fposmod(z, float(world.height))
	return Vector3(px, AmbientKit.ground(world, px, pz) + lift, pz)


func _place(layer: String, points: Array, lift: float) -> void:
	var multimesh: MultiMesh = (_layers[layer] as MultiMeshInstance3D).multimesh
	multimesh.instance_count = points.size()
	for i in points.size():
		var p: Vector2 = points[i]
		multimesh.set_instance_transform(i, Transform3D(Basis(), _at(p.x, p.y, lift)))


func _build(charge: Dictionary) -> void:
	var markers := ChargeArea.marker_tiles(_state, charge)
	HudScreenChronicleFinds.ring(game, markers, RING_MS)
	var guide := ChargeGuide.guide(_state, charge)
	_place("ring_dots", (guide["ring_dots"] as Array).map(func(d: Vector2) -> Vector2: return d + Vector2(0.5, 0.5)), 0.07)
	_place("link_dots", (guide["link_dots"] as Array).map(func(d: Vector2) -> Vector2: return d + Vector2(0.5, 0.5)), 0.07)
	var tiles := ChargeArea.tint_tiles(_state, charge)
	var by_style := {"plain": [], "garrisoned": [], "own": [], "unowned": []}
	for tile: Dictionary in tiles:
		(by_style[tile["style"]] as Array).append(Vector2(float(tile["x"]) + 0.5, float(tile["y"]) + 0.5))
	_place("wash", by_style["plain"], 0.03)
	_place("garrisoned", by_style["garrisoned"], 0.04)
	_place("open", by_style["own"], 0.04)
	_place("unowned", by_style["unowned"], 0.04)
	_place("shadow", (by_style["garrisoned"] as Array) + (by_style["own"] as Array), 0.035)
	var edges := ChargeArea.edges(tiles, world.width, world.height)
	var band: MultiMesh = (_layers["band"] as MultiMeshInstance3D).multimesh
	band.instance_count = edges.size()
	for i in edges.size():
		var edge: Dictionary = edges[i]
		var x := float(edge["x"])
		var y := float(edge["y"])
		var side := String(edge["side"])
		# Each band runs between two tile corners at the corners' own heights, so neighbouring bands meet on
		# slopes: tilted by the rise, stretched to keep its length (the web's outline bands).
		var vertical := side == "E" or side == "W"
		var cx := x + 1.0 if side == "E" else x
		var cy := y + 1.0 if side == "S" else y
		var start := Vector2(cx, cy + 1.0) if vertical else Vector2(cx, cy)
		var end := Vector2(cx, cy) if vertical else Vector2(cx + 1.0, cy)
		var rise := AmbientKit.ground(world, end.x, end.y) - AmbientKit.ground(world, start.x, start.y)
		var mid := (start + end) * 0.5
		var basis := Basis(Vector3.UP, PI / 2.0 if vertical else 0.0) * Basis(Vector3.BACK, atan2(rise, 1.0)) * Basis.from_scale(Vector3(sqrt(1.0 + rise * rise), 1.0, 1.0))
		var height := (AmbientKit.ground(world, start.x, start.y) + AmbientKit.ground(world, end.x, end.y)) * 0.5 + 0.02
		band.set_instance_transform(i, Transform3D(basis, Vector3(fposmod(mid.x, float(world.width)), height, fposmod(mid.y, float(world.height)))))
