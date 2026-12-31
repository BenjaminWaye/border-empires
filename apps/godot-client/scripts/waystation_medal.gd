class_name WaystationMedal
extends VBoxContainer
## One picture on the Waystation reward card (.wsr-medal): a lit disc with
## slowly turning rays, an "i" to say it can be pressed, the amount under it.
## Brass for the waystation's reward, cyan for a look to keep.

const BRASS := [Color("f3c66d"), Color("6b4318"), Color("1f1206")]
const CYAN := [Color("7edcf2"), Color("1d5363"), Color("071a20")]
const RAYS := 12
const TURN_S := 40.0

var what := {}
var open := false
var button := Button.new()
var _face := Panel.new()
var _art := TextureRect.new()
var _fills := false
var _side := 168.0


static func make(reward: Dictionary, texture: Texture2D, fills: bool) -> WaystationMedal:
	var medal := WaystationMedal.new()
	medal.what = reward
	medal._art.texture = texture
	medal._fills = fills
	medal._assemble()
	return medal


func _tones() -> Array:
	return CYAN if bool(what.get("keep", false)) else BRASS


func edge() -> Color:
	return _tones()[0]


func _assemble() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_theme_constant_override("separation", 8)
	button.flat = true
	button.focus_mode = Control.FOCUS_NONE
	button.tooltip_text = String(what.get("name", ""))
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	button.draw.connect(_draw_disc)
	_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED if _fills else TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_face.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_face.clip_children = CanvasItem.CLIP_CHILDREN_AND_DRAW
	_face.add_child(_art)
	button.add_child(_face)
	var mark := Control.new()
	mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mark.draw.connect(_draw_mark.bind(mark))
	button.add_child(mark)
	add_child(button)
	if String(what.get("amount", "")) != "":
		var amount := FullscreenCard.shadowed(FullscreenCard.text(String(what["amount"]), 34, Color("ffe2a4"), 700), 0.8)
		amount.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		add_child(amount)
	set_process(not ScoutMotionGate.prefers_reduced_motion())


func fit(side: float) -> void:
	_side = side
	button.custom_minimum_size = Vector2.ONE * side
	_face.add_theme_stylebox_override("panel", FlowKit.box(_tones()[1].lerp(_tones()[2], 0.55), edge(), int(side * 0.5), 0))
	_face.position = Vector2.ZERO
	_face.size = Vector2.ONE * side
	# Not a container's child: a drawing keeps clear of the rim, a still fills the disc.
	var pad := 0.0 if _fills else side * 0.15
	_art.position = Vector2.ONE * pad
	_art.size = Vector2.ONE * (side - pad * 2.0)
	button.queue_redraw()


func _process(_delta: float) -> void:
	button.queue_redraw()


## The rays and glow, under the face.
func _draw_disc() -> void:
	var centre := Vector2.ONE * _side * 0.5
	var tone := edge()
	var turn := 0.0 if not is_processing() else Time.get_ticks_msec() / 1000.0 / TURN_S * TAU
	var reach := _side * 0.5 + 34.0
	for i in RAYS:
		var at := turn + TAU * i / RAYS
		var near := _side * 0.48
		var points := PackedVector2Array([centre + Vector2.from_angle(at - 0.05) * near, centre + Vector2.from_angle(at - 0.06) * reach, centre + Vector2.from_angle(at + 0.06) * reach, centre + Vector2.from_angle(at + 0.05) * near])
		button.draw_polygon(points, PackedColorArray([Color(tone, 0.4), Color(tone, 0.0), Color(tone, 0.0), Color(tone, 0.4)]))
	for ring in 6:
		button.draw_circle(centre, _side * 0.5 + 3.0 * (ring + 1), Color(tone, 0.09 if open else 0.05))


## The rim over the picture, and the "i".
func _draw_mark(mark: Control) -> void:
	var centre := Vector2.ONE * _side * 0.5
	mark.draw_arc(centre, _side * 0.5 - 1.5, 0.0, TAU, 96, edge(), 3.0, true)
	var at := Vector2.ONE * _side * 0.86
	mark.draw_circle(at, 13.0, Color("120c06"))
	mark.draw_arc(at, 12.0, 0.0, TAU, 32, edge(), 1.5, true)
	mark.draw_string(FlowKit.spectral_700, at + Vector2(-8, 5), "i", HORIZONTAL_ALIGNMENT_CENTER, 16, 15, edge())
