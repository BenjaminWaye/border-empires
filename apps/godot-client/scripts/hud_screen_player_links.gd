class_name HudScreenPlayerLinks
extends RefCounted
## The ways into another House's profile (data-hud-v2-profile and
## data-player-name-id in the web client): the deal header's name and
## "Profile ▸", the Ranks standings rows and path leaders. Also the dotted
## underline the web draws under a link or help term (text-decoration:
## underline dotted).

const SOFT := Color(0.784, 0.722, 0.604)  # --v2-soft


## A dotted rule under `label`'s text, `offset` px below its baseline area.
static func dotted(label: Label, tint: Color, offset := 2.0) -> void:
	label.draw.connect(func() -> void:
		var font := label.get_theme_font("font")
		var size := label.get_theme_font_size("font_size")
		var width := minf(font.get_string_size(label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x, label.size.x)
		var y := label.size.y * 0.5 + size * 0.5 + offset
		var x := 0.0
		while x < width:
			label.draw_line(Vector2(x, y), Vector2(minf(x + 1.5, width), y), tint, 1.0)
			x += 3.0)
	label.queue_redraw()


## Makes `node` a press target that opens `id`'s profile.
static func link(screens: HudScreens, node: Control, id: String) -> void:
	node.mouse_filter = Control.MOUSE_FILTER_STOP
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.gui_input.connect(func(event: InputEvent) -> void:
		var tapped: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
		if tapped:
			node.accept_event()
			HudScreenPlayer.show.call_deferred(screens, id))


## The deal header (dealSkeletonHtml): the name with a dotted underline that
## turns gold on hover, and a ghost "Profile ▸" at the row's end (hidden on a phone).
static func deal_nav(s: HudScreenBase, who: Label, nav: Container, id: String) -> void:
	dotted(who, Color(1, 1, 1, 0.35), 4.0)
	who.tooltip_text = "View %s's profile" % s.player_name(id)
	link(s.host, who, id)
	who.mouse_entered.connect(func() -> void: who.add_theme_color_override("font_color", HudKit.GOLD_HI))
	who.mouse_exited.connect(func() -> void: who.add_theme_color_override("font_color", HudKit.TEXT))
	if s.host.is_phone():
		return
	var button := HudKit.plain_button(HudKit.WELL, HudKit.LINE, HudKit.GOLD, 10)
	button.text = "Profile ▸"
	button.add_theme_font_override("font", HudKit.title_font)
	button.add_theme_font_size_override("font_size", 11)
	HudKit.track(button, 0.66)
	for key: String in ["font_color", "font_pressed_color"]:
		button.add_theme_color_override(key, SOFT)
	button.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	button.custom_minimum_size = Vector2(0, 30)
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	button.pressed.connect(func() -> void: HudScreenPlayer.show(s.host, id))
	# margin-left: auto: a spacer that takes the rest of the row pushes it to the end.
	var push := Control.new()
	push.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	push.mouse_filter = Control.MOUSE_FILTER_IGNORE
	nav.add_child(push)
	nav.add_child(button)


## A Ranks standings row (.v2r-stand, data-hud-v2-profile): the whole row opens it.
static func stand(s: HudScreenBase, row: Control, id: String) -> void:
	if id != "":
		link(s.host, row, id)


## The crests on a Ranks victory track (data-hud-v2-profile on each pin): a
## press on one opens that House's profile, the frontmost when they overlap.
static func pins(s: HudScreenBase, track: HudScreenRanksTrack) -> void:
	track.mouse_filter = Control.MOUSE_FILTER_PASS
	var hit := func(at: Vector2) -> String:
		var found := ""
		var best := -1
		for pin: Dictionary in track.pins:
			if track._rect_of(pin).has_point(at) and 10 - absi(pin["lane"]) > best:
				best = 10 - absi(pin["lane"])
				found = String(pin.get("id", ""))
		return found
	track.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseMotion:
			track.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND if hit.call(event.position) != "" else Control.CURSOR_ARROW
			return
		var tapped: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
		var id: String = hit.call(event.position) if tapped else ""
		if id != "":
			track.accept_event()
			HudScreenPlayer.show.call_deferred(s.host, id))
