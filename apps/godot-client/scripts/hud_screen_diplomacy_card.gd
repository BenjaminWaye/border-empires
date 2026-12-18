class_name HudScreenDiplomacyCard
extends RefCounted
## The Diplomacy list's panels and empire cards, measured from the web client
## (client-hud-v2-screens.css .v2d-grid-wrap, .v2d-grid, .v2d-emp;
## client-house-threads.css .v2h-dot).

const PANEL_FILL := Color(0.059, 0.051, 0.039, 0.94)
const TINTS := {"ally": HudKit.GREEN, "truce": HudKit.AMBER, "war": HudKit.RED}


## A bordered section (.v2d-reqs, .v2d-grid-wrap) with its heading; returns the
## column its rows go in. (A phone's web panel overhangs the body by 2px a
## side; the frame clips its body, so here it stays inside.)
static func wrap(body: Control, heading: String, phone: bool) -> VBoxContainer:
	var panel := PanelContainer.new()
	var style := HudKit.box(PANEL_FILL, HudKit.EDGE, 0)
	style.content_margin_left = 13 if phone else 19
	style.content_margin_right = 13 if phone else 19
	style.content_margin_top = 11 if phone else 15
	style.content_margin_bottom = 11 if phone else 15
	panel.add_theme_stylebox_override("panel", style)
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var column := HudKit.column(0)
	var head := HudKit.label(heading, HudScreenChronicle.tight(HudKit.title_font, 13, 1.35, 2), 13, HudKit.GOLD)
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var under := MarginContainer.new()
	under.add_theme_constant_override("margin_bottom", 8)
	under.mouse_filter = Control.MOUSE_FILTER_IGNORE
	under.add_child(head)
	column.add_child(under)
	panel.add_child(column)
	body.add_child(panel)
	return column


## Width inside a panel that spans `body_width`.
static func inner_width(body_width: float, phone: bool) -> float:
	return body_width - 26.0 if phone else body_width - 38.0


## .v2d-grid: as many equal columns as fit at 150 wide (104 on a phone).
static func grid(width: float, phone: bool) -> GridContainer:
	var gap := 8 if phone else 10
	var node := GridContainer.new()
	node.columns = maxi(1, int(floor((width + gap) / ((104.0 if phone else 150.0) + gap))))
	node.add_theme_constant_override("h_separation", gap)
	node.add_theme_constant_override("v_separation", gap)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.resized.connect(_fit.bind(node, phone))
	return node


## Re-measures the tracks once the grid has its real width (the frame's own
## width estimate leaves room for a scrollbar the web overlays).
static func _fit(node: GridContainer, phone: bool) -> void:
	var gap := 8.0 if phone else 10.0
	var columns := maxi(1, int(floor((node.size.x + gap) / ((104.0 if phone else 150.0) + gap))))
	var wide := floorf((node.size.x - (columns - 1) * gap) / columns * 10.0) / 10.0
	if columns != node.columns:
		node.columns = columns
	for child: Control in node.get_children():
		if absf(child.custom_minimum_size.x - wide) >= 0.1:
			child.custom_minimum_size.x = wide


## .v2s-empty / .v2d-not-met-how: a centred muted line.
static func line(text: String, size: int, pad_top: int, pad_bottom: int) -> Control:
	var label := HudKit.label(text, HudScreenChronicle.tight(HudKit.body_regular_font, size, 1.52), size, HudKit.MUTED)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pad := MarginContainer.new()
	pad.add_theme_constant_override("margin_top", pad_top)
	pad.add_theme_constant_override("margin_bottom", pad_bottom)
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pad.add_child(label)
	return pad


## .v2d-crest-lg: 56 square, the crest drawn 34 across (or the initial).
static func crest(state: SocialState, id: String, named: String, color: Color, dashed: bool) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(color, Color(HudKit.TEXT, 0.55 if dashed else 1.0), 0, 10)
	style.set_border_width_all(2)
	panel.add_theme_stylebox_override("panel", style)
	panel.custom_minimum_size = Vector2(56, 56)
	panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var texture := SocialKit.crest_texture(state.crest_of(id), 34)
	if texture != null:
		var face := TextureRect.new()
		face.texture = texture
		face.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		face.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		face.custom_minimum_size = Vector2(34, 34)
		face.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		face.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		face.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(face)
	else:
		var initial := named.strip_edges().left(1).to_upper() if named.strip_edges() != "" else "?"
		var letter := HudKit.label(initial, HudKit.title_font, 24, Color.html(SocialKit.CREST_INK))
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		letter.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(letter)
	return panel


static func _centred(text: String, font: Font, size: int, color: Color) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size.x = 20
	label.add_theme_constant_override("line_spacing", 0)
	label.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


## One empire (.v2d-emp): crest, name, stance, garrisoned tiles, marks.
## `width` is the card's own width; `tiles` < 0 leaves the count blank.
static func card(screen: HudScreenBase, state: SocialState, id: String, named: String, stance: String, kind: String, tiles: int, ending: bool, width: float, on_tap: Callable) -> Control:
	var panel := PanelContainer.new()
	var styles := {}
	for lit: bool in [false, true]:
		var style := HudKit.box(HudKit.WELL, HudKit.GOLD if lit else (HudKit.RED if ending else HudKit.LINE), 0)
		style.content_margin_left = 9
		style.content_margin_right = 9
		style.content_margin_top = 15
		style.content_margin_bottom = 15
		styles[lit] = style
	panel.add_theme_stylebox_override("panel", styles[false])
	# auto-fill tracks keep their width even when a row is short.
	panel.custom_minimum_size.x = width
	panel.size_flags_horizontal = Control.SIZE_FILL
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	panel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", styles[true]))
	panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", styles[false]))
	# Clicks pass on to the scroll area, so a drag still scrolls.
	var pressed_at := [Vector2.INF]
	panel.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				pressed_at[0] = event.global_position
			elif pressed_at[0].distance_to(event.global_position) < 10.0:
				pressed_at[0] = Vector2.INF
				on_tap.call())
	var column := HudKit.column(0)
	var rows: Array[Control] = []
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	# The crest keeps its 56 square at the top of its (stretched) row.
	var top := VBoxContainer.new()
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(crest(state, id, named, screen.color_of(id), kind == "truce"))
	rows.append(top)
	# The longest word sets the size, so it shrinks to fit rather than break.
	var longest := 1
	for word: String in named.split(" ", false):
		longest = maxi(longest, word.length())
	var size := clampi(roundi((width - 18.0) / (longest * 0.8)), 10, 14)
	var name_font := HudScreenChronicle.tight(HudKit.title_font, size, 1.35)
	var title := _centred(named, name_font, size, HudKit.TEXT)
	# The browser keeps a name on one line while it fits the card's padding box.
	if name_font.get_string_size(named, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x <= width - 16.0:
		title.autowrap_mode = TextServer.AUTOWRAP_OFF
	rows.append(title)
	var tint: Color = HudKit.RED_HI if ending else TINTS.get(kind, HudKit.TAN)
	rows.append(_centred(stance.to_upper(), HudScreenChronicle.tight(HudKit.mono_font, 10, 1.48, 1), 10, tint))
	rows.append(_centred(SocialKit.tiles_label(tiles) if tiles >= 0 else "", HudScreenChronicle.tight(HudKit.mono_font, 11, 1.48), 11, HudKit.MUTED))
	var marks := HudKit.row(6)
	marks.alignment = BoxContainer.ALIGNMENT_CENTER
	marks.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var active := SocialKit.activity_text(state, id)
	if active != "":
		var dot := Panel.new()
		var round := HudKit.box(HudKit.GREEN if active == "Active today" else Color.TRANSPARENT, HudKit.GREEN, 0, 4)
		dot.add_theme_stylebox_override("panel", round)
		dot.custom_minimum_size = Vector2(8, 8)
		dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		dot.tooltip_text = active
		marks.add_child(dot)
	var unread := int(state.unread.get(id, 0))
	if unread > 0:
		marks.add_child(SocialKit.badge("99+" if unread > 99 else str(unread)))
	if marks.get_child_count() > 0:
		rows.append(marks)
	_stack(column, rows, rows.back() == marks)
	panel.add_child(column)
	return panel


## Lays the card's rows out 4 apart. A card shorter than its grid row shares
## the spare height evenly over its rows, each row's item at the row's top
## and the marks centred in theirs, as the browser's stretched grid rows do.
static func _stack(column: VBoxContainer, rows: Array[Control], centre_last: bool) -> void:
	for at in rows.size():
		column.add_child(rows[at])
		var last := at == rows.size() - 1
		if not last:
			var gap := Control.new()
			gap.custom_minimum_size.y = 4
			gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
			column.add_child(gap)
		var share := 1.0
		if centre_last and at == rows.size() - 2:
			share = 1.5
		elif centre_last and last:
			share = 0.5
		var spare := Control.new()
		spare.size_flags_vertical = Control.SIZE_EXPAND_FILL
		spare.size_flags_stretch_ratio = share
		spare.mouse_filter = Control.MOUSE_FILTER_IGNORE
		column.add_child(spare)
