class_name OrdersBattleStrike
extends Control
## The card every player gets when a Sovereign Siege Engine fires
## (SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT), as the web client draws it:
## client-sovereign-siege-engine-strike-announcement.ts (markup, inline
## styles and the inline SVG art, copied below) and
## client-sovereign-siege-engine-strike-network.ts (the chronicle line, the
## once-per-strike rule, "Jump to Target").

const TIERS := {"METROPOLIS": "Monumental City", "GREAT_CITY": "Great City", "SETTLEMENT": "Settlement", "TOWN": "Town"}
const INK := Color("fbe6e0")
const ART := """<svg viewBox="0 0 520 168" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wesSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#160b08"/>
      <stop offset="55%" stop-color="#3a1408"/>
      <stop offset="100%" stop-color="#7a2a12"/>
    </linearGradient>
    <radialGradient id="wesBlast" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffcf9e"/>
      <stop offset="45%" stop-color="#ff5533" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#ff5533" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="0" y="0" width="520" height="168" fill="url(#wesSky)"/>
  <circle cx="360" cy="70" r="90" fill="url(#wesBlast)"/>
  <circle cx="360" cy="70" r="16" fill="#ffe3c2" opacity="0.9"/>
  <g stroke="#4a2213" stroke-width="4" opacity="0.6">
    <path d="M330 30 Q340 8 320 -6" />
    <path d="M300 40 Q296 14 278 4" />
    <path d="M400 46 Q412 20 434 12" />
  </g>
  <path d="M0 118 Q120 100 260 114 T520 104 V168 H0 Z" fill="#150b06" opacity="0.92"/>
  <g fill="#0e0704">
    <rect x="24" y="108" width="34" height="32" transform="rotate(-4 41 124)"/>
    <rect x="66" y="118" width="26" height="22" transform="rotate(3 79 129)"/>
    <polygon points="114,140 152,140 148,96 130,84 108,100"/>
    <rect x="154" y="116" width="22" height="24" transform="rotate(-6 165 128)"/>
    <polygon points="205,140 236,140 228,74 214,66 198,96"/>
    <rect x="238" y="112" width="30" height="28" transform="rotate(5 253 126)"/>
    <polygon points="296,140 330,140 322,92 306,80 292,104"/>
    <rect x="330" y="120" width="22" height="20" transform="rotate(-3 341 130)"/>
    <rect x="360" y="110" width="28" height="30" transform="rotate(4 374 125)"/>
  </g>
  <g stroke="#0a0503" stroke-width="3" fill="none" opacity="0.85">
    <path d="M30 108 V84"/>
    <path d="M340 120 V98"/>
  </g>
  <g fill="#3a2013" opacity="0.55">
    <path d="M132 90 Q124 60 138 34" stroke="#4a2a18" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M216 68 Q206 36 222 8" stroke="#4a2a18" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M308 84 Q300 54 314 26" stroke="#4a2a18" stroke-width="6" fill="none" stroke-linecap="round"/>
  </g>
  <path d="M0 150 Q140 132 260 146 T520 136 V168 H0 Z" fill="#0a0503"/>
</svg>"""

var orders: Orders
var session: LiveSession
var _seen := {}
var _modal := PanelContainer.new()
var _target := -1
var _heavy: Font
var _semi: Font
var _art: Texture2D


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	visible = false
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_heavy = _font(800)
	_semi = _font(600)
	var image := Image.new()
	if image.load_svg_from_string(ART, 2.0) == OK:
		_art = ImageTexture.create_from_image(image)
	hub.hud.blockers.append(self)
	get_viewport().size_changed.connect(_layout)


## The web's system-ui face at a CSS weight.
static func sans(weight: int) -> Font:
	var font := SystemFont.new()
	font.font_names = PackedStringArray(["Helvetica Neue", "Segoe UI", "Roboto", "Arial", "sans-serif"])
	if weight <= 400:
		return font
	# macOS hands back the regular cut whatever the weight: thicken it.
	var heavy := FontVariation.new()
	heavy.base_font = font
	heavy.variation_embolden = (weight - 400) / 500.0
	return heavy


func _font(weight: int) -> Font:
	return sans(weight)


static func _grouped(value: int) -> String:
	var digits := str(absi(value))
	var out := ""
	while digits.length() > 3:
		out = "," + digits.right(3) + out
		digits = digits.left(digits.length() - 3)
	return ("-" if value < 0 else "") + digits + out


func announce(body: Dictionary) -> void:
	var id := String(body.get("strikeId", ""))
	if id == "" or _seen.has(id):
		return
	_seen[id] = true
	var x := int(body.get("targetX", -1))
	var y := int(body.get("targetY", -1))
	var caster := String(body.get("casterName", ""))
	var owner := String(body.get("targetOwnerName", ""))
	caster = caster if caster != "" else "Unknown Empire"
	owner = owner if owner != "" else "Unknown Empire"
	var town := String(body.get("townName", ""))
	var tier_id := String(body.get("populationTier", "TOWN"))
	var tier := String(TIERS.get(tier_id, "City"))
	var lost := float(body.get("populationLost", 0))
	_target = orders.world.index_of(x, y) if orders.world.in_bounds(x, y) else -1
	session._note("%s struck %s's %s with the Sovereign Siege Engine — %s lives lost." % [caster, owner, town if town != "" else "city", _grouped(int(lost))], "combat", _target)
	_show(town if town != "" else tier, "%s · (%d, %d)" % [tier, x, y], caster, owner, _grouped(int(round(lost))))


func _gui_input(event: InputEvent) -> void:
	# A click on the backdrop closes the card.
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		dismiss()
		accept_event()


func _unhandled_input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		dismiss()
		get_viewport().set_input_as_handled()


func dismiss() -> void:
	visible = false


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.024, 0.012, 0.008, 0.78))


func _layout() -> void:
	if not visible:
		return
	var view := get_viewport_rect().size
	_modal.size = Vector2(minf(520.0, view.x - 32.0), 0)
	_modal.reset_size()
	_modal.size.x = minf(520.0, view.x - 32.0)
	_modal.position = ((view - _modal.size) * 0.5).round()


func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func _show(name: String, meta: String, caster: String, owner: String, lives: String) -> void:
	if _modal.get_parent() != null:
		remove_child(_modal)
		_modal.queue_free()
		_modal = PanelContainer.new()
	var view := get_viewport_rect().size
	var narrow := view.x <= 520.0
	var width := minf(520.0, view.x - 32.0)
	var frame := HudKit.box(Color(0.061, 0.035, 0.02, 0.98), Color(1.0, 0.333, 0.2, 0.32), 0, 20)
	_modal.add_theme_stylebox_override("panel", frame)
	_modal.clip_children = CanvasItem.CLIP_CHILDREN_AND_DRAW
	_modal.mouse_filter = Control.MOUSE_FILTER_STOP
	var column := HudKit.column(0)
	_modal.add_child(column)
	var hero := Control.new()
	hero.custom_minimum_size = Vector2(width, 140.0 if narrow else 168.0)
	hero.clip_contents = true
	column.add_child(hero)
	var art := TextureRect.new()
	art.texture = _art
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hero.add_child(art)
	var fade := TextureRect.new()
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.4, 1.0])
	ramp.colors = PackedColorArray([Color(0.082, 0.039, 0.024, 0.0), Color(0.039, 0.024, 0.016, 0.92)])
	var shade := GradientTexture2D.new()
	shade.gradient = ramp
	shade.fill_from = Vector2(0, 0)
	shade.fill_to = Vector2(0, 1)
	shade.width = 4
	shade.height = 64
	fade.texture = shade
	fade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	fade.stretch_mode = TextureRect.STRETCH_SCALE
	fade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hero.add_child(fade)
	var eyebrow := _label("SOVEREIGN SIEGE ENGINE STRIKE", _heavy, 11, Color(1.0, 0.62, 0.51, 0.92))
	HudKit.track(eyebrow, 1.98)
	eyebrow.position = Vector2(20, 16)
	hero.add_child(eyebrow)
	var title_size := 20 if narrow else 24
	var title := _label(name, _heavy, title_size, INK)
	title.clip_text = true
	title.size = Vector2(width - 40.0, title_size * 1.1)
	title.position = Vector2(20, hero.custom_minimum_size.y - 30.0 - title_size * 1.1)
	hero.add_child(title)
	var where := _label(meta, _semi, 12, Color(1.0, 0.84, 0.773, 0.86))
	where.position = Vector2(20, hero.custom_minimum_size.y - 12.0 - 16.0)
	hero.add_child(where)
	var close := Button.new()
	close.text = "✕"
	close.focus_mode = Control.FOCUS_NONE
	close.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	close.tooltip_text = "Close"
	close.add_theme_font_override("font", _heavy)
	close.add_theme_font_size_override("font_size", 13)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		close.add_theme_color_override(state, INK)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		close.add_theme_stylebox_override(state, HudKit.box(Color(0.137, 0.063, 0.039, 0.78) if state in ["hover", "pressed"] else Color(0.082, 0.039, 0.024, 0.56), Color(1.0, 0.62, 0.51, 0.4), 0, 15))
	close.size = Vector2(30, 30)
	close.position = Vector2(width - 12.0 - 30.0, 12)
	close.pressed.connect(dismiss)
	hero.add_child(close)
	var pad := MarginContainer.new()
	pad.add_theme_constant_override("margin_left", 22)
	pad.add_theme_constant_override("margin_right", 22)
	pad.add_theme_constant_override("margin_top", 18)
	pad.add_theme_constant_override("margin_bottom", 22)
	column.add_child(pad)
	var body := HudKit.column(14)
	pad.add_child(body)
	var line := RichTextLabel.new()
	line.bbcode_enabled = true
	line.fit_content = true
	line.scroll_active = false
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_theme_font_override("normal_font", _font(400))
	line.add_theme_font_override("bold_font", _heavy)
	line.add_theme_font_size_override("normal_font_size", 14)
	line.add_theme_font_size_override("bold_font_size", 14)
	line.add_theme_color_override("default_color", Color(0.941, 0.824, 0.784, 0.86))
	line.text = "[color=#ff9e82][b]%s[/b][/color] unleashed the Sovereign Siege Engine on [color=#ff9e82][b]%s[/b][/color]'s city" % [caster.replace("[", "[lb]"), owner.replace("[", "[lb]")]
	body.add_child(line)
	var stat := PanelContainer.new()
	var well := HudKit.box(Color(1.0, 0.333, 0.2, 0.08), Color(1.0, 0.333, 0.2, 0.24), 10, 12)
	well.content_margin_left = 12
	well.content_margin_right = 12
	stat.add_theme_stylebox_override("panel", well)
	var figures := HudKit.column(4)
	var caption := _label("LIVES LOST", _font(700), 10, Color(1.0, 0.745, 0.667, 0.72))
	HudKit.track(caption, 0.63)
	figures.add_child(caption)
	figures.add_child(_label(lives, _heavy, 17 if narrow else 20, Color("ffb199")))
	stat.add_child(figures)
	body.add_child(stat)
	var jump := Button.new()
	jump.text = "Jump to Target"
	jump.focus_mode = Control.FOCUS_NONE
	jump.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	jump.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	jump.add_theme_font_override("font", _heavy)
	jump.add_theme_font_size_override("font_size", 13)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		jump.add_theme_color_override(state, Color("ffe0d4"))
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var face := HudKit.box(Color(0.855, 0.314, 0.216, 0.29 if state in ["hover", "pressed"] else 0.2), Color(1.0, 0.62, 0.51, 0.5), 10, 12)
		face.content_margin_left = 18
		face.content_margin_right = 18
		jump.add_theme_stylebox_override(state, face)
	jump.pressed.connect(func() -> void:
		orders.alerts.go_to(_target)
		dismiss())
	body.add_child(jump)
	add_child(_modal)
	visible = true
	get_parent().move_child(self, -1)
	queue_redraw()
	_layout.call_deferred()
