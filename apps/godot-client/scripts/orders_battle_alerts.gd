class_name OrdersBattleAlerts
extends Control
## What the web client shows when our land is under threat (map entry O12):
## the pulsing "Under attack" pill under the top bar
## (client-battle-warnings/, client-attack-alert-message/), the edge pins
## that point at things needing attention off screen and the "Enemy muster
## flag near your border" notice (client-persistent-alerts/,
## client-hostile-muster-alerts/), and the Sovereign Siege Engine strike
## card (OrdersBattleStrike). All of it follows `session.raw` and tile
## changes; nothing is shown before the server says so.

const HOLD_MS := 20000.0
const RECOMPUTE_MS := 220.0
const WARMUP_MS := 15000.0
const HOSTILE_RADIUS := 4
const HOSTILE_MEMORY_MS := 300000.0
const SLOTS := 3
const RESERVED := 2
const PIN_RADIUS := 22.0
const PIN_INSET := 30.0
const PIN_MARGIN := 34.0
const TIP_HALF_ANGLE := 0.85
const TIP_LENGTH := 0.85
const PIN_FILL := Color(0.067, 0.09, 0.133, 0.92)
const PIN_RED := Color(1.0, 0.361, 0.361, 0.95)
const PIN_GOLD := Color(1.0, 0.82, 0.4, 0.92)
const GLYPH := Color("fff7d1")
const BANNER_INK := Color("ffe3dc")
const BANNER_PAD := 40.0
const BANNER_SHADER := """
shader_type canvas_item;
uniform vec2 rect_size = vec2(300.0, 116.0);
uniform vec2 pill = vec2(220.0, 36.0);
uniform float beat = 0.0;
uniform float hot = 0.0;
float sd(vec2 p, vec2 half) {
	float r = half.y;
	vec2 q = abs(p) - vec2(half.x - r, 0.0);
	return length(vec2(max(q.x, 0.0), p.y)) - r;
}
void fragment() {
	vec2 p = UV * rect_size - rect_size * 0.5;
	vec2 half = pill * 0.5;
	float d = sd(p, half);
	vec2 dir = vec2(0.5736, 0.8192);
	float t = clamp(dot(p, dir) / (abs(pill.x * dir.x) + abs(pill.y * dir.y)) + 0.5, 0.0, 1.0);
	vec4 fill = mix(vec4(0.471, 0.086, 0.071, 0.94), vec4(0.204, 0.039, 0.031, 0.96), t);
	vec4 edge = mix(vec4(1.0, 0.482, 0.482, 0.75), vec4(1.0, 0.667, 0.627, 0.95), hot);
	float inside = 1.0 - smoothstep(-0.5, 0.5, d);
	float border = inside * smoothstep(-1.5, -0.5, d);
	vec4 body = mix(fill, vec4(mix(fill.rgb, edge.rgb, edge.a), max(fill.a, edge.a)), border);
	float shadow = 0.45 * (1.0 - smoothstep(-6.0, 22.0, sd(p - vec2(0.0, 10.0), half)));
	float ring = (1.0 - inside) * (1.0 - smoothstep(6.0 * beat - 0.5, 6.0 * beat + 0.5, d)) * 0.5 * (1.0 - beat);
	vec4 under = vec4(mix(vec3(0.0), vec3(1.0, 0.314, 0.275), ring / max(ring + shadow, 0.001)), max(shadow, ring));
	COLOR = mix(under, body, inside);
}
"""

var orders: Orders
var session: LiveSession
var world: WorldData
var strike := OrdersBattleStrike.new()
## Tile index -> {id, name, resolvesAt} for attacks coming at us.
var incoming := {}
## The warning batch: {attackers: [[id, name]], lost, taken, focus, last, dismissed}.
var _batch := {}
var _mine := {}
## Tile index -> its owner, for tiles held by someone else: who a tile we take was taken from.
var _theirs := {}
var _banner := Control.new()
var _banner_back := ColorRect.new()
var _banner_text := Label.new()
var _banner_hit := Button.new()
var _bold: Font
var _alerts: Array = []
## Each {index, at (screen), hostile}.
var _pins: Array = []
var _computed_at := -1000.0
var _started_at := 0.0
var _tracked := {}


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	hub.hud.add_child(self)
	_bold = OrdersBattleStrike.sans(700)
	_build_banner()
	hub.hud.add_child(strike)
	strike.setup(hub)
	_started_at = Time.get_ticks_msec()
	for index: int in session.tiles:
		var owner := String(session.tiles[index].get("ownerId", ""))
		if owner == session.self_id:
			_mine[index] = true
		elif owner != "":
			_theirs[index] = owner
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(_on_tiles)


func _build_banner() -> void:
	_banner.visible = false
	_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var material := ShaderMaterial.new()
	material.shader = Shader.new()
	material.shader.code = BANNER_SHADER
	_banner_back.material = material
	_banner_back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banner.add_child(_banner_back)
	_banner_text.add_theme_font_override("font", _bold)
	_banner_text.add_theme_font_size_override("font_size", 14)
	_banner_text.add_theme_color_override("font_color", BANNER_INK)
	_banner_text.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_banner_text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_banner_text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banner.add_child(_banner_text)
	_banner_hit.flat = true
	_banner_hit.focus_mode = Control.FOCUS_NONE
	_banner_hit.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_banner_hit.tooltip_text = "Go to fight"
	for state: String in ["normal", "hover", "pressed", "focus"]:
		_banner_hit.add_theme_stylebox_override(state, StyleBoxEmpty.new())
	_banner_hit.pressed.connect(func() -> void:
		if not _batch.is_empty():
			go_to(int(_batch["focus"]))
			_batch["dismissed"] = true)
	_banner.add_child(_banner_hit)
	add_child(_banner)
	orders.hud.blockers.append(_banner_hit)


## Centres the camera on a tile and selects it (jumpCameraToBattle).
func go_to(index: int) -> void:
	if index < 0:
		return
	orders.fly_to(index)
	orders.game.host._select_tile(Vector2i(index % world.width, index / world.width))


func _friendly(owner: String) -> bool:
	if owner == session.self_id or owner in session.social.get("allies", []):
		return true
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and String(truce.get("otherPlayerId", "")) == owner and float(truce.get("endsAt", 0)) > session.now_ms():
			return true
	return false


func _note_event(id: String, name: String, index: int) -> void:
	var now := float(Time.get_ticks_msec())
	if _batch.is_empty() or now - float(_batch["last"]) > HOLD_MS:
		_batch = {"attackers": [], "lost": 0, "towns": {}, "taken": 0, "won": {}, "focus": index, "last": now, "dismissed": false}
	var kept: Array = [[id, name]]
	for entry: Array in _batch["attackers"]:
		if entry[0] != id:
			kept.append(entry)
	_batch["attackers"] = kept
	_batch["focus"] = index
	_batch["last"] = now
	_batch["dismissed"] = false


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "ATTACK_ALERT":
		var index := orders.state.index_of(body)
		if index < 0:
			return
		var id := String(body.get("attackerId", ""))
		var given := String(body.get("attackerName", ""))
		var name := given if given != "" else (id if id != "" else "Unknown attacker")
		incoming[index] = {"id": id, "name": name, "resolvesAt": float(body.get("resolvesAt", session.now_ms() + 3000.0))}
		if float(incoming[index]["resolvesAt"]) > session.now_ms():
			var known := session.name_of(id) if id != "" else ""
			_note_event(id if id != "" else name, known if known != "" else name, index)
	elif type == "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT":
		strike.announce(body)


## Our tiles that changed hands (detectOwnTileLosses, recordOwnTileLosses).
func _on_tiles(indices: PackedInt32Array) -> void:
	for index in indices:
		if index < 0:
			continue
		var owner := String(session.tile(index).get("ownerId", ""))
		if owner == session.self_id:
			if not _mine.has(index) and not _batch.is_empty():
				(_batch["towns"] as Dictionary).erase(index)
			if not _mine.has(index) and not _batch.is_empty() and _is_attacker(String(_theirs.get(index, ""))):
				_batch["taken"] = int(_batch["taken"]) + 1
				if BattleTally.town_name(session.tile(index)) != "":
					_batch["won"][index] = BattleTally.town_name(session.tile(index))
			_mine[index] = true
		elif _mine.erase(index) and owner != "":
			var name := session.name_of(owner)
			_note_event(owner, name if name != "" else "Unknown", index)
			_batch["lost"] = int(_batch["lost"]) + 1
			(_batch["won"] as Dictionary).erase(index)
			# A town must not read as "1 tile". Taking a Settlement razes it, so it leaves no town to name.
			if BattleTally.town_name(session.tile(index)) != "":
				_batch["towns"][index] = BattleTally.town_name(session.tile(index))
		if incoming.has(index) and owner != session.self_id:
			incoming.erase(index)
		if owner == "" or owner == session.self_id:
			_theirs.erase(index)
		else:
			_theirs[index] = owner


func _is_attacker(id: String) -> bool:
	return id != "" and (_batch["attackers"] as Array).any(func(entry: Array) -> bool: return entry[0] == id)


## lostText: "3 lost", "4 tiles lost", "Lothlenvale and 2 tiles lost" or "2 towns lost".
func _lost_text() -> String:
	var towns: Array = (_batch["towns"] as Dictionary).values()
	var lost := int(_batch["lost"])
	if towns.is_empty():
		return "%d lost" % lost if int(_batch["taken"]) > 0 else "%d %s lost" % [lost, "tile" if lost == 1 else "tiles"]
	return BattleTally.text(towns, lost) + " lost"


## battleWarningView: "Under attack · <who> · N taken · N lost · N incoming".
func warning_text() -> String:
	if _batch.is_empty():
		return ""
	var now := session.now_ms()
	var count := 0
	for index: int in incoming.keys():
		if float(incoming[index]["resolvesAt"]) > now:
			count += 1
		elif float(incoming[index]["resolvesAt"]) < now - 1500.0:
			incoming.erase(index)
	if float(Time.get_ticks_msec()) - float(_batch["last"]) > HOLD_MS and count == 0:
		_batch = {}
		return ""
	if bool(_batch["dismissed"]):
		return ""
	var attackers: Array = _batch["attackers"]
	var who := "Unknown"
	if not attackers.is_empty():
		who = "%s +%d" % [attackers[0][1], attackers.size() - 1] if attackers.size() > 1 else String(attackers[0][1])
	var parts: Array = [who]
	if int(_batch["taken"]) > 0:
		var won: Array = (_batch["won"] as Dictionary).values()
		parts.append(("%d" % int(_batch["taken"]) if won.is_empty() else BattleTally.text(won, int(_batch["taken"]))) + " taken")
	if int(_batch["lost"]) > 0:
		parts.append(_lost_text())
	if count > 0:
		parts.append("%d incoming" % count)
	return "Under attack · " + " · ".join(parts)


func _sync_banner() -> void:
	var text := warning_text()
	_banner.visible = text != ""
	if text == "":
		return
	var view := get_viewport_rect().size
	_banner_text.text = text
	var wanted := _bold.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
	var width := minf(ceilf(wanted) + 34.0, view.x - 24.0)
	# A phone's pill takes a second line rather than cut the counts off.
	var two_lines := ceilf(wanted) + 34.0 > view.x - 24.0
	var height := 54.0 if two_lines else 36.0
	_banner_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if two_lines else TextServer.AUTOWRAP_OFF
	_banner_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var top := orders.hud.safe_top() + 72.0
	var left := roundf((view.x - width) * 0.5)
	_banner_back.position = Vector2(left - BANNER_PAD, top - BANNER_PAD)
	_banner_back.size = Vector2(width, height) + Vector2(BANNER_PAD, BANNER_PAD) * 2.0
	_banner_text.position = Vector2(left + 17.0, top)
	_banner_text.size = Vector2(width - 34.0, height)
	_banner_hit.position = Vector2(left, top)
	_banner_hit.size = Vector2(width, height)
	var material: ShaderMaterial = _banner_back.material
	material.set_shader_parameter("rect_size", _banner_back.size)
	material.set_shader_parameter("pill", Vector2(width, height))
	# battle-warning-pulse: the ring spreads to 6 px and back every 1.2 s.
	var phase := fmod(Time.get_ticks_msec() / 1200.0, 1.0)
	material.set_shader_parameter("beat", 0.5 - 0.5 * cos(phase * TAU))
	material.set_shader_parameter("hot", 1.0 if _banner_hit.is_hovered() else 0.0)


func _own(x: int, y: int) -> bool:
	var wx := posmod(x, world.width)
	var wy := posmod(y, world.height)
	return session.territory.owners[world.index_of(wx, wy)] == session.self_empire()


## An enemy flag within four tiles of our land (hostileMusterNearBorder):
## [distance, marching on us], or empty.
func _hostile(index: int, muster: Dictionary) -> Array:
	var owner := String(muster.get("ownerId", ""))
	if owner == "" or _friendly(owner) or String(session.tile(index).get("ownerId", "")) == session.self_id:
		return []
	var x := index % world.width
	var y := index / world.width
	for ring in range(1, HOSTILE_RADIUS + 1):
		for d in range(-ring, ring + 1):
			if _own(x + d, y - ring) or _own(x + d, y + ring) or _own(x - ring, y + d) or _own(x + ring, y + d):
				var marching := String(muster.get("mode", "")) == "MARCH" and muster.has("targetX") and muster.has("targetY") and _own(int(muster["targetX"]), int(muster["targetY"]))
				return [ring, marching]
	return []


static func hostile_detail(name: String, mode: String, distance: int, marching: bool) -> String:
	var where := "right on your border" if distance <= 1 else "%d tiles from your border" % distance
	if marching:
		return "%s's muster flag is marching on your land." % name
	if mode == "ADVANCE":
		return "%s's muster flag is set to Advance, %s." % [name, where]
	if mode == "MARCH":
		return "%s's muster flag is marching, %s." % [name, where]
	return "%s is mustering troops %s." % [name, where]


## persistentAlertsForState: each {index, kind, hostile?}.
func _recompute() -> void:
	_alerts = []
	var planned := {}
	for entry: Variant in orders.state.dev_queue():
		if entry is Dictionary and String(entry.get("kind", "")) == "SETTLE":
			planned[String(entry.get("tileKey", ""))] = true
	for entry: Variant in orders.state.settles():
		if entry is Dictionary:
			planned["%d,%d" % [int(entry.get("x", -1)), int(entry.get("y", -1))]] = true
	for index: int in session.own_towns:
		var state := session.tile(index)
		var town: Variant = state.get("town")
		var key := "%d,%d" % [index % world.width, index / world.width]
		if town is Dictionary and String(state.get("ownershipState", "")) == "FRONTIER" and not planned.has(key):
			_alerts.append({"index": index, "kind": "town_ungarrisoned"})
		if town is Dictionary and String(state.get("ownershipState", "")) == "SETTLED" and String(town.get("populationTier", "")) != "SETTLEMENT" and town.get("isFed") is bool and not bool(town["isFed"]) and float(town.get("goldPerMinute", 0)) <= 0.001 and float(town.get("populationGrowthPerMinute", 0)) <= 0.001:
			_alerts.append({"index": index, "kind": "town_unfed"})
	var hostiles: Array = []
	for index: int in orders.state.flags:
		var muster: Dictionary = orders.state.flags[index]
		if String(muster.get("ownerId", "")) == session.self_id:
			_alerts.append({"index": index, "kind": "muster_active"})
			continue
		var near := _hostile(index, muster)
		if not near.is_empty():
			var owner := String(muster["ownerId"])
			var name := session.name_of(owner)
			var flag := {"index": index, "kind": "hostile_muster", "owner": owner, "name": name if name != "" else "An enemy empire", "mode": String(muster.get("mode", "HOLD")), "distance": int(near[0]), "marching": bool(near[1])}
			_alerts.append(flag)
			hostiles.append(flag)
	var waypoints := orders.state.waypoints()
	if not waypoints.is_empty() and not orders.state.waypoint_status.is_empty() and String(orders.state.waypoint_status[0][0]).begins_with("Paused") and not orders.state.waypoint_route.is_empty():
		_alerts.append({"index": int(orders.state.waypoint_route[0]), "kind": "waypoint_manpower_paused"})
	_announce(hostiles)


static func _rank(flag: Dictionary) -> int:
	return 0 if bool(flag["marching"]) else (2 if String(flag["mode"]) == "HOLD" else 1)


## createHostileMusterAnnouncer: one notice per flag, again when it turns
## more threatening; silent for the first 15 s after login.
func _announce(flags: Array) -> void:
	var now := float(Time.get_ticks_msec())
	var silent := now - _started_at < WARMUP_MS
	var pending: Array = []
	for flag: Dictionary in flags:
		var key := "%s@%d" % [flag["owner"], int(flag["index"])]
		var tracked: Dictionary = _tracked.get(key, {"rank": -1})
		tracked["seen"] = now
		if int(tracked["rank"]) < 0 or _rank(flag) < int(tracked["rank"]):
			pending.append(flag)
			tracked["rank"] = _rank(flag)
		else:
			tracked["rank"] = _rank(flag)
		_tracked[key] = tracked
	for key: String in _tracked.keys():
		if now - float(_tracked[key]["seen"]) > HOSTILE_MEMORY_MS:
			_tracked.erase(key)
	if pending.is_empty() or silent:
		return
	pending.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return _rank(a) < _rank(b) or (_rank(a) == _rank(b) and int(a["distance"]) < int(b["distance"])))
	var lead: Dictionary = pending[0]
	var detail := hostile_detail(String(lead["name"]), String(lead["mode"]), int(lead["distance"]), bool(lead["marching"]))
	var title := "Enemy muster flag near your border" if pending.size() == 1 else "%d enemy muster flags near your border" % pending.size()
	session._note("%s · %s" % [title, detail if pending.size() == 1 else "Closest threat: " + detail], "combat", int(lead["index"]))


func _process(delta: float) -> void:
	_sync_banner()
	var now := float(Time.get_ticks_msec())
	if now - _computed_at >= RECOMPUTE_MS:
		_computed_at = now
		_recompute()
	queue_redraw()


func _distance_sq(index: int) -> float:
	var dx := absf(index % world.width + 0.5 - orders.rig.focus.x)
	var dy := absf(index / world.width + 0.5 - orders.rig.focus.z)
	dx = minf(dx, world.width - dx)
	dy = minf(dy, world.height - dy)
	return dx * dx + dy * dy


## drawPersistentAlertLocators: up to three pins on the screen edge, two of
## them kept for enemy flags.
func _draw() -> void:
	_pins = []
	if _alerts.is_empty():
		return
	var view := get_viewport_rect().size
	var camera := orders.rig.camera
	var sorted := _alerts.duplicate()
	sorted.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return _distance_sq(int(a["index"])) < _distance_sq(int(b["index"])))
	var priority: Array = []
	var others: Array = []
	for alert: Dictionary in sorted:
		var at_world: Vector3 = orders.map.ground(int(alert["index"]))
		var behind := camera.is_position_behind(at_world)
		var at := camera.unproject_position(at_world)
		if behind:
			at = view - at
		elif Rect2(Vector2(PIN_MARGIN, PIN_MARGIN), view - Vector2(PIN_MARGIN, PIN_MARGIN) * 2.0).has_point(at):
			continue
		var entry := {"alert": alert, "at": at}
		if String(alert["kind"]) == "hostile_muster":
			priority.append(entry)
		else:
			others.append(entry)
	var picked: Array = (priority.slice(0, RESERVED) + others + priority.slice(RESERVED)).slice(0, SLOTS)
	var alpha := 0.78 + sin(Time.get_ticks_msec() / 260.0) * 0.12
	for entry: Dictionary in picked:
		var kind := String(entry["alert"]["kind"])
		var centre := view * 0.5
		var d: Vector2 = entry["at"] - centre
		if d.length() < 0.001:
			d = Vector2(0, -1)
		var scale_x := INF if d.x == 0.0 else absf(((view.x - PIN_INSET - centre.x) if d.x > 0.0 else (PIN_INSET - centre.x)) / d.x)
		var scale_y := INF if d.y == 0.0 else absf(((view.y - PIN_INSET - centre.y) if d.y > 0.0 else (PIN_INSET - centre.y)) / d.y)
		var edge := (centre + d * minf(scale_x, scale_y)).clamp(Vector2(PIN_INSET, PIN_INSET), view - Vector2(PIN_INSET, PIN_INSET))
		_pins.append({"index": int(entry["alert"]["index"]), "at": edge})
		_draw_pin(edge, d.angle(), PIN_RED if kind == "hostile_muster" else PIN_GOLD, kind in ["muster_active", "hostile_muster"], alpha)


func _draw_pin(at: Vector2, angle: float, stroke: Color, swords: bool, alpha: float) -> void:
	var points := PackedVector2Array()
	points.append(Vector2(PIN_RADIUS * (1.0 + TIP_LENGTH), 0).rotated(angle) + at)
	for step in 33:
		var a := TIP_HALF_ANGLE + (TAU - 2.0 * TIP_HALF_ANGLE) * step / 32.0
		points.append(Vector2(cos(a), sin(a)).rotated(angle) * PIN_RADIUS + at)
	draw_colored_polygon(points, Color(PIN_FILL, PIN_FILL.a * alpha))
	points.append(points[0])
	draw_polyline(points, Color(stroke, stroke.a * alpha), 2.5, true)
	if not swords:
		var size := int(PIN_RADIUS * 1.1)
		var width := _bold.get_string_size("!", HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
		var base := at + Vector2(-width * 0.5, (_bold.get_ascent(size) - _bold.get_descent(size)) * 0.5)
		draw_string(_bold, base + Vector2(0, PIN_RADIUS * 0.05), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(0, 0, 0, 0.6 * alpha))
		draw_string(_bold, base + Vector2(0, PIN_RADIUS * 0.02), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(GLYPH, alpha))
		return
	var s := PIN_RADIUS * 0.5
	for layer in 2:
		var ink := Color(0, 0, 0, 0.6 * alpha) if layer == 0 else Color(GLYPH, alpha)
		var blade := maxf(3.0, s * 0.3) if layer == 0 else maxf(1.5, s * 0.16)
		var guard := maxf(2.5, s * 0.25) if layer == 0 else blade
		for flip: float in [1.0, -1.0]:
			var f := Vector2(flip, 1.0)
			draw_line(at + Vector2(-0.55, -0.55) * s * f, at + Vector2(0.55, 0.55) * s * f, ink, blade, true)
			var tip := PackedVector2Array([at + Vector2(-0.55, -0.55) * s * f, at + Vector2(-0.3, -0.55) * s * f, at + Vector2(-0.55, -0.3) * s * f])
			if layer == 0:
				tip.append(tip[0])
				draw_polyline(tip, Color(0, 0, 0, 0.5 * alpha), blade, true)
			else:
				draw_colored_polygon(tip, ink)
			var hilt := Vector2(-0.42, -0.42) * s * f
			var across := Vector2(0.16 * s, 0).rotated(-PI / 4.0) * f
			draw_line(at + hilt - across, at + hilt + across, Color(0, 0, 0, 0.5 * alpha) if layer == 0 else ink, guard, true)


## A tap on a pin jumps to its tile (focusPersistentAlertAtPointer).
func _input(event: InputEvent) -> void:
	var pressed: bool = (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed) or (event is InputEventScreenTouch and event.pressed)
	if not pressed or _pins.is_empty() or strike.visible:
		return
	var best := -1
	var best_distance := INF
	for pin: Dictionary in _pins:
		var distance: float = (Vector2(event.get("position")) - Vector2(pin["at"])).length()
		if distance <= PIN_RADIUS + 8.0 and distance < best_distance:
			best = int(pin["index"])
			best_distance = distance
	if best >= 0:
		go_to(best)
		get_viewport().set_input_as_handled()
