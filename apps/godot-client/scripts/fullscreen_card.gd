class_name FullscreenCard
extends Control
## One full-screen card over a dimmed map (the web's #town-capture-overlay,
## #waystation-activation-overlay, .occupation-survey-overlay and
## .unlock-celebration): a backdrop, a centred modal as wide as `max_width`
## allows inside 16 px of screen edge, as tall as its content up to the
## screen. Subclasses fill `column` in `_build`. FullscreenCards queues them.

signal closed

## The dim behind every card: rgba(10, 6, 1, 0.72).
const DIM := Color(10 / 255.0, 6 / 255.0, 1 / 255.0, 0.72)
## The cards' palette (client-town-capture.ts styles).
const INK := Color("fbf3e6")
const BODY := Color(240 / 255.0, 224 / 255.0, 200 / 255.0, 0.86)
const EYEBROW := Color(1.0, 214 / 255.0, 148 / 255.0, 0.92)
const META := Color(1.0, 232 / 255.0, 197 / 255.0, 0.86)
const POSITIVE := Color("a9e8a0")
const EDGE := Color(230 / 255.0, 178 / 255.0, 106 / 255.0, 0.32)
## Taps in a card's first moments were meant for what was under it
## (FULLSCREEN_CARD_ARRIVAL_GUARD_MS).
const ARRIVAL_GUARD_MS := 400

static var _svgs := {}

var max_width := 420.0
## Screen padding round the card.
var pad := 16.0
var backdrop := ColorRect.new()
## backdrop-filter: blur(4px), under the dim.
var blur := CardShadow.backdrop_blur(4.0)
## The modal with its box-shadows and ✕: what the entrance animation moves.
var frame := Control.new()
var shadows: Array[CardShadow] = []
var modal := PanelContainer.new()
var column := VBoxContainer.new()
## What a click on the dim does; the celebration closes on any tap.
var dim_closes := true
## townCaptureEnter / waystationActivationEnter: 0.4 s, scale .9 and 14 px
## up to rest, fading in. Off for cards with their own (or none).
var enter := true
var _enter_from := -1
var _shown_at := 0
var _done := false
var _close: Button
var _frames := 0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	blur.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(blur)
	backdrop.color = DIM
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	backdrop.gui_input.connect(func(event: InputEvent) -> void:
		if dim_closes and _tap(event):
			dismiss())
	add_child(backdrop)
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(frame)
	use_shadows(card_shadows(0.14))
	modal.add_theme_stylebox_override("panel", modal_box())
	modal.mouse_filter = Control.MOUSE_FILTER_STOP
	modal.clip_children = CanvasItem.CLIP_CHILDREN_AND_DRAW  # overflow: hidden on the 20 px corners
	frame.add_child(modal)
	column.add_theme_constant_override("separation", 0)
	modal.add_child(column)
	_shown_at = Time.get_ticks_msec()
	_build()


## box-shadow: 0 28px 80px rgba(0,0,0,.5), 0 0 60px rgba(214,150,68,<glow>).
static func card_shadows(glow: float, radius := 20.0) -> Array[CardShadow]:
	return [CardShadow.make(Color(0, 0, 0, 0.5), 80, 0, Vector2(0, 28), radius), CardShadow.make(Color(214 / 255.0, 150 / 255.0, 68 / 255.0, glow), 60, 0, Vector2.ZERO, radius)]


## Replaces the modal's box-shadows (drawn under it, first at the bottom).
func use_shadows(list: Array[CardShadow]) -> void:
	for old in shadows:
		old.queue_free()
	shadows = list
	for i in list.size():
		frame.add_child(list[i])
		frame.move_child(list[i], i)


## linear-gradient(180deg, rgba(24,17,10,.98), rgba(14,10,6,.98)), a 1 px
## rgba(230,178,106,.32) edge, radius 20.
func modal_box(edge := EDGE) -> FlowGradientBox:
	var style := FlowGradientBox.make(Color(24 / 255.0, 17 / 255.0, 10 / 255.0, 0.98), Color(14 / 255.0, 10 / 255.0, 6 / 255.0, 0.98), edge, 20)
	for side: int in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
		style.set_content_margin(side, 1)
	return style


## Subclasses add their parts to `column`.
func _build() -> void:
	pass


func phone() -> bool:
	return get_viewport_rect().size.x <= 520.0


func _process(_delta: float) -> void:
	# Wrapped lines settle their height once they have the card's width: the
	# first frames are laid out unseen.
	_frames += 1
	modulate.a = 1.0 if _frames > 3 else 0.0
	if _frames == 4:
		_enter_from = Time.get_ticks_msec()
	var view := get_viewport_rect().size
	var width := minf(max_width, view.x - pad * 2.0)
	column.custom_minimum_size.x = width - 2.0
	var height := minf(column.get_combined_minimum_size().y + 2.0, view.y - pad * 2.0)
	modal.size = Vector2(width, height)
	modal.position = Vector2.ZERO
	frame.size = modal.size
	frame.pivot_offset = modal.size * 0.5
	var rest := ((view - modal.size) * 0.5).floor()
	frame.position = rest
	for shadow in shadows:
		shadow.fit(Rect2(Vector2.ZERO, modal.size))
	if _close != null:
		_close.position = Vector2(modal.size.x - 42, 12)
	(blur.material as ShaderMaterial).set_shader_parameter("fade", backdrop.modulate.a)
	if enter:
		var p := CardEase.bezier(entrance_age() / 400.0, 0.16, 1.0, 0.3, 1.0)
		frame.modulate.a = p
		frame.scale = Vector2.ONE * lerpf(0.9, 1.0, p)
		frame.position = rest + Vector2(0, 14.0 * (1.0 - p))


## Milliseconds since the card first showed (its layout settled), for the
## entrance animations; 0 until then.
func entrance_age() -> float:
	return 0.0 if _enter_from < 0 else float(Time.get_ticks_msec() - _enter_from)


## A press inside the arrival guard is dropped (dropsArrivalTap).
func guarded() -> bool:
	return Time.get_ticks_msec() - _shown_at < ARRIVAL_GUARD_MS


func _tap(event: InputEvent) -> bool:
	return event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and not guarded()


func dismiss() -> void:
	if _done:
		return
	_done = true
	_on_dismiss()
	closed.emit()
	queue_free()


## Hook for what closing does (survey clues read, etc.).
func _on_dismiss() -> void:
	pass


func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		dismiss()


# ---- parts ------------------------------------------------------------------

static func font(weight: int) -> Font:
	return FlowKit.spectral_700 if weight >= 700 else (FlowKit.spectral_600 if weight >= 600 else FlowKit.spectral)


## A label in the card's Spectral; `em` is CSS letter-spacing.
static func text(content: String, size: float, color: Color, weight := 400, em := 0.0, upper := false) -> Label:
	var node := FlowKit.text(content, font(weight), int(round(size)), color, em, upper)
	return node


static func wrapped(content: String, size: float, color: Color, weight := 400, line_height := 1.5) -> Label:
	var node := FlowKit.wrap(text(content, size, color, weight))
	node.add_theme_constant_override("line_spacing", int(round(size * (line_height - 1.55))))  # Spectral sets ~1.55em by itself
	return node


## text-shadow: 0 2px <blur> rgba(0,0,0,a).
static func shadowed(node: Label, alpha: float) -> Label:
	node.add_theme_color_override("font_shadow_color", Color(0, 0, 0, alpha))
	node.add_theme_constant_override("shadow_offset_x", 0)
	node.add_theme_constant_override("shadow_offset_y", 2)
	node.add_theme_constant_override("shadow_outline_size", 4)
	return node


## An inline SVG drawn once at 2x into a texture.
static func svg_texture(svg: String, scale := 2.0) -> Texture2D:
	var key := "%d@%.1f" % [svg.hash(), scale]
	if not _svgs.has(key):
		var image := Image.new()
		image.load_svg_from_string(svg, scale)
		_svgs[key] = ImageTexture.create_from_image(image)
	return _svgs[key]


## The hero strip: the art covering it (preserveAspectRatio slice), a fade
## to the card from 40 % down, the eyebrow at top left.
static func hero(svg: String, height: float, eyebrow: String) -> Control:
	var strip := Control.new()
	strip.custom_minimum_size.y = height
	strip.clip_contents = true
	strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var art := TextureRect.new()
	art.texture = svg_texture(svg)
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	strip.add_child(art)
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 0.4, 1.0])
	ramp.colors = PackedColorArray([Color(20 / 255.0, 13 / 255.0, 6 / 255.0, 0), Color(20 / 255.0, 13 / 255.0, 6 / 255.0, 0), Color(15 / 255.0, 10 / 255.0, 5 / 255.0, 0.92)])
	var fade_texture := GradientTexture2D.new()
	fade_texture.gradient = ramp
	fade_texture.fill_to = Vector2(0, 1)
	fade_texture.width = 4
	fade_texture.height = 64
	var fade := TextureRect.new()
	fade.texture = fade_texture
	fade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	fade.stretch_mode = TextureRect.STRETCH_SCALE
	fade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	strip.add_child(fade)
	var kicker := shadowed(text(eyebrow, 11, EYEBROW, 800, 0.18, true), 0.6)
	kicker.position = Vector2(20, 16 - 3)
	strip.add_child(kicker)
	return strip


## A line pinned `bottom` px above the hero's foot, `left` in.
static func pin_bottom(strip: Control, node: Control, bottom: float, left := 20.0, right := 20.0) -> void:
	node.anchor_top = 1.0
	node.anchor_bottom = 1.0
	node.anchor_right = 1.0
	node.offset_left = left
	node.offset_right = -right
	node.grow_vertical = Control.GROW_DIRECTION_BEGIN
	node.offset_bottom = -bottom + 3
	node.offset_top = node.offset_bottom
	strip.add_child(node)


## The round ✕ at top 12, right 12: 30 px, rgba(255,224,180,.4) edge on
## rgba(20,13,6,.56).
func add_close() -> Button:
	var button := Button.new()
	button.text = "✕"
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_override("font", FlowKit.spectral_700)
	button.add_theme_font_size_override("font_size", 13)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(key, INK)
	var rest := FlowKit.box(Color(20 / 255.0, 13 / 255.0, 6 / 255.0, 0.56), Color(1.0, 224 / 255.0, 180 / 255.0, 0.4), 15)
	var hover := FlowKit.box(Color(30 / 255.0, 20 / 255.0, 10 / 255.0, 0.78), Color(1.0, 224 / 255.0, 180 / 255.0, 0.4), 15)
	button.add_theme_stylebox_override("normal", rest)
	button.add_theme_stylebox_override("hover", hover)
	button.add_theme_stylebox_override("pressed", hover)
	button.custom_minimum_size = Vector2(30, 30)
	button.size = Vector2(30, 30)
	button.pressed.connect(press(dismiss))
	frame.add_child(button)  # over the modal, placed with it in _process
	_close = button
	return button


## A button handler behind the arrival guard.
func press(action: Callable) -> Callable:
	return func() -> void:
		if not guarded():
			action.call()


## Padding round a part, as CSS padding.
static func padded(child: Control, left: float, top: float, right: float, bottom: float) -> MarginContainer:
	return FlowKit.pad(child, int(left), int(top), int(right), int(bottom))
