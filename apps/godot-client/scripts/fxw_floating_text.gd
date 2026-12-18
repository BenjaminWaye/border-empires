class_name FxwFloatingText
extends Control
## Floating map labels (client-map-3d-floating-text.ts with the badge art of
## client-map-fx-badge.ts): a brass-edged ink pill, the amount large in the
## label's colour and the unit small and spaced beside it, standing 2.2 tiles
## over its tile, springing in, rising 3 tiles over 5 s and fading out. The web
## draws it as a camera-facing sprite 1.15 tiles tall with no depth test; here
## it is drawn on the HUD's map layer at the size that sprite would have.
## Fed by MUSTER_CAPTURED / MUSTER_LOST (client-muster-capture.ts) and by a
## town's capture shock (client-map-3d-capture-aftermath-fx.ts addTownCaptureShock).

const FLOAT_MS := 5000.0
const RISE := 3.0
const LIFT := 2.2
const FADE_START := 0.55
const FADE_END := 0.9
const POP_END := 0.08
const POP_OPACITY_END := 0.05
const MAX_LABELS := 12
## Badge canvas, in its own pixels (client-map-fx-badge.ts).
const PILL_HEIGHT := 104.0
const PILL_PAD_X := 34.0
const GLOW_PAD := 22.0
const CANVAS_HEIGHT := PILL_HEIGHT + GLOW_PAD * 2.0
const AMOUNT_SIZE := 66
const UNIT_SIZE := 30
const GAP := 14.0
const UNIT_SPACING := 3.0
const WORLD_HEIGHT := 1.15
const GAIN := Color("7fe08a")
const LOSS := Color("ff4a3d")
const DEFAULT := Color("ff2d2d")

static var _unit_font: Font

var game: LiveGame
## Each {at: Vector3 (ground point), text, color, born (ticks ms)}.
var _labels: Array = []


static func attach(live: LiveGame) -> FxwFloatingText:
	var layer := FxwFloatingText.new()
	layer.game = live
	layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	live.host.hud.add_child(layer)
	live.host.hud.move_child(layer, 0)  # over the map, under every panel
	return layer


func _ready() -> void:
	if _unit_font == null:
		_unit_font = load("res://fonts/spectral-latin-600-normal.woff2")


## "+N manpower" / "−N manpower" for MUSTER_CAPTURED / MUSTER_LOST (handleMusterCaptureMessage).
func on_muster(type: String, body: Dictionary) -> void:
	if not (body.get("x") is float or body.get("x") is int) or not (body.get("y") is float or body.get("y") is int) or not _count(body.get("amount")):
		return
	var index := game.world.index_of(int(body["x"]), int(body["y"]))
	if type == "MUSTER_CAPTURED":
		var gained: float = float(body["gained"]) if _count(body.get("gained")) else float(body["amount"])
		spawn(index, "+%s manpower" % whole(gained), GAIN)
	else:
		spawn(index, "−%s manpower" % whole(float(body["amount"])), LOSS)


static func _count(value: Variant) -> bool:
	return (value is float or value is int) and float(value) >= 0.0


## Math.round(v).toLocaleString("en-US").
static func whole(value: float) -> String:
	var digits := str(absi(roundi(value)))
	var out := ""
	while digits.length() > 3:
		out = "," + digits.right(3) + out
		digits = digits.left(digits.length() - 3)
	return ("-" if roundi(value) < 0 else "") + digits + out


func spawn(index: int, text: String, color := DEFAULT) -> void:
	if index < 0:
		return
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	_labels.append({"at": Vector3(x, maxf(game.world.height_at(x, z), 0.0) + 0.012, z), "text": text, "color": color, "born": Time.get_ticks_msec()})
	while _labels.size() > MAX_LABELS:
		_labels.pop_front()


func _process(_delta: float) -> void:
	if not _labels.is_empty():
		queue_redraw()


## Pop-in scale for progress 0..1: springs from 0.55 past 1 and settles (badgePopScale).
static func pop_scale(p: float) -> float:
	var q := clampf(p, 0.0, 1.0) - 1.0
	return 0.55 + 0.45 * (1.0 + 2.9 * q * q * q + 1.9 * q * q)


static func opacity_at(t: float) -> float:
	if t < POP_OPACITY_END:
		return t / POP_OPACITY_END
	if t < FADE_START:
		return 1.0
	return maxf(0.0, 1.0 - (t - FADE_START) / (FADE_END - FADE_START))


func _draw() -> void:
	var camera: Camera3D = game.host.rig.camera
	var now := Time.get_ticks_msec()
	for label: Dictionary in _labels.duplicate():
		var t := float(now - int(label["born"])) / FLOAT_MS
		if t >= FADE_END:
			_labels.erase(label)
			continue
		var rise := 1.0 - pow(1.0 - t, 2.0)
		var centre := WorldWrap.near(label["at"] as Vector3 + Vector3.UP * (LIFT + rise * RISE))
		if camera.is_position_behind(centre):
			continue
		# The sprite is WORLD_HEIGHT tall and faces the camera: its height on screen sets the badge's scale.
		var up := camera.global_transform.basis.y * WORLD_HEIGHT * 0.5
		var top := camera.unproject_position(centre + up)
		var bottom := camera.unproject_position(centre - up)
		var px := top.distance_to(bottom) / CANVAS_HEIGHT * pop_scale(t / POP_END)
		_draw_badge(camera.unproject_position(centre), px, String(label["text"]), label["color"] as Color, opacity_at(t))


## "+50 manpower" → ["+50", "manpower"]; text without a leading signed number stays whole (splitBadgeText).
static func split(text: String) -> PackedStringArray:
	var regex := RegEx.create_from_string("^\\s*([+\\-−]?\\d[\\d,.]*)\\s+(.+?)\\s*$")
	var found := regex.search(text)
	return PackedStringArray([found.get_string(1), found.get_string(2)]) if found != null else PackedStringArray([text.strip_edges(), ""])


func _draw_badge(centre: Vector2, px: float, text: String, color: Color, alpha: float) -> void:
	if px <= 0.001 or alpha <= 0.0:
		return
	var parts := split(text)
	var amount_font: Font = HudKit.title_font
	var amount_size := maxi(1, roundi(AMOUNT_SIZE * px))
	var unit_size := maxi(1, roundi(UNIT_SIZE * px))
	var amount_w := amount_font.get_string_size(parts[0], HORIZONTAL_ALIGNMENT_LEFT, -1, amount_size).x
	var unit_text := parts[1].to_upper()
	var unit_w := 0.0
	if unit_text != "":
		unit_w = _unit_font.get_string_size(unit_text, HORIZONTAL_ALIGNMENT_LEFT, -1, unit_size).x + UNIT_SPACING * px * (unit_text.length() - 1)
	var content := amount_w + (GAP * px + unit_w if unit_w > 0.0 else 0.0)
	var pill_w := maxf(PILL_HEIGHT * px, ceilf(content + PILL_PAD_X * 2.0 * px))
	var pill_h := PILL_HEIGHT * px
	var box := Rect2(centre - Vector2(pill_w, pill_h) * 0.5, Vector2(pill_w, pill_h))
	var radius := int(pill_h * 0.5)
	# Coloured glow behind the ink body (shadowBlur 20 at 0.75).
	for ring in 4:
		var grow := (ring + 1) * 5.0 * px
		draw_style_box(_pill(Color(color, 0.75 * alpha * 0.12), Color(0, 0, 0, 0), 0, radius + int(grow)), box.grow(grow))
	# Ink body (a vertical rgba(38,31,22) → rgba(12,10,8) gradient, drawn as two halves).
	draw_style_box(_pill(Color(12 / 255.0, 10 / 255.0, 8 / 255.0, 0.94 * alpha), Color(0, 0, 0, 0), 0, radius), box)
	var upper := _pill(Color(38 / 255.0, 31 / 255.0, 22 / 255.0, 0.94 * alpha * 0.6), Color(0, 0, 0, 0), 0, radius)
	upper.corner_radius_bottom_left = 0
	upper.corner_radius_bottom_right = 0
	draw_style_box(upper, Rect2(box.position, Vector2(box.size.x, box.size.y * 0.5)))
	# Outer rim in the label's colour, brass hairline inside it.
	draw_style_box(_pill(Color(0, 0, 0, 0), Color(color, alpha), maxi(1, roundi(4 * px)), radius - int(2 * px)), box.grow(-2 * px))
	draw_style_box(_pill(Color(0, 0, 0, 0), Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.55 * alpha), maxi(1, roundi(1.5 * px)), radius - int(8 * px)), box.grow(-8 * px))
	# Amount: large, in the label's colour (lit white at its top on the web), on a dark outline.
	var mid := centre.y + 3.0 * px
	var x := box.position.x + (pill_w - content) * 0.5
	var base := mid + (amount_font.get_ascent(amount_size) - amount_font.get_descent(amount_size)) * 0.5
	draw_string_outline(amount_font, Vector2(x, base), parts[0], HORIZONTAL_ALIGNMENT_LEFT, -1, amount_size, maxi(1, roundi(6 * px)), Color(0, 0, 0, 0.85 * alpha))
	draw_string(amount_font, Vector2(x, base), parts[0], HORIZONTAL_ALIGNMENT_LEFT, -1, amount_size, Color(color.lerp(Color.WHITE, 0.25), alpha))
	if unit_w <= 0.0:
		return
	var cursor := x + amount_w + GAP * px
	var unit_base := centre.y + 4.0 * px + (_unit_font.get_ascent(unit_size) - _unit_font.get_descent(unit_size)) * 0.5
	for letter in unit_text:
		draw_string(_unit_font, Vector2(cursor, unit_base), letter, HORIZONTAL_ALIGNMENT_LEFT, -1, unit_size, Color(239 / 255.0, 227 / 255.0, 196 / 255.0, 0.92 * alpha))
		cursor += _unit_font.get_string_size(letter, HORIZONTAL_ALIGNMENT_LEFT, -1, unit_size).x + UNIT_SPACING * px


func _pill(fill: Color, edge: Color, width: int, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.draw_center = fill.a > 0.0
	style.border_color = edge
	style.set_border_width_all(width)
	style.set_corner_radius_all(maxi(0, radius))
	style.anti_aliasing = true
	return style
