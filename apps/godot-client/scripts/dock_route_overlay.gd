class_name DockRouteOverlay
extends MeshInstance3D
## The dashed sea route of a selected dock (client-map-3d-dock-route-overlay.ts
## with client-map-3d-dock-route-sync.ts): for every dock pair that has the
## selected tile as an end and whose two docks we have seen, the server's
## route (mapMeta.dockPairs[].route) as one unbroken dashed line just above
## the water, pale yellow, pulsing. Rebuilt only when the selection changes;
## each frame only the opacity moves.

const ROUTE_Y := 0.05  # WATER_SURFACE_Y + 0.05 (the Godot sea sits at 0)
const DASH := 0.16
const GAP := 0.13
const COLOR := Color("#fff6b0")

var game: LiveGame
var _for := -2
var _material := StandardMaterial3D.new()


static func attach(live: LiveGame) -> void:
	var overlay := DockRouteOverlay.new()
	overlay.game = live
	live.add_child(overlay)
	if live.host._args.has("dock-route-test"):
		live.get_tree().create_timer(3.0).timeout.connect(overlay._inject_test)


func _init() -> void:
	name = "DockRouteOverlay"
	_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_material.no_depth_test = true  # depthTest false
	_material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	_material.render_priority = 37  # renderOrder 37
	_material.albedo_color = COLOR
	material_override = _material
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _process(_delta: float) -> void:
	var selected: int = game.host.selected
	if selected != _for:
		_for = selected
		_rebuild(selected)
	if mesh != null:
		_material.albedo_color.a = 0.75 + 0.2 * absf(sin(Time.get_ticks_msec() / 400.0))


## A dock we have seen (discoveredDockTiles): a tile of ours on record with a dock on it.
func _seen_dock(x: int, y: int) -> bool:
	var world := game.world
	return game.session.tile(world.index_of(posmod(x, world.width), posmod(y, world.height))).has("dockId")


func _rebuild(selected: int) -> void:
	mesh = null
	if selected < 0:
		return
	var world := game.world
	var sx := selected % world.width
	var sy := selected / world.width
	var meta: Variant = game.session.init.get("mapMeta", {})
	var pairs: Variant = meta.get("dockPairs", []) if meta is Dictionary else []
	if not (pairs is Array):
		return
	var lines := ImmediateMesh.new()
	var drawn := false
	for pair: Variant in pairs:
		if not (pair is Dictionary):
			continue
		var ax := int(pair.get("ax", 0))
		var ay := int(pair.get("ay", 0))
		var bx := int(pair.get("bx", 0))
		var by := int(pair.get("by", 0))
		if not ((ax == sx and ay == sy) or (bx == sx and by == sy)):
			continue
		if not (_seen_dock(ax, ay) and _seen_dock(bx, by)):
			continue
		var route: Variant = pair.get("route", [])
		if not (route is Array) or (route as Array).size() < 2:
			continue
		for path: PackedVector3Array in _paths(route):
			if not drawn:
				lines.surface_begin(Mesh.PRIMITIVE_LINES)
				drawn = true
			_dash(lines, path)
	if drawn:
		lines.surface_end()
		mesh = lines


## dockRouteScenePaths: the route as unwrapped runs, a run breaking where a
## hop is not one step, each placed at the copy nearest the camera.
func _paths(route: Array) -> Array:
	var size := Vector2(game.world.width, game.world.height)
	var runs: Array = []
	var run: Array[Vector2] = []
	for point: Variant in route:
		var at := Vector2(float(point.get("x", 0)), float(point.get("y", 0)))
		if not run.is_empty():
			var step := WorldWrap.delta(run[-1], at, size)
			if absf(step.x) > 1.0 or absf(step.y) > 1.0:
				runs.append(run)
				run = []
		run.append(at)
	runs.append(run)
	var paths: Array = []
	for part: Array[Vector2] in runs:
		if part.size() < 2:
			continue
		var path := PackedVector3Array()
		var walk := part[0]
		for i in part.size():
			if i > 0:
				walk += WorldWrap.delta(part[i - 1], part[i], size)
			path.append(Vector3(walk.x + 0.5, ROUTE_Y, walk.y + 0.5))
		var start := WorldWrap.near(path[0])
		var shift := start - path[0]
		for i in path.size():
			path[i] += shift
		paths.append(path)
	return paths


## LineDashedMaterial: dash and gap measured along the whole line. Walks the
## line in whole dash periods, so float error can never stall the loop.
func _dash(lines: ImmediateMesh, path: PackedVector3Array) -> void:
	var points := PackedFloat32Array([0.0])
	for i in range(1, path.size()):
		points.append(points[i - 1] + path[i - 1].distance_to(path[i]))
	var total := points[points.size() - 1]
	var start := 0.0
	while start < total:
		lines.surface_add_vertex(_at(path, points, start))
		lines.surface_add_vertex(_at(path, points, minf(start + DASH, total)))
		start += DASH + GAP


## The point `distance` along a polyline whose cumulative lengths are `points`.
func _at(path: PackedVector3Array, points: PackedFloat32Array, distance: float) -> Vector3:
	var i := 1
	while i < points.size() - 1 and points[i] < distance:
		i += 1
	var span := points[i] - points[i - 1]
	return path[i - 1] if span <= 0.0 else path[i - 1].lerp(path[i], (distance - points[i - 1]) / span)


## --dock-route-test=<n>: the server's TILE_DELTA_BATCH shape for both docks of
## mapMeta.dockPairs[n] (so they count as seen), then selects its first end.
func _inject_test() -> void:
	var session := game.session
	var pairs: Variant = session.init.get("mapMeta", {}).get("dockPairs", []) if not session.init.is_empty() else []
	if not (pairs is Array) or (pairs as Array).is_empty():
		get_tree().create_timer(1.0).timeout.connect(_inject_test)  # not logged in yet
		return
	var pair: Dictionary = pairs[clampi(int(game.host._args["dock-route-test"]), 0, (pairs as Array).size() - 1)]
	var ends := [{"x": int(pair["ax"]), "y": int(pair["ay"]), "dockId": "test-a"}, {"x": int(pair["bx"]), "y": int(pair["by"]), "dockId": "test-b"}]
	session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": ends})
	var a := Vector2i(int(pair["ax"]), int(pair["ay"]))
	var b := Vector2i(int(pair["bx"]), int(pair["by"]))
	print("dock route test: pair ", a, " -> ", b)
	game.host.rig.jump_to(Vector3((a.x + b.x) * 0.5 + 0.5, 0.0, (a.y + b.y) * 0.5 + 0.5), 24.0, game.host.rig.yaw)
	game.host._select_tile(a)
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.close_dialog()  # player-1's AFC recovery popup would cover the map
	if game.host._args.has("dock-route-shot"):  # --dock-route-shot=<png>: saves the view a few seconds later
		get_tree().create_timer(8.0).timeout.connect(func() -> void:
			get_viewport().get_texture().get_image().save_png(String(game.host._args["dock-route-shot"]))
			print("dock route shot saved, mesh ", mesh != null)
			get_tree().quit())
