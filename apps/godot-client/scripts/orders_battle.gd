class_name OrdersBattle
extends Control
## Battle presentation: the brass action markers the web client pins on a
## confirmed tile ("Expanding", "Attack sent", "+1 tile";
## client-action-markers.ts and .css), an edge arrow when the tile is off
## screen, the manpower figures of a captured or lost muster flag
## (client-muster-capture.ts), and the flash on a tile where a fight resolved.

const MARKER_MS := 4000.0
const LONG_MARKER_MS := 8000.0  # a march's result line: longer to read
const LONG_LABEL_CHARS := 28
const PILL_WIDTH := 212.0  # the web label's 230 px, less its padding
const MARKER_CAP := 8
const FLOAT_MS := 5000.0
const FALLEN := " has fallen"
const BRASS := Color("d9ad52")
const BRASS_PALE := Color("f4dfa6")
const PILL := Color(0.141, 0.094, 0.071, 0.9)
const PRIZE := Color("e8b850")
const PRIZE_INK := Color("2a1806")

var orders: Orders
var session: LiveSession
var world: WorldData
## Each {index, label, at (ticks ms)}.
var _markers: Array = []
## Each {index, text, color, at}.
var _floats: Array = []


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	hub.hud.add_child(self)
	hub.hud.move_child(self, 0)
	session.raw.connect(_on_raw)


## The line the chronicle and the toast carry for our attack's result
## (client-alerts.ts combatResolutionAlert).
static func result_line(live: LiveSession, body: Dictionary) -> String:
	var target: Variant = body.get("target")
	var spot := "(%d, %d)" % [int(target.get("x", 0)), int(target.get("y", 0))] if target is Dictionary else "The tile"
	if target is Dictionary and live.tiles.get(live._spot(body), {}).get("afc") is Dictionary:
		spot = "Automated Fabrication Complex " + spot
	var loss := float(body.get("manpowerDelta", 0))
	var lost := " Lost %d manpower." % int(round(absf(loss))) if loss < -0.01 else ""
	var defender := String(body.get("defenderOwnerId", ""))
	var who := live.name_of(defender) if defender != "" else "its holder"
	if String(body.get("attackType", "")) == "SETTLE":
		return "Garrison Established · %s was garrisoned." % spot
	if String(body.get("attackType", "")) == "EXPAND" and defender == "":
		return "Territory Claimed · %s was claimed." % spot
	if bool(body.get("attackerWon", false)):
		var gold := float(body.get("pillagedGold", 0))
		var plunder := " Plundered %d coin." % int(round(gold)) if gold >= 1.0 else ""
		return "Victory · %s was conquered from %s.%s%s" % [spot, who, plunder, lost]
	var origin: Variant = body.get("origin")
	if origin is Dictionary:
		for change: Variant in body.get("changes", []):
			if change is Dictionary and int(change.get("x", -1)) == int(origin.get("x", -2)) and int(change.get("y", -1)) == int(origin.get("y", -2)):
				return "Attack Beaten Back · Attack on %s's territory was beaten back and we lost our launch tile (%d, %d): a failed attack loses it unless a fort holds it.%s" % [who, int(origin["x"]), int(origin["y"]), lost]
	return "Attack Beaten Back · Attack on %s's territory was beaten back.%s" % [who, lost]


## Marker words for something still going: the ring of the finished fight replaces them.
const UNDER_WAY := ["", "Attack sent", "Expanding"]


## combatResultMarkerLabel: what our fight came to, on its tile.
static func result_label(live: LiveSession, body: Dictionary) -> String:
	var defender := String(body.get("defenderOwnerId", ""))
	if defender == "" or defender == live.self_id or String(body.get("attackType", "")) == "SETTLE":
		return ""
	var loss := roundi(-float(body.get("manpowerDelta", 0)))
	if not bool(body.get("attackerWon", false)):
		return "Beaten back" + (" · −%d MP" % loss if loss > 0 else "")
	return won_label(body, live.tiles.get(live._spot(body), {}))


## What a won fight took, from its target tile as it stood `before`.
static func won_label(body: Dictionary, before: Dictionary) -> String:
	var won := "Victory"
	if before.get("afc") is Dictionary:
		won = "AFC captured"
	elif String(body.get("defenderOwnerId", "")).begins_with("barbarian") and String(before.get("ownershipState", "")) == "SETTLED" and not (before.has("town") or before.has("townType") or before.has("dockId")):
		won = "Camp taken"
	elif before.get("town") is Dictionary and String(before["town"].get("populationTier", "")) != "SETTLEMENT":
		# A Settlement's people leave with their House, so taking one wins no town.
		var town := String(before["town"].get("name", ""))
		won = (town if town != "" else "Town") + " taken"
	elif before.get("economicStructure") is Dictionary and before["economicStructure"].get("type") == "RELAY_BEACON" and before["economicStructure"].get("status") != "under_construction":
		won = "Relay Beacon destroyed"
	var coin := roundi(float(body.get("pillagedGold", 0)))
	return won + (" · +%d coin" % coin if coin > 0 else "")


## isPrizeLabel: worth more than a tile, so its marker is a gold plate (.action-marker-win).
static func is_prize(label: String) -> bool:
	return label.begins_with("AFC captured") or label.begins_with("Relay Beacon destroyed") or label.get_slice(" ·", 0).ends_with(" taken")


func mark(index: int, label: String) -> void:
	if index < 0:
		return
	# The bare ring of the same fight comes after the word on what it came to: that word stays.
	if label == "" and _markers.any(func(marker: Dictionary) -> bool: return int(marker["index"]) == index and String(marker["label"]) not in UNDER_WAY):
		return
	for marker: Dictionary in _markers.duplicate():
		if int(marker["index"]) == index:
			_markers.erase(marker)
	_markers.append({"index": index, "label": label, "at": Time.get_ticks_msec()})
	while _markers.size() > MARKER_CAP:
		_markers.pop_front()


## The server marked a tile where a fight just resolved (tile `combat`).
func resolved(index: int, combat: Dictionary) -> void:
	var won := bool(combat.get("attackerWon", false))
	if won and String(combat.get("defenderOwnerId", "")) == session.self_id:
		return  # our tile lost: FxwBattleFlash flashes it from the ownership change (fxw_layer.gd, M21)
	else:
		# Other fights: the brass ring alone, no words.
		mark(index, "")


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"ACTION_ACCEPTED":
			if String(body.get("actionType", "")) == "EXPAND":
				mark(orders.state.index_of(body.get("target")), "Expanding")
		"COMBAT_START":
			mark(orders.state.index_of(body.get("target")), "Attack sent")
		"COMBAT_RESULT":
			var label := result_label(session, body)
			if label != "":
				mark(orders.state.index_of(body.get("target")), label)
		"FRONTIER_RESULT":
			mark(orders.state.index_of(body.get("target")), "+1 tile")
		"HOUSE_FALLEN":
			_house_fallen(body)
		# MUSTER_CAPTURED / MUSTER_LOST: the floating badges are FxwFloatingText (fxw_layer.gd, M20).


## Our action took a House's last land (client-house-fallen.ts). It may land
## again at once, so this never says it is gone for good.
func _house_fallen(body: Dictionary) -> void:
	var id := String(body.get("fallenPlayerId", ""))
	if id == "" or session.world == null or not body.has("x") or not body.has("y"):
		return
	var named := FlowFallen.known_name(id, session.name_of(id))
	var line := (named if named != "" else "A rival House") + FALLEN
	var index := session.world.index_of(int(body["x"]), int(body["y"]))
	mark(index, line)
	session._note("%s · You took its last land at (%d, %d)." % [line, int(body["x"]), int(body["y"])], "combat", index)


func _process(_delta: float) -> void:
	if not _markers.is_empty() or not _floats.is_empty():
		queue_redraw()


func _draw() -> void:
	var now := Time.get_ticks_msec()
	var camera := orders.rig.camera
	var view := get_viewport_rect().size
	for marker: Dictionary in _markers.duplicate():
		var age := float(now - int(marker["at"]))
		var life := marker_life(String(marker["label"]))
		if age >= life:
			_markers.erase(marker)
			continue
		var fade_start := life * 0.6
		var alpha := minf(1.0, age / 150.0) * (1.0 if age <= fade_start else 1.0 - (age - fade_start) / (life - fade_start))
		var world_at: Vector3 = orders.map.ground(int(marker["index"]), 0.2)
		var at := camera.unproject_position(world_at)
		var behind := camera.is_position_behind(world_at)
		if behind or not Rect2(Vector2(20, 20), view - Vector2(40, 40)).has_point(at):
			_draw_edge_arrow(at if not behind else view - at, view, alpha)
			# Won out of view it still says so, mid-screen (AWAY_PRIZE_TOP, client-action-marker-layer.ts).
			if is_prize(String(marker["label"])):
				_draw_pill(Vector2(view.x * 0.5, view.y * 0.42), String(marker["label"]), PRIZE_INK, alpha, true)
			continue
		# The ring grows from 0.45 to 1.25 of 44 px and fades, every 1.1 s.
		var beat := fmod(age, 1100.0) / 1100.0
		var prize := is_prize(String(marker["label"]))
		draw_arc(at, (40.0 if prize else 22.0) * lerpf(0.45, 1.25, 1.0 - pow(1.0 - beat, 2.0)), 0.0, TAU, 40, Color(BRASS, alpha * (1.0 - beat)), 3.0, true)
		if String(marker["label"]) != "":
			_draw_pill(at + Vector2(0, -18), String(marker["label"]), PRIZE_INK if prize else BRASS_PALE, alpha, prize)
	for entry: Dictionary in _floats.duplicate():
		var age := float(now - int(entry["at"]))
		if age >= FLOAT_MS or int(entry["index"]) < 0:
			_floats.erase(entry)
			continue
		var world_at: Vector3 = orders.map.ground(int(entry["index"]), 0.6)
		if camera.is_position_behind(world_at):
			continue
		var t := age / FLOAT_MS
		_draw_text(camera.unproject_position(world_at) + Vector2(0, -40.0 * t), String(entry["text"]), Color(entry["color"], 1.0 - t * t), 16)


static func marker_life(label: String) -> float:
	return LONG_MARKER_MS if is_prize(label) or label.begins_with("Beaten back") or label.length() > LONG_LABEL_CHARS else MARKER_MS


## Where a pill `width` wide centred on `x` starts, so all of it is on screen (labelShift).
static func pill_left(x: float, width: float, view_width: float) -> float:
	return clampf(x - width * 0.5, 6.0, maxf(6.0, view_width - width - 6.0))


func _draw_pill(anchor: Vector2, text: String, ink: Color, alpha: float, prize := false) -> void:
	var font: Font = HudKit.title_font if prize else HudKit.body_font
	var points := 17 if prize else 13
	var wrap := minf(PILL_WIDTH, ceilf(font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, points).x) + 1.0)
	var size := Vector2(wrap, font.get_multiline_string_size(text, HORIZONTAL_ALIGNMENT_CENTER, wrap, points).y)
	var box := Rect2(Vector2(pill_left(anchor.x, size.x + 18, get_viewport_rect().size.x), anchor.y - size.y - 6), size + Vector2(18, 6))
	var style := HudKit.box(Color(PRIZE, alpha) if prize else Color(PILL, PILL.a * alpha), Color(BRASS_PALE if prize else BRASS, alpha), 0, 10)
	draw_style_box(style, box)
	draw_multiline_string(font, box.position + Vector2(9, 3 + font.get_ascent(points)), text, HORIZONTAL_ALIGNMENT_CENTER, wrap, points, -1, Color(ink, alpha))


func _draw_text(at: Vector2, text: String, color: Color, size: int) -> void:
	var font: Font = HudKit.mono_bold_font
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	draw_string_outline(font, at - Vector2(width * 0.5, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 6, Color(0.03, 0.02, 0.02, color.a))
	draw_string(font, at - Vector2(width * 0.5, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, color)


## A 34 px brass circle on the screen edge with a chevron toward the tile.
func _draw_edge_arrow(toward: Vector2, view: Vector2, alpha: float) -> void:
	var centre := view * 0.5
	var direction := (toward - centre).normalized()
	var reach := minf((view.x * 0.5 - 28.0) / maxf(absf(direction.x), 0.001), (view.y * 0.5 - 28.0) / maxf(absf(direction.y), 0.001))
	var at := centre + direction * reach
	draw_circle(at, 17.0, Color(PILL, 0.94 * alpha))
	draw_arc(at, 17.0, 0.0, TAU, 32, Color(BRASS, alpha), 2.0, true)
	var side := direction.orthogonal()
	draw_polyline(PackedVector2Array([at - direction * 3.0 + side * 6.0, at + direction * 5.0, at - direction * 3.0 - side * 6.0]), Color(BRASS_PALE, alpha), 3.0, true)
