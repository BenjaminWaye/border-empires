class_name UnlockCelebrationCard
extends FullscreenCard
## The unlock celebration (client-unlock-celebration.ts and .css): a small
## centred card with a gold seal (★ for an achievement, the charge's emblem
## in a rounded square), the eyebrow, the name, one line and "Nice". It
## scales in with a burst of 12 rays, glows twice, closes itself after 6 s (a charge 15 s),
## and any tap (or Esc) closes it.

const AUTO_DISMISS_MS := 6000
const CHARGE_AUTO_DISMISS_MS := 15000
const RAYS := 12

var celebration := {}
var _icon: Panel
var _rays: Control
var _glow_ring: CardShadow


static func make(entry: Dictionary) -> UnlockCelebrationCard:
	var card := UnlockCelebrationCard.new()
	card.celebration = entry
	return card


func _build() -> void:
	max_width = 386.0  # 340 px content-box, plus padding and border
	enter = false  # ucScaleIn and ucFade, below
	modal.add_theme_stylebox_override("panel", modal_box(Color(230 / 255.0, 178 / 255.0, 106 / 255.0, 0.42)))
	use_shadows(card_shadows(0.22))
	modal.clip_children = CanvasItem.CLIP_CHILDREN_DISABLED  # the rays reach past the seal
	modal.mouse_filter = Control.MOUSE_FILTER_STOP
	modal.gui_input.connect(func(event: InputEvent) -> void:
		if _tap(event):
			dismiss())
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 6)
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	_icon = Panel.new()
	_icon.custom_minimum_size = Vector2(76, 76)
	_icon.add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	_icon.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var charge: bool = celebration.get("kind") == "charge"
	_icon.draw.connect(_draw_seal.bind(charge))
	# ucGlow: box-shadow 0 0 28px 8px rgba(243,198,109,.55) at its height.
	_glow_ring = CardShadow.make(Color(243 / 255.0, 198 / 255.0, 109 / 255.0, 0.0), 28, 8, Vector2.ZERO, 14.0 if charge else 38.0)
	_glow_ring.show_behind_parent = true
	_icon.add_child(_glow_ring)
	var emblem: Variant = FullscreenCardArt.EMBLEMS.get(String(celebration.get("emblem", "")))
	if charge and emblem is String:
		var art := TextureRect.new()
		art.texture = svg_texture(emblem, 4.0)
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		art.position = Vector2(15, 15)
		art.size = Vector2(46, 46)
		art.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_icon.add_child(art)
	elif not charge:
		var star := Label.new()
		star.text = "★"
		var symbols := SystemFont.new()
		symbols.font_names = PackedStringArray(["Apple Symbols", "Segoe UI Symbol", "DejaVu Sans", "sans-serif"])
		star.add_theme_font_override("font", symbols)
		star.add_theme_font_size_override("font_size", 38)
		star.add_theme_color_override("font_color", Color("ffd68f"))
		star.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		star.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		star.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		star.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_icon.add_child(star)
	stack.add_child(_icon)
	var eyebrow := text(String(celebration.get("eyebrow", "")), 11, EYEBROW, 800, 0.18, true)
	eyebrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(FlowKit.pad(eyebrow, 0, 8, 0, 0))
	var title := FlowKit.wrap(FlowKit.text(String(celebration.get("title", "")), FlowKit.cinzel, 22, INK), true)  # h2: Cinzel
	stack.add_child(title)
	var line := wrapped(String(celebration.get("line", "")), 13.5, Color(240 / 255.0, 224 / 255.0, 200 / 255.0, 0.82), 400, 1.4)
	line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(line)
	var nice := Button.new()
	nice.text = "Nice"
	nice.focus_mode = Control.FOCUS_NONE
	nice.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	nice.custom_minimum_size = Vector2(140, 0)
	nice.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	nice.add_theme_font_override("font", font(800))
	nice.add_theme_font_size_override("font_size", 14)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		nice.add_theme_color_override(key, Color("2a1806"))
	nice.add_theme_stylebox_override("normal", FlowGradientBox.make(Color("f0c060"), Color("c98a2c"), Color("f3c66d"), 12, 20, 10))
	var hover := FlowGradientBox.make(Color("f6cd76"), Color("d6983a"), Color("f3c66d"), 12, 20, 10)
	nice.add_theme_stylebox_override("hover", hover)
	nice.add_theme_stylebox_override("pressed", hover)
	nice.pressed.connect(press(dismiss))
	stack.add_child(FlowKit.pad(nice, 0, 12, 0, 0))
	column.add_child(padded(stack, 22, 28, 22, 20))
	_rays = Control.new()
	_rays.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rays.draw.connect(_draw_rays)
	frame.add_child(_rays)  # .uc-burst sits in the card: it scales and fades with it
	frame.scale = Vector2(0.6, 0.6)
	frame.modulate.a = 0.0
	backdrop.modulate.a = 0.0


## .uc-icon: a 2 px #f3c66d ring on a radial #6b4318 → #2a1806, glowing.
func _draw_seal(charge: bool) -> void:
	var size := _icon.size
	var centre := size * 0.5
	var steps := 18
	for i in steps:
		var t := 1.0 - float(i) / steps
		var color := Color("2a1806").lerp(Color("6b4318"), 1.0 - t)
		if charge:
			_icon.draw_style_box(FlowKit.box(color, Color.TRANSPARENT, int(14 * t + 1), 0), Rect2(centre - size * 0.5 * t + Vector2(0, -size.y * 0.1 * (1.0 - t)), size * t))
		else:
			_icon.draw_circle(centre + Vector2(0, -7.6 * (1.0 - t)), 38.0 * t, color)
	if charge:
		_icon.draw_style_box(FlowKit.box(Color.TRANSPARENT, Color("f3c66d"), 14, 2), Rect2(Vector2.ZERO, size))
	else:
		_icon.draw_arc(centre, 37.0, 0.0, TAU, 64, Color("f3c66d"), 2.0, true)


## ucGlow: 1.8 s ease-in-out, twice, from 0.4 s: 0 → 1 at the half → 0.
func _glow(age: float) -> float:
	var t := (age - 400.0) / 1800.0
	if t <= 0.0 or t >= 2.0:
		return 0.0
	var half := fmod(t, 1.0) * 2.0
	return CardEase.ease_in_out(half if half < 1.0 else 2.0 - half)


## ucRay, 1.1 s ease-out after 0.2 s: 12 rays, 4 × 44 px, 26–70 px out from
## a point 64 px down the card's middle, stretching from nothing to 1.4 ×
## about that point; opacity 0 → 1 by 35 %, → 0 at the end. Each fades from
## clear at its outer end to rgba(255,214,120,.95) at its inner end.
func _draw_rays() -> void:
	var age := entrance_age()
	if age <= 200.0 or age >= 1300.0:
		return
	var t := CardEase.ease_out((age - 200.0) / 1100.0)
	var opacity := t / 0.35 if t < 0.35 else 1.0 - (t - 0.35) / 0.65
	var centre := Vector2(modal.size.x * 0.5, 64.0)
	for i in RAYS:
		var angle := deg_to_rad(i * 30.0)
		var along := Vector2(sin(angle), -cos(angle))
		var near := centre + along * 26.0 * 1.4 * t
		var far := centre + along * 70.0 * 1.4 * t
		_rays.draw_polyline_colors(PackedVector2Array([far, near]), PackedColorArray([Color(1, 224 / 255.0, 150 / 255.0, 0), Color(1, 214 / 255.0, 120 / 255.0, 0.95 * opacity)]), 4.0, true)


func _process(delta: float) -> void:
	super._process(delta)
	var age := entrance_age()
	# ucScaleIn: 0.55 s cubic-bezier(0.16, 1.3, 0.3, 1), scale .6 and clear to rest.
	var p := CardEase.bezier(age / 550.0, 0.16, 1.3, 0.3, 1.0)
	frame.scale = Vector2.ONE * lerpf(0.6, 1.0, p)
	frame.modulate.a = clampf(p, 0.0, 1.0)
	# ucFade: 0.25 s ease-out on the dim (and its blur).
	backdrop.modulate.a = CardEase.ease_out(age / 250.0)
	_rays.position = Vector2.ZERO
	_rays.size = modal.size
	_rays.queue_redraw()
	var glow := _glow(age)
	_glow_ring.tint = Color(243 / 255.0, 198 / 255.0, 109 / 255.0, 0.55 * glow)
	_glow_ring.blur = 28.0 * glow
	_glow_ring.spread = 8.0 * glow
	_glow_ring.fit(Rect2(Vector2.ZERO, _icon.size))
	if age >= (CHARGE_AUTO_DISMISS_MS if celebration.get("kind") == "charge" else AUTO_DISMISS_MS):
		dismiss()
