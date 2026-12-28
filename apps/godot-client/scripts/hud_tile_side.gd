class_name HudTileSide
extends PanelContainer
## The tile panel's Build ▸ / Aether ▸ sidebar (#hud-v2-build, .v2t-right
## .hud-v2-build-side): docked right under the top-right column on a desktop
## (top 128, right 16, 420 wide, bottom 212), a full-height sheet under the
## bar on a phone. Build: head "Build (x, y)" ✕, the category tabs and the
## shared build list (BuildCatalog.rows_for_tile), the picked row's Place bar
## (.hud-v2-build-place); Aether: the tile's ability rows. Placing goes back
## through the tile's own action ids, so queueing and frontier garrisons work
## as from the bar.

signal action(id: String)
signal closed

const K := preload("res://scripts/hud_screen_town_kit.gd")

## Our ability row ids -> the web's ability icon (client-ability-icons.ts, icons/abilities/).
const ABILITY_ICONS := {
	"aether_purge": "aether-purge", "aether_emp": "aether-emp", "aether_bridge": "aether-bridge",
	"aether_wall": "aether-wall", "make_mountain": "create-mountain", "remove_mountain": "remove-mountain",
	"survey": "survey-sweep", "siphon": "siphon", "reveal_empire": "reveal-empire",
	"reveal_empire_stats": "reveal-empire-stats", "city_overclock": "city-overclock",
	"stormfront": "stormfront", "aegis_lock": "aegis-lock", "astral_dock_launch": "launch-satellite",
}

var mode := ""
var index := -1
var session: LiveSession
var phone := false
var category := ""
var picked := ""
var _aether: Array = []
var _column := VBoxContainer.new()
var _scroll: ScrollContainer
var _list := VBoxContainer.new()


func _init() -> void:
	visible = false
	mouse_filter = Control.MOUSE_FILTER_STOP
	_column.add_theme_constant_override("separation", 0)
	add_child(_column)


## Opens (or refreshes) the sidebar; mode "" closes it.
func open(next_mode: String, at: int, live: LiveSession, aether_rows: Array) -> void:
	if next_mode != mode or at != index:
		picked = ""
		category = ""
	mode = next_mode
	index = at
	session = live
	_aether = aether_rows
	visible = mode != "" and index >= 0 and session != null
	if visible:
		_fill()


func close() -> void:
	if visible:
		open("", -1, session, [])
		closed.emit()


func place(view: Vector2, compact: bool, top_inset: float) -> void:
	if compact != phone:
		phone = compact
		if visible:
			_fill()
	var style := K.style(Color(0.059, 0.051, 0.039, 0.95), HudKit.EDGE, [1, 1, 1, 1], true)
	if phone:
		style.set_border_width_all(0)
		style.border_width_top = 1
		style.corner_radius_top_left = 14
		style.corner_radius_top_right = 14
		position = Vector2(0, top_inset + 56.0)
		size = Vector2(view.x, view.y - position.y)
	else:
		position = Vector2(view.x - 16.0 - 420.0, 128.0)
		size = Vector2(420.0, maxf(view.y - 128.0 - 212.0, 200.0))
	add_theme_stylebox_override("panel", style)


func _fill() -> void:
	for child in _column.get_children():
		_column.remove_child(child)
		child.queue_free()
	var rows: Array = BuildCatalog.rows_for_tile(session, index) if mode == "build" else _aether
	_column.add_child(_head("Build" if mode == "build" else "Aether"))
	if mode == "build":
		var tabs := BuildCatalog.categories(rows)
		if tabs.filter(func(t: Dictionary) -> bool: return t["id"] == category).is_empty():
			category = BuildCatalog.default_category(rows)
		if not tabs.is_empty():
			_column.add_child(_tabs(tabs))
		rows = rows.filter(func(r: Dictionary) -> bool: return r["category"] == category)
	_list = VBoxContainer.new()
	_list.add_theme_constant_override("separation", 0)
	_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if rows.is_empty():
		_list.add_child(K.pad(K.spectral("Nothing to build here", 13, HudKit.MUTED), [12, 18, 12, 18]))
	for row: Dictionary in rows:
		_list.add_child(_row(row))
	_scroll = K.scroller(_list)
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_column.add_child(_scroll)
	var chosen: Array = rows.filter(func(r: Dictionary) -> bool: return r["id"] == picked)
	if mode == "build" and not chosen.is_empty() and not chosen[0]["disabled"]:
		_column.add_child(_place_bar(chosen[0]))


## .v2t-build-head: "Build" in gold, "(x, y)", ✕.
func _head(word: String) -> Control:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	var title := K.cinzel(word, 18, HudKit.GOLD, 1.44)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	var at := K.mono("(%d, %d)" % [index % session.world.width, index / session.world.width], 12, HudKit.MUTED)
	at.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(at)
	var shots := AetherShots.left_text(session, index) if mode == "aether" else ""
	if shots != "":
		var count := K.mono(shots, 12, HudKit.MUTED)
		count.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.add_child(count)
	var x := K.label_button("✕", HudKit.body_font, 14, HudKit.TAN, HudKit.WELL, HudKit.GILT, HudKit.GOLD)
	x.custom_minimum_size = Vector2(44, 44) if phone else Vector2(32, 32)
	x.pressed.connect(close)
	row.add_child(x)
	return K.pad(row, [8, 12, 6, 12] if phone else [14, 18, 10, 18])


## .v2t-tabs: "Military · 1" buttons, the open one gold.
func _tabs(tabs: Array) -> Control:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 4)
	flow.add_theme_constant_override("v_separation", 4)
	for tab: Dictionary in tabs:
		var on: bool = tab["id"] == category
		var node := K.label_button("%s · %d" % [tab["label"], tab["count"]], HudKit.mono_font, 11, HudKit.GOLD_HI if on else HudKit.TAN, Color("2a2216") if on else HudKit.WELL, HudKit.GOLD if on else HudKit.LINE, HudKit.GOLD)
		for state: String in ["normal", "hover", "pressed"]:
			var box: StyleBoxFlat = node.get_theme_stylebox(state)
			box.content_margin_left = 12
			box.content_margin_right = 12
		node.custom_minimum_size = Vector2(0, 36 if phone else 30)
		var id := String(tab["id"])
		node.pressed.connect(func() -> void:
			category = id
			picked = ""
			_fill())
		flow.add_child(node)
	var under := K.panel(Color.TRANSPARENT, HudKit.LINE, [0, 0, 1, 0])
	under.add_child(K.pad(flow, [0, 12, 8, 12] if phone else [0, 18, 10, 18]))
	return under


## .v2t-build: icon, name, description, cost (or why not); a locked one links its research.
func _row(row: Dictionary) -> Control:
	var locked := String(row.get("tech_id", "")) != ""
	var on: bool = row["id"] == picked
	var node := K.button(K.ROW_ON if on else Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var fill: Color = K.ROW_ON if on else (Color("1a1610") if state == "hover" else Color.TRANSPARENT)
		node.add_theme_stylebox_override(state, K.style(fill, HudKit.GOLD if on else Color.TRANSPARENT, [0, 0, 1, 3]))
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 12)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var art_path := String(row.get("art", ""))
	var ability := _ability_icon(String(row["id"])) if mode == "aether" else null
	if ability != null:
		# .hud-v2-aether-ico: a 30px icon in the 48px well.
		var well := K.panel(K.ICO_FILL, HudKit.GILT, [1, 1, 1, 1])
		well.mouse_filter = Control.MOUSE_FILTER_IGNORE
		well.custom_minimum_size = Vector2(48, 48)
		well.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		well.add_child(ability)
		line.add_child(well)
	elif art_path != "":
		var side := 40 if phone else 48
		var ico := K.panel(K.ICO_FILL, HudKit.GILT, [1, 1, 1, 1])
		ico.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ico.custom_minimum_size = Vector2(side, side)
		ico.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		var art := TextureRect.new()
		art.texture = K.art(art_path, row.get("crop", Rect2(0, 0, 1, 1)), side - 4)
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		art.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ico.add_child(K.pad(art, [2, 2, 2, 2]))
		if locked:
			ico.modulate = Color(0.75, 0.75, 0.75, 0.5)
		line.add_child(ico)
	var text := VBoxContainer.new()
	text.add_theme_constant_override("separation", 2)
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var name := String(row["label"]).trim_prefix("Build ") if mode == "build" else String(row["label"])
	text.add_child(K.cinzel(name, 14, HudKit.TEXT, 0.56))
	var detail := String(row.get("detail", "")) if mode == "build" else ""
	if detail != "":
		text.add_child(K.spectral(detail, 13, HudKit.TAN, true))
	if not locked:
		var off := bool(row.get("disabled", false))
		var cost_text := String(row.get("reason", "")) if off else String(row.get("cost", row.get("detail", "")))
		var cost := K.mono(cost_text, 11, HudKit.TAN)
		cost.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		cost.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		text.add_child(cost)
	line.add_child(text)
	if locked:
		text.modulate.a = 0.5
	elif row.get("disabled", false):
		node.modulate.a = 0.6
	var wrap := K.pad(line, [8, 18, 8, 18] if not phone else [6, 12, 6, 12])
	node.add_child(wrap)
	wrap.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	wrap.minimum_size_changed.connect(func() -> void: node.custom_minimum_size.y = wrap.get_combined_minimum_size().y)
	node.custom_minimum_size.y = wrap.get_combined_minimum_size().y
	var id := String(row["id"])
	K.on_tap(node, func() -> void: _tap(row, id))
	if not locked:
		return node
	var item := VBoxContainer.new()
	item.add_theme_constant_override("separation", 0)
	item.add_child(node)
	var link := K.label_button("%s →" % row["reason"], HudKit.mono_font, 11, HudKit.GOLD, Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	link.alignment = HORIZONTAL_ALIGNMENT_LEFT
	link.custom_minimum_size.y = 32 if phone else 22
	for state: String in ["normal", "hover", "pressed"]:
		var box: StyleBoxFlat = link.get_theme_stylebox(state)
		box.content_margin_left = 64 if phone else 78
		box.content_margin_bottom = 8
	link.pressed.connect(func() -> void: _open_tech(String(row["tech_id"])))
	item.add_child(link)
	return item


func _ability_icon(id: String) -> TextureRect:
	var key := id.trim_prefix("arm:")
	if key.begins_with("retort_recast"):
		return HudKit.icon("abilities/retort-transmutation.svg", 30)
	return HudKit.icon("abilities/%s.svg" % ABILITY_ICONS[key], 30) if ABILITY_ICONS.has(key) else null


func _tap(row: Dictionary, id: String) -> void:
	if mode == "aether":
		if not row.get("disabled", false):
			action.emit(id)
		return
	picked = "" if picked == id else id
	_fill()


## .hud-v2-build-place: "Place", or a button per buildable tier.
func _place_bar(row: Dictionary) -> Control:
	var bar := K.panel(K.PLACE_FILL, HudKit.LINE, [1, 0, 0, 0])
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 8)
	if row.has("tiers"):
		for tier: Dictionary in row["tiers"]:
			if tier["disabled"]:
				continue
			var pick := _primary(String(tier["label"]))
			pick.tooltip_text = "%s · %s" % [tier.get("stat", ""), tier.get("cost", "")]
			var variant := String(tier["variant"])
			pick.pressed.connect(func() -> void: _send("build:" + variant))
			line.add_child(pick)
	else:
		if String(row.get("cost", "")) != "":
			var cost := K.mono(String(row["cost"]), 12, HudKit.TAN)
			cost.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			line.add_child(cost)
		var press := _primary("Place")
		var structure := String(row.get("structure", ""))
		press.pressed.connect(func() -> void: _send("build:" + structure if structure != "" else String(row["id"])))
		line.add_child(press)
	bar.add_child(K.pad(line, [10, 18, 14, 18]))
	return bar


func _send(id: String) -> void:
	action.emit(id)
	close()


func _primary(words: String) -> Button:
	var node := K.label_button(words, HudKit.title_font, 13, Color("120f0b"), HudKit.GOLD, HudKit.GOLD, HudKit.GOLD_HI)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size = Vector2(0, 44)
	return node


## A locked row's "Requires … →": the Manifest, open on that research (as the Town screen does).
func _open_tech(tech_id: String) -> void:
	var game: Variant = FlowGame.current.get("game") if FlowGame.current != null else null
	var screens: Variant = game.get("screens") if game is Object else null
	if not (screens is HudScreens):
		return
	screens.open("Manifest")
	var manifest: Variant = screens._made.get("Manifest")
	if manifest != null:
		manifest.set("_selected", tech_id)
		screens.refresh()


## Hooks the sidebar to the HUD's tile panel: its toggles open it, its rows'
## actions go through the tile panel's, and either ✕ closes it.
func wire(hud: Node, tile: HudTile) -> void:
	hud._root.add_child(self)
	hud.blockers.append(self)
	tile.side.connect(func(next: String, rows: Array) -> void:
		var parent := hud.get_parent()
		var at: int = parent.get("selected") if parent != null and "selected" in parent else -1
		open(next, at, hud._session(), rows)
		hud._layout())
	action.connect(func(id: String) -> void: tile.action.emit(id))
	closed.connect(tile.side_closed)
	tile.closed.connect(func() -> void: open("", -1, session, []))
	# Test only: --tile-side=build|aether opens the sidebar once a tile shows (snapshots).
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--tile-side="):
			var want := arg.trim_prefix("--tile-side=")
			tile.visibility_changed.connect(func() -> void:
				if tile.visible and tile._open == "":
					tile._open = want
					tile._fill.call_deferred())


## Placed with the HUD's layout; hidden with the tile panel, and over a
## desktop it takes the top-right column's place (body.hud-v2-building .hud-v2-right).
func follow(hud: Node, view: Vector2, compact: bool, hidden: bool, top_inset: float) -> void:
	if hidden and visible:
		open("", -1, session, [])
	place(view, compact, top_inset)
	if visible and not compact:
		hud._right_column.visible = false
