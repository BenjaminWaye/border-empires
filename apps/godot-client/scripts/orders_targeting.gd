class_name OrdersTargeting
extends Node
## Two-step targeting on the map: an ability is armed from its source, then
## the next tap on a highlighted tile sends it. Mirrors the web client's
## crystal targeting, Aether Wall placement, muster march targeting and
## refinery field picking (client-crystal-targeting.ts,
## client-aether-wall-placement.ts, client-muster-march-targeting.ts,
## client-hud-targeting-overlay.ts).

signal changed

const TITLES := {
	"aether_bridge": "Aether Bridge", "aether_wall": "Aether Wall", "aether_emp": "Aether EMP",
	"sovereign_siege_engine_strike": "Worldbreaker Shot", "sky_dock_bombard": "Sky Dock Bombard",
	"imperial_exchange_levy": "Exchange Levy", "siphon": "Siphon",
}
## Border and status colour of the card: amber, cyan or red (style.css .targeting-card).
const TONES := {"aether_bridge": "cyan", "aether_wall": "amber", "aether_emp": "amber"}
const TONE_BORDER := {"amber": Color(1.0, 0.82, 0.4, 0.4), "cyan": Color(0.455, 0.89, 1.0, 0.42), "red": Color(1.0, 0.47, 0.47, 0.4)}
const TONE_STATUS := {"amber": Color("ffd166"), "cyan": Color("7de4ff"), "red": Color("ff9b9b")}
const MESSAGES := {
	"aether_bridge": "CAST_AETHER_BRIDGE", "siphon": "SIPHON_TILE", "aether_emp": "AETHER_EMP",
	"sovereign_siege_engine_strike": "SOVEREIGN_SIEGE_ENGINE_STRIKE", "sky_dock_bombard": "SKY_DOCK_BOMBARD", "imperial_exchange_levy": "IMPERIAL_EXCHANGE_LEVY",
}
const STRIKE_SOURCES := {"sovereign_siege_engine_strike": "SOVEREIGN_SIEGE_ENGINE", "sky_dock_bombard": "SKY_DOCK", "imperial_exchange_levy": "IMPERIAL_EXCHANGE"}
const EMP_TARGETS := ["AMBARIC_TRANSFORMER", "SKY_DOCK", "RESONANCE_GRID", "IMPERIAL_EXCHANGE", "SOVEREIGN_SIEGE_ENGINE", "AEGIS_DOME", "ASTRAL_DOCK"]
const WALL_STEPS := {"N": Vector2i(0, -1), "E": Vector2i(1, 0), "S": Vector2i(0, 1), "W": Vector2i(-1, 0)}
const REFINERY_FIELDS := {"TITANIUM_REFINERY": "TITANIUM", "UMBRITE_REFINERY": "UMBRITE", "CRYSTAL_REFINERY": "GEMS"}

var orders: Orders
var session: LiveSession
var world: WorldData
## "", "crystal", "wall" or "march".
var mode := ""
var ability := ""
var source := -1
## Which shores an enemy shield refuses (ambient_aether_shield.gd sets itself here).
var shield: AmbientAetherShield
## Tile index -> true: the tiles a tap may land on.
var valid := {}
## Aether Wall: the arrow tile -> direction, once an origin is picked.
var arrows := {}
var _card := PanelContainer.new()
var _box := BoxContainer.new()
var _kicker := HudKit.label("CRYSTAL ACTION ARMED", HudKit.body_font, 10, Color(0.78, 0.86, 0.96, 0.64))
var _title := HudKit.label("", HudKit.title_font, 18, Color("f3f8ff"))
var _detail := HudKit.label("", HudKit.body_font, 13, Color(0.82, 0.88, 0.95, 0.84))
var _status := HudKit.label("", HudKit.body_font, 12, Color("ffd166"))


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	_card.visible = false
	var column := _box
	column.vertical = true
	column.add_theme_constant_override("separation", 8)
	_detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_detail.custom_minimum_size.x = 280
	for label: Label in [_kicker, _title, _detail, _status]:
		column.add_child(label)
	var cancel := HudKit.button("Cancel", false)
	cancel.add_theme_font_size_override("font_size", 12)
	cancel.custom_minimum_size = Vector2(0, 36)
	cancel.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	cancel.pressed.connect(clear)
	column.add_child(cancel)
	_card.add_child(column)
	hub.hud.add_child(_card)
	hub.hud.blockers.append(_card)


func active() -> bool:
	return mode != ""


func clear() -> void:
	mode = ""
	ability = ""
	source = -1
	valid.clear()
	arrows.clear()
	_card.visible = false
	changed.emit()


func _toast(text: String) -> void:
	orders.hud.toast(text)


func _allied(owner: String) -> bool:
	return owner in session.social.get("allies", [])


func _hostile(state: Dictionary) -> bool:
	var owner := String(state.get("ownerId", ""))
	return owner != "" and owner != session.self_id and not _allied(owner)


func _beside_sea(index: int) -> bool:
	for offset in Territory.NEIGHBORS:
		var x := index % world.width + offset.x
		var y := index / world.width + offset.y
		if world.in_bounds(x, y) and world.terrain[world.index_of(x, y)] not in [WorldData.TERRAIN_LAND, WorldData.TERRAIN_MOUNTAIN]:
			return true
	return false


func _tower_reaches(index: int, ranges: Dictionary) -> bool:
	return ranges.keys().any(func(tower: int) -> bool: return orders.state.march_distance(tower, index) <= int(ranges[tower]))


## Arms a crystal ability or a Great Project strike. `from` is the selected
## tile; strikes need it to be the matching project.
func arm(id: String, from: int) -> void:
	clear()
	var from_state := session.tile(from) if from >= 0 else {}
	if STRIKE_SOURCES.has(id):
		var built: Variant = from_state.get("economicStructure")
		if not (built is Dictionary) or String(built.get("type", "")) != STRIKE_SOURCES[id] or String(from_state.get("ownerId", "")) != session.self_id:
			_toast("Select your %s first." % HudScreenBase.words(STRIKE_SOURCES[id]))
			return
	var coasts := TileActionAbilities.bridge_coasts(session, world) if id == "aether_bridge" else PackedInt32Array()
	var ranges := AmbientRangeRings.cast_ranges(session, orders.state.towers) if id == "aether_bridge" else {}
	var refused := shield.refuses_landing() if id == "aether_bridge" and shield != null else {}
	for index: int in session.tiles:
		var state: Dictionary = session.tiles[index]
		if world.terrain[index] != WorldData.TERRAIN_LAND or String(state.get("visibilityState", "VISIBLE")) == "FOGGED":
			continue
		var ok := false
		match id:
			"aether_bridge":
				ok = not refused.has(index) and _beside_sea(index) and _tower_reaches(index, ranges) and TileActionAbilities.bridge_origin(world, index, coasts) >= 0
			"sovereign_siege_engine_strike":
				ok = _hostile(state) and not state.has("dockId") and (String(state.get("ownershipState", "")) == "SETTLED" or state.has("town") or state.has("resource") or state.has("economicStructure") or state.has("fort") or state.has("observatory") or state.has("siegeBattery"))
			"sky_dock_bombard", "imperial_exchange_levy":
				ok = _hostile(state)
			"aether_emp":
				var built: Variant = state.get("economicStructure")
				ok = _hostile(state) and built is Dictionary and String(built.get("type", "")) in EMP_TARGETS and String(built.get("status", "")) == "active"
			"siphon":
				ok = _hostile(state) and (state.has("resource") or state.has("town")) and not state.has("sabotage")
		if ok:
			valid[index] = true
	if valid.is_empty():
		_toast(TileActionAbilities.NO_BRIDGE_SHORE if id == "aether_bridge" else "%s has no valid targets in view." % TITLES[id])
		return
	mode = "crystal"
	ability = id
	source = from
	_show()


## Aether Wall: every garrisoned border tile of ours that can face a wall.
func arm_wall(selected: int) -> void:
	clear()
	for index: int in session.tiles:
		if not wall_directions(index).is_empty():
			valid[index] = true
	if valid.is_empty():
		_toast("Aether Wall has no valid garrisoned border origins in view.")
		return
	mode = "wall"
	ability = "aether_wall"
	_show()
	if valid.has(selected):
		tap(selected)


func arm_march(flag: int) -> void:
	clear()
	mode = "march"
	source = flag
	_show()


## Directions a wall may face from `index` (shared aether-wall.ts): the tile
## is ours, garrisoned land, and the neighbour across the edge is land that
## is not ours.
func wall_directions(index: int) -> Array:
	var out: Array = []
	var state := session.tile(index)
	if String(state.get("ownerId", "")) != session.self_id or String(state.get("ownershipState", "")) != "SETTLED" or world.terrain[index] != WorldData.TERRAIN_LAND:
		return out
	for direction: String in WALL_STEPS:
		if wall_length(index, direction) > 0:
			out.append(direction)
	return out


## The longest wall (3, 2 or 1 borders) that fits from an origin; 0 for none.
func wall_length(index: int, direction: String) -> int:
	var step: Vector2i = WALL_STEPS[direction]
	var span := Vector2i(1, 0) if direction in ["N", "S"] else Vector2i(0, 1)
	var me := session.self_empire()
	var fits := 0
	for i in 3:
		var base := Vector2i(index % world.width, index / world.width) + span * i
		var to := base + step
		if not world.in_bounds(base.x, base.y) or not world.in_bounds(to.x, to.y):
			break
		var to_index := world.index_of(to.x, to.y)
		if world.terrain[world.index_of(base.x, base.y)] != WorldData.TERRAIN_LAND or world.terrain[to_index] != WorldData.TERRAIN_LAND or session.territory.owners[to_index] == me:
			break
		fits = i + 1
	return fits


## A map tap while armed. Returns true when the tap was used.
func tap(index: int) -> bool:
	match mode:
		"crystal":
			if not valid.has(index):
				_toast("%s can only target highlighted tiles." % TITLES[ability])
				return true
			if STRIKE_SOURCES.has(ability):
				session.advance(MESSAGES[ability], source, index)
			else:
				session.tile_command(MESSAGES[ability], index)
			clear()
		"wall":
			if arrows.has(index):
				_cast_wall(source, String(arrows[index]))
			elif valid.has(index):
				var directions := wall_directions(index)
				if directions.size() == 1:
					_cast_wall(index, String(directions[0]))
				else:
					source = index
					arrows.clear()
					for direction: String in directions:
						var step: Vector2i = WALL_STEPS[direction]
						arrows[world.index_of(index % world.width + step.x, index / world.width + step.y)] = direction
					_show()
			else:
				_toast("Aether Wall can only target highlighted tiles.")
		"march":
			var flag := source
			if index == flag:
				clear()
				return true
			var distance := orders.state.march_distance(flag, index)
			if distance > OrdersState.MARCH_MAX_TILES:
				_toast("That target is %d tiles from this flag, and marches are limited to %d tiles. Raise a muster flag closer to the target instead." % [distance, OrdersState.MARCH_MAX_TILES])
				return true
			clear()
			orders.open_march(flag, index)
		_:
			return false
	return true


func _cast_wall(origin: int, direction: String) -> void:
	session.tile_command("CAST_AETHER_WALL", origin, {"direction": direction, "length": wall_length(origin, direction)})
	clear()


func _show() -> void:
	var tone := String(TONES.get(ability, "red"))
	_card.add_theme_stylebox_override("panel", HudKit.box(Color(0.045, 0.075, 0.115, 0.95), TONE_BORDER[tone], 12, 14))
	_status.add_theme_color_override("font_color", TONE_STATUS[tone])
	_title.text = String(TITLES.get(ability, ""))
	# The march banner (#march-targeting-hint) is one line and Cancel.
	for label: Label in [_kicker, _title, _status]:
		label.visible = mode != "march"
	if mode == "march":
		_detail.text = "Tap the tile the flag at (%d, %d) should march to (up to %d tiles)" % [source % world.width, source / world.width, OrdersState.MARCH_MAX_TILES]
	match ability:
		"":
			pass
		"aether_wall":
			_detail.text = "Select one of your garrisoned border tiles, then cast. If more than one facing is valid, tap one of the glowing map arrows."
			_status.text = "Origin %d, %d" % [source % world.width, source / world.width] if source >= 0 else "Valid origins in view: %d" % valid.size()
		"aether_bridge":
			_detail.text = "Pick a coastal land tile. This links the nearest garrisoned coast and opens a temporary sea lane. Enemy land glowing red inside a red outline is shielded by an Aether Tower and can't be landed on."
			_status.text = "Valid targets in view: %d" % valid.size()
		"siphon":
			_detail.text = "Pick an enemy town or resource tile. One of your Aether Towers drains the 3x3 around it (resource slots move to you) until you cancel it from that tower. Land glowing red inside a red outline is shielded by an enemy Aether Tower and can't be siphoned."
			_status.text = "Valid targets in view: %d" % valid.size()
		_:
			_detail.text = "Pick an enemy land tile to shatter into mountain and erase whatever was built there."
			_status.text = "Valid targets in view: %d" % valid.size()
	_card.visible = true
	_card.reset_size()
	var view := _card.get_viewport_rect().size
	_box.vertical = mode != "march" or view.x < 640.0
	_detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if _box.vertical else TextServer.AUTOWRAP_OFF
	if mode == "march":
		# The banner sits in the top bar, right of the nav: one line and Cancel.
		_detail.custom_minimum_size.x = view.x - 60.0 if _box.vertical else 0.0
		_card.size = Vector2.ZERO
		_card.reset_size()
		_card.position = Vector2(530.0, 54.0) if view.x >= 1100.0 else Vector2((view.x - _card.size.x) * 0.5, 120.0)
		changed.emit()
		return
	_detail.custom_minimum_size.x = 280
	_card.size.x = minf(340.0, view.x - 16.0)
	_card.position = Vector2((view.x - _card.size.x) * 0.5, view.y - _card.size.y - 84.0 if view.x < 640.0 else 96.0)
	changed.emit()
