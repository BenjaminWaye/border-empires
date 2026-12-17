class_name OrdersRefinerySheet
extends Node
## "Change field" / "Choose field" on a refinery: the web's refinery choice
## sheet (client-refineries/refinery-choice-sheet.ts, refinery-choice-sheet.css,
## the tier sheet rows of client-structure-tier-sheet.css) listing the fields
## the refinery's town could take (refinery-field-options.ts, on the shared
## rules of packages/shared/src/refineries/, via BuildCatalogRefinery.options, the one
## rule set shared with the Town build screen): eligible first, then taken, then
## unlinked, nearest first. A pick sends ASSIGN_REFINERY_FIELD; with exactly
## one eligible field that is not the current one it is sent at once
## (openRefineryChangeFieldPicker). Docked at the bottom, no backdrop.

const K := preload("res://scripts/orders_select_kit.gd")
const ROW_EDGE := Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.35)
const ROW_FILL := Color(0, 0, 0, 0.25)
const DETAIL := Color("c9b98f")
const REASON := Color("e9a08a")

var orders: Orders
var session: LiveSession
var world: WorldData
var _card := K.card()
var _body := HudKit.column(12)
var _refinery := -1
var _options: Array = []


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	_card.visible = false
	_card.z_index = 60
	_card.add_child(_body)
	hub.hud.add_child(_card)
	hub.hud.blockers.append(_card)
	_card.get_viewport().size_changed.connect(_place)


func close() -> void:
	_card.visible = false


## Opens the picker for the refinery on `tile` (or sends at once).
func open(tile: int) -> void:
	_refinery = tile
	var built: Variant = session.tile(tile).get("economicStructure")
	if not (built is Dictionary):
		return
	var type := String(built.get("type", ""))
	var wanted := String(OrdersTargeting.REFINERY_FIELDS.get(type, ""))
	var town := _town_for(tile, built)
	if wanted == "" or town < 0:
		orders.hud.toast("No town for this refinery")
		return
	var current := ""
	var assigned: Variant = built.get("refineryField")
	if assigned is Dictionary:
		var held := BldyRefineryView.new(session).rules.field_at(int(assigned.get("x", 0)), int(assigned.get("y", 0)), wanted)
		current = String(held.get("id", "")) if not held.is_empty() else ""
	_options = BuildCatalogRefinery.new(BuildCatalogState.new(session)).options(type, town, tile)
	var eligible := _options.filter(func(option: Dictionary) -> bool: return option["status"] == "eligible")
	if eligible.size() == 1 and eligible[0]["id"] != current:
		_assign(eligible[0])
		return
	var name: String = orders.game.actions.structure_name(type)
	var town_state := session.tile(town)
	var town_name := String(town_state.get("townName", "Town at %s" % orders.state.at(town)))
	var subtitle := "%s: choose the field it processes" % town_name
	if current == "":
		subtitle = "It has no field to process. Choose one."
	elif built.get("refineryStatus") is Dictionary and not bool(built["refineryStatus"].get("linked", true)):
		subtitle = "The link to its field is broken. Choose a linked field."
	_paint("Change field: %s" % name, subtitle, current)


func _assign(option: Dictionary) -> void:
	var anchor: int = option["anchor"]
	session.tile_command("ASSIGN_REFINERY_FIELD", _refinery, {"fieldX": anchor % world.width, "fieldY": anchor / world.width})


## The town the refinery serves: its supportAnchor, a town on the tile, else
## our nearest town within reach.
func _town_for(tile: int, built: Dictionary) -> int:
	var anchor: Variant = built.get("supportAnchor")
	if anchor is Dictionary:
		return world.index_of(int(anchor.get("x", 0)), int(anchor.get("y", 0)))
	var best := -1
	var best_distance := BuildCatalogRefinery.REACH + 1
	for town: int in session.own_towns:
		var distance := orders.state.march_distance(town, tile)
		if distance < best_distance:
			best = town
			best_distance = distance
	return best


func _slots(n: int) -> String:
	return "+%d slot%s" % [n, "" if n == 1 else "s"]


func _paint(title: String, subtitle: String, current: String) -> void:
	K.clear(_body)
	var head := HudKit.row(8)
	var heading := K.title(title)
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(heading)
	var shut := Button.new()
	shut.text = "✕"
	shut.flat = true
	shut.focus_mode = Control.FOCUS_NONE
	shut.custom_minimum_size = Vector2(44, 44)
	shut.add_theme_color_override("font_color", K.SOFT)
	shut.add_theme_color_override("font_hover_color", K.GOLD_HI)
	shut.pressed.connect(close)
	head.add_child(shut)
	_body.add_child(head)
	_body.add_child(K.subtitle(subtitle))
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var view := _card.get_viewport_rect().size
	scroll.custom_minimum_size.y = minf(_options.size() * 76.0, maxf(minf(view.y - 32.0, maxf(view.y * 0.48, 320.0)) - 150.0, 96.0))
	var list := HudKit.column(8)
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(list)
	for option: Dictionary in _options:
		list.add_child(_row(option, option["id"] == current))
	_body.add_child(scroll)
	var actions := HudKit.row(8)
	var cancel := K.cancel_button()
	cancel.pressed.connect(close)
	actions.add_child(cancel)
	_body.add_child(actions)
	_card.visible = true
	_place.call_deferred()
	get_tree().create_timer(0.05).timeout.connect(_place)


## .tier-sheet-option: label and slot gain, the field's facts, then why not.
func _row(option: Dictionary, current: bool) -> PanelContainer:
	var disabled: bool = option["status"] != "eligible"
	var row := PanelContainer.new()
	row.modulate.a = 0.6 if disabled else 1.0
	var look := HudKit.box(ROW_FILL, ROW_EDGE, 10, 4)
	var hover := HudKit.box(Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.12), K.GOLD, 10, 4)
	for box: StyleBoxFlat in [look, hover]:
		box.content_margin_left = 10
		box.content_margin_right = 10
		box.content_margin_top = 8
		box.content_margin_bottom = 8
	row.add_theme_stylebox_override("panel", look)
	var column := HudKit.column(3)
	var top := HudKit.row(8)
	var label := HudKit.label("%s at %s" % ["Current field" if current else "Field", orders.state.at(option["anchor"])], HudKit.title_font, 14, K.BRASS_100)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(label)
	var gain: int = option["gain"]
	var full: int = option["full"]
	top.add_child(HudKit.label("%s now · %s garrisoned" % [_slots(gain), _slots(full)] if full > gain else _slots(gain), HudKit.body_font, 12, K.PARCHMENT))
	column.add_child(top)
	column.add_child(K.wrapped("%d tile%s · %d garrisoned · +%d per garrisoned tile · %d land tiles from the town" % [option["count"], "" if option["count"] == 1 else "s", option["garrisoned"], option["per_tile"], option["distance"]], HudKit.body_font, 12, DETAIL))
	if disabled and option["reason"] != "":
		column.add_child(K.wrapped(option["reason"], HudKit.body_font, 12, REASON))
	row.add_child(column)
	if disabled:
		return row
	row.mouse_entered.connect(func() -> void: row.add_theme_stylebox_override("panel", hover))
	row.mouse_exited.connect(func() -> void: row.add_theme_stylebox_override("panel", look))
	row.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			close()
			_assign(option))
	return row


## .refinery-sheet-dock: centred at the bottom, 380 wide, 16 from the edges;
## at most half the screen (never under 320), only the list scrolls.
func _place() -> void:
	if not _card.visible:
		return
	var view := _card.get_viewport_rect().size
	var width := minf(380.0, view.x - 32.0)
	_card.size = Vector2(width, 0)
	_card.reset_size()
	_card.size.x = width
	_card.position = Vector2((view.x - width) * 0.5, view.y - _card.size.y - 16.0)
