class_name OrdersRefinerySheet
extends Node
## "Change field" / "Choose field" on a refinery: the web's refinery choice
## sheet (client-refineries/refinery-choice-sheet.ts, refinery-choice-sheet.css,
## the tier sheet rows of client-structure-tier-sheet.css) listing the fields
## the refinery's town could take (refinery-field-options.ts, on the shared
## rules of packages/shared/src/refineries/): eligible first, then taken, then
## unlinked, nearest first. A pick sends ASSIGN_REFINERY_FIELD; with exactly
## one eligible field that is not the current one it is sent at once
## (openRefineryChangeFieldPicker). Docked at the bottom, no backdrop.

const K := preload("res://scripts/orders_select_kit.gd")
const REACH := 10
const SLOTS_PER_TILE := 2
const ROW_EDGE := Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.35)
const ROW_FILL := Color(0, 0, 0, 0.25)
const DETAIL := Color("c9b98f")
const REASON := Color("e9a08a")
const STEPS := [Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)]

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
		current = _field_id(world.index_of(int(assigned.get("x", 0)), int(assigned.get("y", 0))), wanted)
	_options = _field_options(tile, town, type, wanted)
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
	var best_distance := REACH + 1
	for town: int in session.own_towns:
		var distance := orders.state.march_distance(town, tile)
		if distance < best_distance:
			best = town
			best_distance = distance
	return best


func _resource(index: int) -> String:
	var given := String(session.tile(index).get("resource", ""))
	if given != "":
		return given
	var code: int = world.resource[index]
	return String(WorldData.RESOURCE_NAMES[code]).to_upper() if code < WorldData.RESOURCE_NAMES.size() else ""


func _step(index: int, step: Vector2i) -> int:
	return world.index_of(posmod(index % world.width + step.x, world.width), posmod(index / world.width + step.y, world.height))


## Land steps from the town, over our held land (`held`) or over any land.
func _reach(town: int, held: bool) -> Dictionary:
	var distances := {town: 0}
	var queue: Array = [town]
	var head := 0
	while head < queue.size():
		var index: int = queue[head]
		head += 1
		if int(distances[index]) >= REACH:
			continue
		for step: Vector2i in STEPS:
			var next := _step(index, step)
			if distances.has(next) or world.terrain[next] != WorldData.TERRAIN_LAND:
				continue
			if held:
				var state := session.tile(next)
				if String(state.get("ownerId", "")) != session.self_id or not (String(state.get("ownershipState", "")) in ["FRONTIER", "SETTLED"]):
					continue
			distances[next] = int(distances[index]) + 1
			queue.append(next)
	return distances


## refineryFieldAt: the 8-connected deposit tiles of one resource.
func _field(index: int, resource: String) -> Array:
	var found: Array = [index]
	var keys := {index: true}
	var head := 0
	while head < found.size():
		var tile: int = found[head]
		head += 1
		for step: Vector2i in STEPS:
			var next := _step(tile, step)
			if not keys.has(next) and _resource(next) == resource:
				keys[next] = true
				found.append(next)
	return found


## A field's id: its lowest tile (x, then y), as compareRefineryTiles.
func _field_id(index: int, resource: String) -> String:
	if _resource(index) != resource:
		return ""
	var best := -1
	for tile: int in _field(index, resource):
		if best < 0 or tile % world.width < best % world.width or (tile % world.width == best % world.width and tile / world.width < best / world.width):
			best = tile
	return orders.state.at(best)


func _field_options(refinery: int, town: int, type: String, resource: String) -> Array:
	var taken := {}
	for index: int in session.own_structures:
		var other: Variant = session.tile(index).get("economicStructure")
		if index == refinery or not (other is Dictionary) or String(other.get("type", "")) != type or not (other.get("refineryField") is Dictionary):
			continue
		var id := _field_id(world.index_of(int(other["refineryField"].get("x", 0)), int(other["refineryField"].get("y", 0))), resource)
		if id != "":
			taken[id] = index
	var out: Array = []
	var seen := {}
	for held: bool in [true, false]:
		var reach := _reach(town, held)
		var tiles := reach.keys().filter(func(index: int) -> bool: return _resource(index) == resource)
		tiles.sort_custom(func(a: int, b: int) -> bool: return reach[a] < reach[b] or (reach[a] == reach[b] and (a % world.width < b % world.width or (a % world.width == b % world.width and a / world.width < b / world.width))))
		for index: int in tiles:
			var id := _field_id(index, resource)
			if seen.has(id):
				continue
			seen[id] = true
			var field := _field(index, resource)
			var garrisoned := field.filter(func(tile: int) -> bool: return String(session.tile(tile).get("ownerId", "")) == session.self_id and String(session.tile(tile).get("ownershipState", "")) == "SETTLED").size()
			var option := {"id": id, "anchor": index, "count": field.size(), "garrisoned": garrisoned, "distance": int(reach[index]), "status": "eligible", "reason": ""}
			if not held:
				option["status"] = "unlinked"
				var any_held := field.any(func(tile: int) -> bool: return String(session.tile(tile).get("ownerId", "")) == session.self_id)
				option["reason"] = "Not linked: join it to this town with your land within %d tiles" % REACH if any_held else "Not linked: claim the field and a land path to it"
			elif taken.has(id):
				option["status"] = "taken"
				option["reason"] = "Processed by your refinery at %s" % orders.state.at(taken[id])
			out.append(option)
	var rank := {"eligible": 0, "taken": 1, "unlinked": 2}
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return rank[a["status"]] < rank[b["status"]] or (rank[a["status"]] == rank[b["status"]] and int(a["distance"]) < int(b["distance"])))
	return out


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
	var gain: int = option["garrisoned"] * SLOTS_PER_TILE
	var full: int = option["count"] * SLOTS_PER_TILE
	top.add_child(HudKit.label("%s now · %s garrisoned" % [_slots(gain), _slots(full)] if full > gain else _slots(gain), HudKit.body_font, 12, K.PARCHMENT))
	column.add_child(top)
	column.add_child(K.wrapped("%d tile%s · %d garrisoned · +%d per garrisoned tile · %d land tiles from the town" % [option["count"], "" if option["count"] == 1 else "s", option["garrisoned"], SLOTS_PER_TILE, option["distance"]], HudKit.body_font, 12, DETAIL))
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
