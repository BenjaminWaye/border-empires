class_name AmbientRangeRings
extends Node3D
## M37 range rings round the selected tile (client-map-3d-selection-range-
## overlays.ts with client-map-3d-observatory-range.ts): a square of tiles
## with a faint fill and a terrain-following outline, drawn over everything.
##   Your active Aether Tower: its sweep, blue #6ab4ff (OBSERVATORY_RANGE plus
##     tech/domain observatoryRangeBonus; a redesigned Watchtower Engine relic
##     casts 50).
##   Your active Hydroworks: 20 tiles, green #4caf74.
##   Your active Sky Dock: its 30-tile bombard reach, red #ff4444.
##   Any town, dock or Relay Beacon: its land reach disk, fill only, #3ddc74,
##     clipped to land in sight (selectedStructureReachHighlightTiles).
## Cost: rebuilt only when the selection or its tiles change.

const OBSERVATORY_RANGE := 20
const RELIC_CAST_RADIUS := 50
const HYDROWORKS_RADIUS := 20
const SKY_DOCK_BOMBARD_RADIUS := 30
const RISE := 0.012
const TILE_FILL := 1.0

var game: LiveGame
var session: LiveSession
var world: WorldData
## kind -> {fill: MultiMeshInstance3D, line: MeshInstance3D}
var _rings := {}
var _selected := -2
var _dirty := true
var _built_at := -100000


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientRangeRings"
	# [colour, outline opacity, fill opacity, draw order]
	for entry: Array in [["skydock", Color("ff4444"), 0.55, 0.10, 6], ["hydroworks", Color("4caf74"), 0.55, 0.10, 7], ["reach", Color("3ddc74"), 0.6, 0.14, 8], ["observatory", Color("6ab4ff"), 0.55, 0.10, 9]]:
		var fill := AmbientKit.layer(self, AmbientKit.flat(Vector2(TILE_FILL, TILE_FILL)), AmbientKit.material(entry[1], entry[3], false, true, entry[4]))
		var line := MeshInstance3D.new()
		line.material_override = AmbientKit.material(entry[1], entry[2], false, true, entry[4] + 1)
		line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(line)
		_rings[entry[0]] = {"fill": fill, "line": line}
	session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		if _selected >= 0 and _selected in indices:
			_dirty = true)


func _process(_delta: float) -> void:
	var selected: int = game.host.selected
	if selected != _selected:
		_selected = selected
		_dirty = true
	if _dirty and Time.get_ticks_msec() - _built_at >= 200:
		_dirty = false
		_built_at = Time.get_ticks_msec()
		_rebuild()


## ownObservatoryRange: the base plus every researched tech's and domain's bonus.
static func observatory_range(session: LiveSession) -> int:
	var bonus := 0.0
	for pair: Array in [[session.player.get("techIds", []), session.tech_catalog], [session.player.get("domainIds", []), session.domain_catalog]]:
		for entry: Variant in pair[1]:
			if entry is Dictionary and String(entry.get("id", "")) in pair[0]:
				var effects: Variant = entry.get("effects")
				if effects is Dictionary:
					bonus += float(effects.get("observatoryRangeBonus", 0))
	return OBSERVATORY_RANGE + int(bonus)


## ownedActiveObservatoryWithinRange: our working towers (OrdersState.towers) -> how far each casts.
static func cast_ranges(session: LiveSession, towers: Dictionary) -> Dictionary:
	var out := {}
	var ordinary := observatory_range(session)
	for index: int in towers:
		var state := session.tile(index)
		var tower: Variant = state.get("observatory")
		if bool(state.get("fogged", false)) or (tower is Dictionary and float(tower.get("suppressedUntil", 0)) > session.now_ms()):
			continue
		out[index] = RELIC_CAST_RADIUS if _is_resonator(state) else ordinary
	return out


static func _is_resonator(state: Dictionary) -> bool:
	var wonder: Variant = state.get("naturalWonder")
	return wonder is Dictionary and int(wonder.get("relicVersion", 0)) == 1 and String(wonder.get("type", "")) == "WATCHTOWER_ENGINE"


## reachAnchorKindForTile.
static func reach_kind(state: Dictionary) -> String:
	if state.has("dock") or state.has("dockId"):
		return "DOCK"
	var works: Variant = state.get("economicStructure")
	if works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON":
		return "OUTPOST"
	if state.has("townType") or state.has("town"):
		return "TOWN"
	return ""


func _rebuild() -> void:
	for kind: String in _rings:
		_rings[kind]["fill"].multimesh.instance_count = 0
		_rings[kind]["line"].mesh = null
	if _selected < 0 or not AmbientKit.visible_tile(session, _selected):
		return
	var state := session.tile(_selected)
	var x := _selected % world.width
	var y := _selected / world.width
	var mine := String(state.get("ownerId", "")) == session.self_id
	var tower: Variant = state.get("observatory")
	if mine and tower is Dictionary and String(tower.get("status", "")) == "active":
		_square("observatory", x, y, RELIC_CAST_RADIUS if _is_resonator(state) else observatory_range(session))
	var works: Variant = state.get("economicStructure")
	if mine and works is Dictionary and String(works.get("status", "")) == "active":
		match String(works.get("type", "")):
			"HYDROWORKS":
				_square("hydroworks", x, y, HYDROWORKS_RADIUS)
			"SKY_DOCK":
				_square("skydock", x, y, SKY_DOCK_BOMBARD_RADIUS)
	var kind := reach_kind(state)
	if kind != "":
		var tinted := {}
		for index: int in ReachDisk.disk(session, world, x, y, int(ReachDisk.RADIUS[kind])):
			var tile: Variant = session.tiles.get(index)
			if tile is Dictionary and world.terrain[index] == WorldData.TERRAIN_LAND and AmbientKit.visible_tile(session, index):
				tinted[index] = true
		# Fill only, like the 2D highlight: an outline would still cross sea and fog.
		_square("reach", x, y, int(ReachDisk.RADIUS[kind]), tinted, false)


## The square of tiles within `radius` of (x, y): filled tiles and its outline
## (writeObservatoryRange{Fill,Border}Geometry). Tiles past a seam are drawn
## where they wrap to.
func _square(kind: String, x: int, y: int, radius: int, only := {}, outline := true) -> void:
	var tiles: Array = []
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			var index := AmbientKit.wrap_index(world, x + dx, y + dy)
			if only.is_empty() and kind == "reach":
				continue
			if not only.is_empty() and not only.has(index):
				continue
			tiles.append(index)
	var fill: MultiMesh = _rings[kind]["fill"].multimesh
	fill.instance_count = tiles.size()
	for i in tiles.size():
		var tx: int = tiles[i] % world.width
		var ty: int = tiles[i] / world.width
		fill.set_instance_transform(i, Transform3D(Basis(), Vector3(tx + 0.5, AmbientKit.corner_mean(world, tx, ty) + RISE, ty + 0.5)))
	if not outline:
		return
	var lines := PackedVector3Array()
	var left := x - radius
	var right := x + radius + 1
	var top := y - radius
	var bottom := y + radius + 1
	for cx in range(left, right):
		_segment(lines, cx, top, cx + 1, top)
		_segment(lines, cx, bottom, cx + 1, bottom)
	for cz in range(top, bottom):
		_segment(lines, left, cz, left, cz + 1)
		_segment(lines, right, cz, right, cz + 1)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = lines
	var built := ArrayMesh.new()
	built.add_surface_from_arrays(Mesh.PRIMITIVE_LINES, arrays)
	_rings[kind]["line"].mesh = built


## One unit edge of the outline, both corners wrapped into the world.
func _segment(lines: PackedVector3Array, ax: int, az: int, bx: int, bz: int) -> void:
	var shift := Vector2i(floori(float(mini(ax, bx)) / world.width) * world.width, floori(float(mini(az, bz)) / world.height) * world.height)
	var a := Vector2i(ax, az) - shift
	var b := Vector2i(bx, bz) - shift
	lines.append(Vector3(a.x, AmbientKit.ground(world, a.x, a.y) + RISE, a.y))
	lines.append(Vector3(b.x, AmbientKit.ground(world, b.x, b.y) + RISE, b.y))
