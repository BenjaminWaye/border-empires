class_name MapLabelsArrows
extends Control
## The opening-move arrows: while an empire is just its garrisoned capital,
## a pale gold arrow sliding outward on each open land tile around it
## (client-origin-selection.ts startingExpansionArrowTargets, drawn by
## client-capture-effects.ts drawStartingExpansionArrow on the overlay canvas
## in both renderers). They go once anything else is held or anything is in
## flight. Targets are recomputed only when tiles change; each frame draws at
## most eight arrows.

const DIRS := [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(1, 1), Vector2i(-1, 1)]
const STROKE := Color(1.0, 213 / 255.0, 110 / 255.0, 0.96)
const FILL := Color(1.0, 241 / 255.0, 201 / 255.0, 0.98)
const GLOW := Color(1.0, 209 / 255.0, 102 / 255.0, 0.45)

var labels: MapLabels
var dirty := true
var _targets: Array = []
var _at := 0


func setup(owner_labels: MapLabels) -> void:
	labels = owner_labels
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


## startingExpansionArrowTargets: [tile index, direction] pairs.
static func targets(session: LiveSession, world: WorldData) -> Array:
	var home := session.home
	if home < 0 or not session.actions.is_empty():
		return []
	var me := session.self_id
	var home_tile := session.tile(home)
	if home_tile.is_empty() or bool(home_tile.get("fogged", false)) or String(home_tile.get("ownerId", "")) != me or String(home_tile.get("ownershipState", "")) != "SETTLED":
		return []
	if session.territory.tile_counts[session.self_empire()] > 1:
		return []  # anything held besides the capital ends the opening
	var out: Array = []
	var hx := home % world.width
	var hy := home / world.width
	for dir: Vector2i in DIRS:
		var x := posmod(hx + dir.x, world.width)
		var y := posmod(hy + dir.y, world.height)
		var tile := session.tile(world.index_of(x, y))
		if tile.is_empty() or bool(tile.get("fogged", false)) or String(tile.get("terrain", "")) != "LAND" or String(tile.get("ownerId", "")) != "":
			continue
		out.append([world.index_of(x, y), dir])
	return out


func _process(_delta: float) -> void:
	# Claims in flight don't change tiles, so look again twice a second too (8 lookups).
	if dirty or Time.get_ticks_msec() - _at > 500:
		dirty = false
		_at = Time.get_ticks_msec()
		var had := not _targets.is_empty()
		_targets = targets(labels.session, labels.world)
		if had and _targets.is_empty():
			queue_redraw()  # once more, to clear them
	if not _targets.is_empty():
		queue_redraw()


func _draw() -> void:
	var world := labels.world
	var phase := float(Time.get_ticks_msec() % 1200) / 1200.0
	var wave := sin(phase * TAU)
	for entry: Array in _targets:
		var index: int = entry[0]
		var dir: Vector2i = entry[1]
		var cx := float(index % world.width) + 0.5
		var cz := float(index / world.width) + 0.5
		var centre := labels.project(labels.ground_at(cx, cz))
		if centre.x < 0.0:
			continue
		# The tile's on-screen width sizes the arrow (the web's `size`), and the
		# direction is the neighbour's way on screen, whatever the camera's turn.
		var size := absf(labels.project(labels.ground_at(cx + 1.0, cz)).x - centre.x)
		var ahead := labels.project(labels.ground_at(cx + dir.x, cz + dir.y)) - centre
		if size < 1.0 or ahead.length() < 0.01:
			continue
		var forward := ahead.normalized()
		var across := Vector2(-forward.y, forward.x)
		var at := centre + forward * size * 0.12 * wave
		var shaft := maxf(6.0, size * 0.22)
		var head := maxf(4.0, size * 0.16)
		var tail := at - forward * shaft * 0.6
		var neck := at + forward * shaft * 0.25
		var tip := at + forward * shaft * 0.62
		var base := at + forward * shaft * 0.08
		var triangle := PackedVector2Array([tip, base + across * head * 0.7, base - across * head * 0.7])
		var width := maxf(2.0, size * 0.06)
		# shadowBlur: a soft gold halo, as a few widening translucent strokes.
		var blur := maxf(4.0, size * 0.12)
		for step in 3:
			var spread := blur * (0.35 + 0.3 * step)
			var halo := Color(GLOW, GLOW.a * 0.28)
			draw_line(tail, neck, halo, width + spread * 2.0, true)
			draw_colored_polygon(_grown(triangle, spread), halo)
		draw_line(tail, neck, STROKE, width, true)
		draw_circle(tail, width * 0.5, STROKE)
		draw_circle(neck, width * 0.5, STROKE)
		draw_colored_polygon(triangle, FILL)


static func _grown(points: PackedVector2Array, by: float) -> PackedVector2Array:
	var grown: Array = Geometry2D.offset_polygon(points, by, Geometry2D.JOIN_ROUND)
	return grown[0] if not grown.is_empty() else points
