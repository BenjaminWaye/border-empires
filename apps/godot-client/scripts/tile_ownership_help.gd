class_name TileOwnershipHelp
extends RefCounted
## The tile panel subtitle's ownership help (ownershipHelpSubtitleHtml,
## client-tile-ownership-help-style.css): "Unclaimed" / "Your frontier" /
## "Your garrisoned land" / "Last seen unclaimed" drawn with a dotted
## underline; a tap folds open the three ownership states under it, the
## tile's own first and in gold.

const BRASS := Color(1.0, 0.82, 0.4, 0.4)       # --sp-brass-700 fallback
const CURRENT := Color(1.0, 0.82, 0.4)          # --sp-brass-300 #ffd166
const BODY := Color(0.847, 0.894, 0.949, 0.78)  # --sp-parchment-muted


## Hooks `sub` (the ownership words) to fold `box` open; call once.
static func attach(sub: Label, box: PanelContainer) -> void:
	box.visible = false
	var edge := StyleBoxFlat.new()
	edge.bg_color = Color.TRANSPARENT
	edge.border_color = BRASS
	edge.border_width_left = 2
	edge.content_margin_left = 10
	edge.content_margin_right = 8
	edge.content_margin_top = 6
	edge.content_margin_bottom = 6
	box.add_theme_stylebox_override("panel", edge)
	sub.set_meta("help", [])
	sub.draw.connect(func() -> void:
		if (sub.get_meta("help") as Array).is_empty():
			return
		var font := sub.get_theme_font("font")
		var size := sub.get_theme_font_size("font_size")
		var width := minf(font.get_string_size(sub.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x, sub.size.x)
		var y := (sub.size.y + font.get_height(size)) * 0.5 + 1.0  # text-underline-offset: 3px under the baseline
		var x := 0.0
		while x < width:
			sub.draw_line(Vector2(x, y), Vector2(minf(x + 1.5, width), y), sub.get_theme_color("font_color"), 1.0)
			x += 3.0)
	sub.gui_input.connect(func(event: InputEvent) -> void:
		var tapped: bool = (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)
		if tapped and not (sub.get_meta("help") as Array).is_empty():
			sub.accept_event()
			box.visible = not box.visible)


## The next tile's help ([{name, text, current}], TileTitle.ownership_help);
## the fold closes when the tile's kind of help changes.
static func paint(sub: Label, box: PanelContainer, help: Array) -> void:
	var before: Array = sub.get_meta("help")
	var same := not before.is_empty() and not help.is_empty() and String(before[0]["name"]) == String(help[0]["name"])
	sub.set_meta("help", help)
	sub.mouse_filter = Control.MOUSE_FILTER_STOP if not help.is_empty() else Control.MOUSE_FILTER_IGNORE
	sub.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND if not help.is_empty() else Control.CURSOR_ARROW
	sub.queue_redraw()
	if not same:
		box.visible = false
	for child in box.get_children():
		box.remove_child(child)
		child.queue_free()
	if help.is_empty():
		box.visible = false
		return
	var column := HudKit.column(4)
	for entry: Dictionary in help:
		var line := RichTextLabel.new()
		line.bbcode_enabled = true
		line.fit_content = true
		line.scroll_active = false
		line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_theme_font_override("normal_font", HudKit.body_regular_font)
		line.add_theme_font_override("bold_font", HudKit.body_font)
		line.add_theme_font_size_override("normal_font_size", 12)
		line.add_theme_font_size_override("bold_font_size", 12)
		line.add_theme_color_override("default_color", CURRENT if bool(entry.get("current", false)) else BODY)
		line.text = "[b]%s.[/b] %s" % [String(entry["name"]), String(entry["text"])]
		column.add_child(line)
	box.add_child(column)
