class_name HudScreenTownsEmpty
extends RefCounted
## The Towns screen's next step while we hold no town
## (client-town-empty-step.ts, client-town-empty-step-html.ts): Expand To the
## cheapest reachable neutral town and what Garrison then costs, else Explore
## the nearest unexplored ground, or Redeploy for a House with no land.
## A route search is slow, so a scan's answer is kept for SCAN_MS and only
## re-checked in between, and a town the search could not reach (or gave up
## on) is not searched again for UNREACHED_MS.

const CANDIDATES := 3
const SCAN_MS := 10000.0
const UNREACHED_MS := 60000.0
const OWN_SAMPLE := 64

## {key, at, found} of the last scan.
static var _cache := {}
## Town index -> {at, capped}: the last search found no way there.
static var _unreached := {}


static func reset() -> void:
	_cache = {}
	_unreached = {}


## {} (nothing to point at), {kind: "redeploy"}, {kind: "explore", index} or
## {kind: "expand", index, name[, manpower]}: without `manpower` the search ran out of budget.
static func step(session: LiveSession, world: WorldData, now: float) -> Dictionary:
	var landless: bool = session.player.get("landless") == true
	var key := "%s|%s" % [session.self_id, landless]
	if _cache.is_empty() or _cache["key"] != key or now - float(_cache["at"]) >= SCAN_MS or not _holds(session, world, _cache["found"]):
		_cache = {}
		if landless:
			_cache = {"key": key, "at": now, "found": {"kind": "redeploy"}}
		else:
			var own := _own_sample(session)
			if own.is_empty():
				return {}  # our land is not loaded yet: don't keep that
			_cache = {"key": key, "at": now, "found": _scan(session, world, own, now)}
	return _cache["found"]


static func _holds(session: LiveSession, world: WorldData, found: Dictionary) -> bool:
	return found.get("kind", "") != "expand" or neutral_town(session, world, int(found["index"]))


static func neutral_town(session: LiveSession, world: WorldData, index: int) -> bool:
	var tile := session.tile(index)
	if tile.is_empty() or String(tile.get("ownerId", "")) != "" or _terrain(tile, world, index) != "LAND":
		return false
	return tile.get("town") is Dictionary or String(tile.get("townName", "")) != ""


static func _terrain(tile: Dictionary, world: WorldData, index: int) -> String:
	return String(tile["terrain"]) if tile.has("terrain") else ("LAND" if world.terrain[index] == WorldData.TERRAIN_LAND else "")


static func _own_sample(session: LiveSession) -> PackedInt32Array:
	var own := PackedInt32Array()
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) == session.self_id:
			own.append(index)
	if own.size() <= OWN_SAMPLE:
		return own
	var out := PackedInt32Array()
	for i in OWN_SAMPLE:
		out.append(own[int(i * float(own.size()) / OWN_SAMPLE)])
	return out


## Wrapped Manhattan distance to the nearest sampled tile of our land.
static func _distance(world: WorldData, own: PackedInt32Array, index: int) -> int:
	var x := index % world.width
	var y := index / world.width
	var best := 1 << 30
	for other in own:
		var dx := absi(x - other % world.width)
		var dy := absi(y - other / world.width)
		best = mini(best, mini(dx, world.width - dx) + mini(dy, world.height - dy))
	return best


static func _scan(session: LiveSession, world: WorldData, own: PackedInt32Array, now: float) -> Dictionary:
	var towns: Array = []
	for index: int in session.tiles:
		if neutral_town(session, world, index):
			towns.append([_distance(world, own, index), index])
	towns.sort()
	var best := {}
	var capped := -1
	for entry: Array in towns.slice(0, CANDIDATES):
		var index: int = entry[1]
		var missed: Dictionary = _unreached.get(index, {})
		if missed.is_empty() or now - float(missed["at"]) >= UNREACHED_MS:
			_unreached.erase(index)
			var route := OrdersRoute.new(session, world)
			var plan := route.plan(index)
			if bool(plan["reachable"]):
				if best.is_empty() or int(plan["totalManpower"]) < int(best["manpower"]):
					best = {"kind": "expand", "index": index, "name": _name(session, world, index), "manpower": int(plan["totalManpower"])}
				continue
			# Tiles left to try: the search ran out of budget, which is "don't know", not "unreachable".
			missed = {"at": now, "capped": String(plan["blockReason"]) == "NO_PATH" and not route._heap_score.is_empty()}
			_unreached[index] = missed
		if bool(missed["capped"]) and capped < 0:
			capped = index
	if not best.is_empty():
		return best
	if capped >= 0:
		return {"kind": "expand", "index": capped, "name": _name(session, world, capped)}
	var ground := _unexplored(session, world, own)
	return {"kind": "explore", "index": ground} if ground >= 0 else {}


static func _name(session: LiveSession, world: WorldData, index: int) -> String:
	var tile := session.tile(index)
	var town: Variant = tile.get("town")
	var name: Variant = town.get("name") if town is Dictionary else null
	if not (name is String) or String(name) == "":
		name = tile.get("townName", "")
	return String(name) if String(name) != "" else "Town %d, %d" % [index % world.width, index / world.width]


## The nearest tile never explored beside one we know; -1 without one.
static func _unexplored(session: LiveSession, world: WorldData, own: PackedInt32Array) -> int:
	var best := -1
	var best_distance := 1 << 30
	var seen := {}
	for index: int in session.tiles:
		for by: Vector2i in OrdersRoute.CARDINALS:
			var near := world.index_of(posmod(index % world.width + by.x, world.width), posmod(index / world.width + by.y, world.height))
			if session.explored.has(near) or seen.has(near):
				continue
			seen[near] = true
			var distance := _distance(world, own, near)
			if distance < best_distance:
				best_distance = distance
				best = near
	return best


## townRingGarrisonTiles: the town's ring that Garrison takes along with it.
static func ring_tiles(session: LiveSession, world: WorldData, town: int) -> int:
	var place: Variant = session.tile(town).get("town")
	if not (place is Dictionary):
		return 0
	var radius := HudScreenTownsData.ring_radius(String(place.get("populationTier", "")))
	var count := 0
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			var index := world.index_of(posmod(town % world.width + dx, world.width), posmod(town / world.width + dy, world.height))
			var tile := session.tile(index)
			if index == town or tile.is_empty() or _terrain(tile, world, index) != "LAND":
				continue
			var owner := String(tile.get("ownerId", ""))
			if (owner == "" and String(tile.get("reachOwnerId", "")) == "") or (owner == session.self_id and String(tile.get("ownershipState", "")) == "FRONTIER"):
				count += 1
	return count


## expandStepCost: "Expand To 25 MP, then Garrison 20–100 MP · need 5 more MP":
## the Garrison range is the town alone up to its whole ring.
static func cost_text(expand: int, garrison: int, garrison_coin: int, ring: int, have_manpower: float, have_coin: float) -> String:
	var parts := PackedStringArray(["Expand To %s MP, then Garrison %s MP" % [HudScreenBase.num(expand), _range(garrison, ring)]])
	if garrison_coin > 0:
		parts.append("0 + %s coin" % _range(garrison_coin, ring))
	var short := ceili(expand + garrison - have_manpower)
	if short > 0:
		parts.append("need %s more MP" % HudScreenBase.num(short))
	var coin_short := ceili(garrison_coin - have_coin)
	if coin_short > 0:
		parts.append("need %s more coin" % HudScreenBase.num(coin_short))
	return " · ".join(parts)


static func _range(each: int, ring: int) -> String:
	return "%s–%s" % [HudScreenBase.num(each), HudScreenBase.num(each * (1 + ring))] if ring > 0 and each > 0 else HudScreenBase.num(each)


## [heading, small line, button title, button line] for a step; "" where there is none.
static func words(session: LiveSession, world: WorldData, found: Dictionary) -> Array:
	match String(found.get("kind", "")):
		"redeploy":
			return ["No towns · No land left", "Redeploy calls down a new AFC", "", ""]
		"explore":
			return ["No towns · None in reach", "", "Explore", "Find a town to take"]
		"expand":
			var line := "Expand To"
			if found.has("manpower"):
				line = cost_text(int(found["manpower"]), TileActionCosts.settle_manpower(session), TileActionCosts.SETTLE_COST, ring_tiles(session, world, int(found["index"])), TileActionCosts.manpower(session), TileActionCosts.gold(session))
			return ["No towns yet", "", "Take %s" % found["name"], line]
	return ["No towns yet", "", "", ""]


## The empty Towns screen. The button closes it, flies to the tile and opens the tile's own menu.
static func view(screen: HudScreenBase) -> Control:
	var session := screen.session
	var world := session.world
	var found := step(session, world, session.now_ms()) if world != null else {}
	var text := words(session, world, found)
	var column := HudKit.column(8)
	column.add_child(_centred(text[0], 14))
	if text[1] != "":
		column.add_child(_centred(text[1], 12))
	if text[2] != "":
		column.add_child(_button(screen, text[2], text[3], int(found["index"])))
	var pad := MarginContainer.new()
	pad.add_theme_constant_override("margin_top", 18)
	pad.add_child(column)
	return pad


static func _centred(text: String, size: int, color := HudKit.MUTED) -> Label:
	var label := HudKit.label(text, HudKit.body_regular_font, size, color)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


static func _button(screen: HudScreenBase, title: String, line: String, index: int) -> Control:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for state: String in ["normal", "hover", "pressed"]:
		button.add_theme_stylebox_override(state, HudKit.box(HudKit.WELL, HudKit.GOLD if state == "normal" else HudKit.GOLD_HI, 0))
	var width := minf(320.0, screen.host.body_width())
	button.custom_minimum_size = Vector2(width, 56)
	button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var lines := HudKit.column(2)
	lines.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lines.alignment = BoxContainer.ALIGNMENT_CENTER
	lines.add_child(_centred(title, 14, HudKit.GOLD_HI))
	lines.add_child(_centred(line, 12, HudKit.TAN))
	button.add_child(lines)
	lines.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 8)
	# A wrapped cost line can need more than the button's least height.
	lines.minimum_size_changed.connect(func() -> void:
		button.custom_minimum_size.y = maxf(56.0, lines.get_combined_minimum_size().y + 16.0))
	button.pressed.connect(func() -> void:
		var game: LiveGame = screen.game
		screen.host.close()
		game.fly_to(index)
		game.host._select_tile(Vector2i(index % screen.session.world.width, index / screen.session.world.width)))
	return button
