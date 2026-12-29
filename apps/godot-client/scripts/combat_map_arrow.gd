class_name CombatMapArrow
extends Node3D
## The March To arrow and its win-chance labels, shown while the March sheet
## is open (client-arrow-gesture-confirm.ts sets state.arrowGesture when a
## target is picked; the sheet clears it on Go or cancel):
## - client-map-3d-arrow-overlay.ts: one flat yellow (#ffd54a) polygon from the
##   flag to the target, wide at the base, a neck, an arrowhead as wide as the
##   base; alpha 0 at the base to 0.9 at the tip; a dark grey (#3a3a3a at 0.5)
##   outline padded by 0.05 underneath; drawn over the terrain (no depth test).
## - client-map-3d-win-chance-paint-overlay.ts with
##   client-win-chance-paint-trigger.ts: a "XX%" label 1.1 above every
##   enemy-held tile the straight line crosses (Bresenham, the flag tile
##   never, at most 20), coloured red -> amber -> green, scored at the
##   sheet's chosen commitment. Odds are the server's ATTACK_PREVIEW from the
##   flag (client-march-win-chance-preview.ts): the target's from the sheet's
##   own march preview, up to 6 tiles on the way previewed here and refreshed
##   every 5 s.

const BASE_HALF_WIDTH := 0.22
const NECK_HALF_WIDTH := 0.135
const HEAD_LENGTH := 0.34
const TIP_OPACITY := 0.9
const OUTLINE_COLOR := Color("3a3a3a")
const OUTLINE_OPACITY := 0.5
const OUTLINE_PAD := 0.05
const RISE := 0.02
const ARROW_COLOR := Color("ffd54a")
const INDICES := [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]
const MAX_LABELS := 20
const MAX_WAY_PREVIEWS := 6
const PREVIEW_REFRESH_MS := 5000.0
const LABEL_RISE := 1.1

var layer: CombatMapLayer
var _fill := MeshInstance3D.new()
var _outline := MeshInstance3D.new()
var _labels: Array[Label3D] = []
## tile index -> server base win chance
var _odds := {}
var _shown := Vector2i(-1, -1)
var _asked_at := -INF


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	for part: MeshInstance3D in [_outline, _fill]:
		var material := StandardMaterial3D.new()
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.no_depth_test = true
		material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		material.vertex_color_use_as_albedo = true
		material.render_priority = 23 if part == _fill else 22
		part.material_override = material
		part.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		part.visible = false
		add_child(part)
	for i in MAX_LABELS:
		var label := Label3D.new()
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.no_depth_test = true
		label.font = HudKit.sans_font()
		label.font_size = 56
		label.pixel_size = 1.6 / 256.0
		label.outline_size = 12
		label.outline_modulate = Color(0, 0, 0, 0.85)
		label.render_priority = 24
		label.outline_render_priority = 23
		label.visible = false
		_labels.append(label)
		add_child(label)
	layer.session.raw.connect(_on_raw)


## The open March sheet's [flag, target, commitment over floor by tile (march_budget.gd), target odds], or [] when none.
func _gesture() -> Array:
	var sheet: OrdersSheet = layer.orders.sheet
	if sheet == null or not sheet._card.visible or sheet._flag < 0 or sheet._target < 0:
		return []
	var budget := sheet.march_budget()
	var ratios: Dictionary = budget["ratios"]
	ratios[sheet._target] = float(budget["left"]) / float(sheet._march_floor())
	return [sheet._flag, sheet._target, ratios, float(sheet._march_odds)]


func _on_raw(type: String, body: Dictionary) -> void:
	if type != "ATTACK_PREVIEW_RESULT" and type != "ATTACK_PREVIEW":
		return
	var request := String(body.get("requestId", ""))
	if request.begins_with("arrow:"):
		var index := int(request.get_slice(":", 2))
		if bool(body.get("valid", true)) and body.has("winChance"):
			_odds[index] = float(body["winChance"])
		else:
			_odds.erase(index)


func _process(_delta: float) -> void:
	var gesture := _gesture()
	if gesture.is_empty():
		_hide()
		return
	var flag: int = gesture[0]
	var target: int = gesture[1]
	if Vector2i(flag, target) != _shown:
		_shown = Vector2i(flag, target)
		_odds.clear()
		_asked_at = -INF
	var from := layer.ground(flag, 0.0)
	var to_flat := Vector2(target % layer.world.width + 0.5, target / layer.world.width + 0.5)
	var delta := WorldWrap.delta(Vector2(from.x, from.z), to_flat, Vector2(layer.world.width, layer.world.height))
	var to := Vector3(from.x + delta.x, maxf(layer.world.height_at(to_flat.x, to_flat.y), 0.0), from.z + delta.y)
	_draw_arrow(from, to)
	_draw_labels(flag, target, from, delta, gesture[2], float(gesture[3]))


func _hide() -> void:
	if _shown.x < 0:
		return
	_shown = Vector2i(-1, -1)
	_fill.visible = false
	_outline.visible = false
	for label in _labels:
		label.visible = false


func _draw_arrow(from: Vector3, to: Vector3) -> void:
	var length := Vector2(to.x - from.x, to.z - from.z).length()
	if length < 0.0001:
		_fill.visible = false
		_outline.visible = false
		return
	_fill.mesh = _polygon(length, 0.0, true)
	_outline.mesh = _polygon(length, OUTLINE_PAD, false)
	var y := maxf(from.y, to.y) + RISE
	for part: MeshInstance3D in [_fill, _outline]:
		part.position = Vector3(from.x, y - (0.002 if part == _outline else 0.0), from.z)
		part.rotation = Vector3(0, atan2(to.x - from.x, to.z - from.z), 0)
		part.visible = true


## writeArrowPolygon / writeArrowAlphas, laid along local +Z.
static func _polygon(length: float, pad: float, gradient: bool) -> ArrayMesh:
	var shaft := maxf(0.0, length - HEAD_LENGTH)
	var base_half := BASE_HALF_WIDTH + pad
	var neck_half := maxf(0.0, NECK_HALF_WIDTH - pad)
	var points := PackedVector3Array([
		Vector3(-base_half, 0, -pad), Vector3(base_half, 0, -pad),
		Vector3(-neck_half, 0, shaft), Vector3(neck_half, 0, shaft),
		Vector3(-base_half, 0, shaft), Vector3(base_half, 0, shaft),
		Vector3(0, 0, length + pad),
	])
	var colors := PackedColorArray()
	for i in points.size():
		var alpha := OUTLINE_OPACITY
		if gradient:
			alpha = TIP_OPACITY if i == 6 else TIP_OPACITY * clampf((0.0 if i < 2 else shaft) / length, 0.0, 1.0)
		colors.append(Color(ARROW_COLOR if gradient else OUTLINE_COLOR, alpha))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_INDEX] = PackedInt32Array(INDICES)
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


## tilesAlongLine: Bresenham over tile steps, both ends included.
static func tiles_along(x0: int, y0: int, x1: int, y1: int) -> Array[Vector2i]:
	var out: Array[Vector2i] = []
	var x := x0
	var y := y0
	var dx := absi(x1 - x0)
	var dy := -absi(y1 - y0)
	var sx := 1 if x0 < x1 else -1
	var sy := 1 if y0 < y1 else -1
	var err := dx + dy
	while true:
		out.append(Vector2i(x, y))
		if x == x1 and y == y1:
			break
		var e2 := 2 * err
		if e2 >= dy:
			err += dy
			x += sx
		if e2 <= dx:
			err += dx
			y += sy
	return out


## winChanceColor: red (0) -> amber (0.5) -> green (1), in two straight halves.
static func chance_color(chance: float) -> Color:
	var t := clampf(chance, 0.0, 1.0)
	if t <= 0.5:
		return Color8(214, 61, 61).lerp(Color8(230, 184, 60), t / 0.5)
	return Color8(230, 184, 60).lerp(Color8(61, 214, 110), (t - 0.5) / 0.5)


func _draw_labels(flag: int, target: int, from: Vector3, delta: Vector2, ratios: Dictionary, target_odds: float) -> void:
	var session := layer.session
	var width := layer.world.width
	var height := layer.world.height
	var fx := flag % width
	var fy := flag / width
	var line := tiles_along(fx, fy, fx + int(delta.x), fy + int(delta.y))
	var shown := 0
	var way: Array[int] = []
	var now := session.now_ms()
	for point in line:
		if shown >= MAX_LABELS:
			break
		var index := posmod(point.y, height) * width + posmod(point.x, width)
		if index == flag:
			continue
		var tile := session.tile(index)
		var owner := String(tile.get("ownerId", ""))
		if owner == "" or owner == session.self_id:
			continue
		var base: float = target_odds if index == target else float(_odds.get(index, -1.0))
		if index != target and way.size() < MAX_WAY_PREVIEWS:
			way.append(index)
		if base < 0.0:
			continue
		var chance := _at_commit(tile, base, float(ratios.get(index, 1.0)), now)
		var label := _labels[shown]
		label.text = "%d%%" % roundi(chance * 100.0)
		label.modulate = chance_color(chance)
		var x := from.x + (point.x - fx)
		var z := from.z + (point.y - fy)
		label.position = Vector3(x, maxf(layer.world.height_at(x, z), 0.0) + LABEL_RISE, z)
		label.visible = true
		shown += 1
	for i in range(shown, MAX_LABELS):
		_labels[i].visible = false
	if Time.get_ticks_msec() - _asked_at >= PREVIEW_REFRESH_MS:
		_asked_at = Time.get_ticks_msec()
		for index in way:
			session.send("ATTACK_PREVIEW", {"fromX": fx, "fromY": fy, "toX": index % width, "toY": index / width, "march": true, "requestId": "arrow:%d:%d" % [flag, index]})


## The commitment scales the odds only where the sim applies it (a garrison,
## or ground still held after a capture), as in OrdersSheet._march_win_line.
func _at_commit(tile: Dictionary, chance: float, ratio: float, now: float) -> float:
	var eligible := String(tile.get("ownershipState", "")) == "SETTLED" or float(tile.get("captureHoldUntil", 0)) > now
	if not eligible or chance <= 0.0 or chance >= 1.0:
		return chance
	var odds := chance / (1.0 - chance) * ratio
	return odds / (1.0 + odds)
