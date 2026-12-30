class_name HudScreenTownBuild
extends RefCounted
## The Town screen's Build panel (client-hud-v2-build-list.ts and the town
## screen's .v2t-right rules): head, category tabs, the rows from
## BuildCatalog.rows_for_town, locked rows with their "Requires … →" link to
## the Manifest, the coin-short / Farm Plot pointers under greyed rows
## (HudScreenTownPointers), the selected tile's work and Built-here cards
## (HudScreenTownWork) and the docked Place bar for the picked row. Locked
## rows draw their icon and text through GREY (filter: grayscale(1)).

const K := preload("res://scripts/hud_screen_town_kit.gd")
const LOCKED_ALPHA := 0.5
const OFF_ALPHA := 0.6
## CSS filter: grayscale(1) (the luminance weights of the filter spec).
const GREY_SHADER := "shader_type canvas_item;\nvoid fragment() {\n\tvec4 c = texture(TEXTURE, UV) * COLOR;\n\tCOLOR = vec4(vec3(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))), c.a);\n}\n"
static var _grey: ShaderMaterial

const PICKED_ROW := "PickedRow"  # the picked row's node name (HudScreenTown._scroll_to_pick)
var screen: HudScreenTown
var session: LiveSession
var index := -1
var phone := false
var rows: Array = []
var pointers: HudScreenTownPointers


## disabledNote (client-hud-v2-build-list.ts): a row short of a slot says its price too.
static func off_note(row: Dictionary) -> String:
	var reason := String(row["reason"])
	return "%s · %s" % [reason, row["cost"]] if reason.begins_with("Need ") and reason.contains(" free ") and reason.contains(" slot") and String(row.get("cost", "")) != "" else reason


func _init(owner: HudScreenTown, at: int, compact: bool, list: Array) -> void:
	screen = owner
	session = owner.session
	index = at
	phone = compact
	rows = list
	pointers = HudScreenTownPointers.new(session, owner.focus)


## [head + tabs, list, place bar or null].
func build() -> Array:
	var tabs := BuildCatalog.categories(rows)
	var category := screen.category
	if tabs.filter(func(t: Dictionary) -> bool: return t["id"] == category).is_empty():
		category = BuildCatalog.default_category(rows)
		screen.category = category
	var top := VBoxContainer.new()
	top.add_theme_constant_override("separation", 0)
	var lead := HudScreenTownWork.new(screen, screen.focus, phone).build()
	top.add_child(_head("In progress" if lead[0] != null else ("On this tile" if lead[1] != null else "Build")))
	for part: Variant in lead:
		if part != null:
			top.add_child(part)
	if (lead[0] != null or lead[1] != null) and not rows.is_empty():
		top.add_child(K.pad(K.cinzel("Build", 12, HudKit.GOLD, 1.44), [12 if lead[0] != null else 2, 18, 6, 18] if not phone else [8, 12, 4, 12]))
	if not tabs.is_empty():
		top.add_child(_tabs(tabs, category))
	var list := VBoxContainer.new()
	list.add_theme_constant_override("separation", 0)
	var shown := rows.filter(func(r: Dictionary) -> bool: return r["category"] == category)
	if rows.is_empty():
		list.add_child(K.pad(K.spectral("Nothing to build %s" % ("on this tile" if screen.focus != index else "here"), 13, HudKit.MUTED), [12, 18, 12, 18]))
	for row: Dictionary in shown:
		list.add_child(_row(row))
	var picked := _picked()
	return [top, list, _place(picked) if not picked.is_empty() and not picked["disabled"] else null]


func _picked() -> Dictionary:
	for row: Dictionary in rows:
		if row["id"] == screen.picked and row["category"] == screen.category:
			return row
	return {}


func _head(words: String) -> Control:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	var title := K.cinzel(words, 18, HudKit.GOLD, 1.44)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	var town: Dictionary = session.tiles.get(index, {}).get("town", {})
	var xy := Vector2i(index % session.world.width, index / session.world.width)
	var support := screen.focus != index
	var at := Vector2i(screen.focus % session.world.width, screen.focus / session.world.width)
	var focus := K.mono("(%d, %d)" % [at.x, at.y] if support else "%s (%d, %d)" % [town.get("name", "Town"), xy.x, xy.y], 12, HudKit.GOLD_HI if support else HudKit.MUTED)
	focus.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(focus)
	return K.pad(row, [8, 12, 6, 12] if phone else [14, 18, 10, 18])


func _tabs(tabs: Array, category: String) -> Control:
	var flow: Container
	if phone:
		var line := HBoxContainer.new()
		line.add_theme_constant_override("separation", 4)
		flow = line
	else:
		var wrap := HFlowContainer.new()
		wrap.add_theme_constant_override("h_separation", 4)
		wrap.add_theme_constant_override("v_separation", 4)
		flow = wrap
	for tab: Dictionary in tabs:
		var on: bool = tab["id"] == category
		var node := K.label_button("%s · %d" % [tab["label"], tab["count"]], HudKit.mono_font, 11, HudKit.GOLD_HI if on else HudKit.TAN, Color("2a2216") if on else HudKit.WELL, HudKit.GOLD if on else HudKit.LINE, HudKit.GOLD)
		for state: String in ["normal", "hover", "pressed"]:
			var box: StyleBoxFlat = node.get_theme_stylebox(state)
			box.content_margin_left = 12
			box.content_margin_right = 12
		node.custom_minimum_size = Vector2(0, 36 if phone else 30)
		node.pressed.connect(screen.pick_category.bind(String(tab["id"])))
		flow.add_child(node)
	var holder: Control = flow
	if phone:
		var scroll := ScrollContainer.new()
		scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
		scroll.custom_minimum_size = Vector2(0, 36)
		scroll.add_child(flow)
		holder = scroll
	var under := K.panel(Color.TRANSPARENT, HudKit.LINE, [0, 0, 1, 0])
	under.add_child(K.pad(holder, [0, 12, 8, 12] if phone else [0, 18, 10, 18]))
	return under


func _row(row: Dictionary) -> Control:
	var locked := String(row.get("tech_id", "")) != ""
	var on: bool = row["id"] == screen.picked
	var item := VBoxContainer.new()
	if on:
		item.name = PICKED_ROW
	item.add_theme_constant_override("separation", 0)
	var fill := K.ROW_ON if on else Color.TRANSPARENT
	var node := K.button(fill, Color.TRANSPARENT, Color.TRANSPARENT)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var box := K.style(fill if state != "hover" or on else Color("1c1810"), HudKit.GOLD if on else Color.TRANSPARENT, [0, 0, 0, 3])
		node.add_theme_stylebox_override(state, box)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 12)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ico_side := 40 if phone else 50
	var ico := K.panel(K.ICO_FILL, HudKit.GILT, [1, 1, 1, 1])
	ico.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ico.custom_minimum_size = Vector2(ico_side, ico_side)
	ico.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var art := TextureRect.new()
	art.texture = K.art(String(row.get("art", "")), row.get("crop", Rect2(0, 0, 1, 1)), ico_side - 6)
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ico.add_child(K.pad(art, [2, 2, 2, 2]))
	line.add_child(ico)
	var text := VBoxContainer.new()
	text.add_theme_constant_override("separation", 2)
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	text.add_child(K.cinzel(String(row["label"]), 14, HudKit.TEXT, 0.56))
	if String(row["detail"]) != "":
		text.add_child(K.spectral(String(row["detail"]), 13, HudKit.TAN, true))
	if not locked:
		var cost := K.mono(off_note(row) if row["disabled"] else String(row["cost"]), 11, HudKit.TAN)
		cost.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		cost.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		text.add_child(cost)
	line.add_child(text)
	if locked:
		ico.modulate.a = LOCKED_ALPHA
		text.modulate.a = LOCKED_ALPHA
		_greyed(ico)
		_greyed(text)
	elif row["disabled"]:
		node.modulate.a = OFF_ALPHA
	var wrap := K.pad(line, ([6, 12, 2, 12] if locked else [6, 12, 6, 12]) if phone else ([8, 18, 2, 18] if locked else [8, 18, 8, 18]))
	node.add_child(wrap)
	wrap.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	wrap.minimum_size_changed.connect(func() -> void: node.custom_minimum_size.y = maxf(56 if phone else 0, wrap.get_combined_minimum_size().y))
	node.custom_minimum_size.y = maxf(56 if phone else 0, wrap.get_combined_minimum_size().y)
	K.on_tap(node, screen.pick_row.bind(String(row["id"])))
	node.action_mode = BaseButton.ACTION_MODE_BUTTON_RELEASE
	item.add_child(node)
	if locked:
		var link := _pointer("%s →" % row["reason"], screen.open_tech.bind(String(row["tech_id"])))
		link.tooltip_text = "Open in the Manifest"
		item.add_child(link)
	else:
		var short := pointers.coin_short(row)
		var farm := pointers.farm_plot(row) if short.is_empty() else {}
		if not short.is_empty():
			item.add_child(_pointer("%s →" % short["text"], screen.open_town.bind(int(short["town"]), "")))
		elif not farm.is_empty():
			item.add_child(_pointer("%s →" % farm["text"], screen.open_town.bind(int(farm["town"]), HudScreenTownPointers.FARM_PLOT_ACTION)))
		else:
			var supplier := pointers.slot_supplier(row)
			if not supplier.is_empty():
				item.add_child(_pointer("%s →" % supplier["text"], screen.open_town.bind(int(supplier["town"]), String(supplier["action"]))))
			var manifest := pointers.slot_manifest(row)
			if not manifest.is_empty():
				item.add_child(_pointer("%s →" % manifest["text"], screen.open_tech.bind(String(manifest["tech"]))))
	var rule := ColorRect.new()
	rule.color = K.ROW_RULE
	rule.custom_minimum_size = Vector2(0, 1)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	item.add_child(rule)
	return item


## The docked Place bar: the picked building's name, then Place ("Place
## another" after one, "Build on (x, y)" on a selected support tile); Fortify
## and Siege open their tier picker from it.
func _place(row: Dictionary) -> Control:
	var bar := K.panel(K.PLACE_FILL, HudKit.GILT, [1, 0, 0, 0])
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 12)
	var name := K.cinzel(String(row["label"]), 14, HudKit.GOLD_HI, 0.84)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	# .v2t-place-cost: the row with the price may have scrolled away behind this bar.
	var named := HudKit.column(2)
	named.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	named.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	named.add_child(name)
	if String(row.get("cost", "")) != "":
		named.add_child(K.mono(String(row["cost"]), 12, HudKit.TAN))
	line.add_child(named)
	var words := "Place another" if screen.placed_before else "Place"
	if screen.focus != index:
		words = "Build on (%d, %d)" % [screen.focus % session.world.width, screen.focus / session.world.width]
	if screen.flash != "":
		words = screen.flash
	var press := _primary(words)
	press.pressed.connect(screen.place.bind(row, ""))
	line.add_child(press)
	bar.add_child(K.pad(line, [10, 12, 10, 12] if phone else [12, 18, 12, 18]))
	return bar


## A gold link under a row (.v2t-build-tech): "Requires X →", "Short 30 · Manufactory +10 each →".
func _pointer(words: String, run: Callable) -> Button:
	var link := K.label_button(words, HudKit.mono_font, 12 if phone else 11, HudKit.GOLD, Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	link.alignment = HORIZONTAL_ALIGNMENT_LEFT
	link.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	for state: String in ["normal", "hover", "pressed"]:
		var box: StyleBoxFlat = link.get_theme_stylebox(state)
		box.content_margin_left = 64 if phone else 78
		box.content_margin_bottom = 8
	link.custom_minimum_size.y = 32 if phone else 22
	link.pressed.connect(run)
	return link


## filter: grayscale(1) on a locked row's icon and text.
func _greyed(node: CanvasItem) -> void:
	if _grey == null:
		var shader := Shader.new()
		shader.code = GREY_SHADER
		_grey = ShaderMaterial.new()
		_grey.shader = shader
	node.material = _grey
	for child in node.get_children():
		if child is CanvasItem:
			_greyed(child)


func _primary(words: String) -> Button:
	var node := K.label_button(words, HudKit.title_font, 13, Color("120f0b"), HudKit.GOLD, HudKit.GOLD, HudKit.GOLD_HI)
	for state: String in ["normal", "hover", "pressed"]:
		var box: StyleBoxFlat = node.get_theme_stylebox(state)
		box.content_margin_left = 18
		box.content_margin_right = 18
	node.custom_minimum_size = Vector2(0, 44)
	return node
