class_name OrdersSheet
extends Node
## The flag's Orders sheet and the march commitment sheet, as the web
## client's effort card (client-muster-orders-sheet.ts,
## client-arrow-gesture-confirm-sheet.ts,
## client-effort-confirm-sheet-style.css): a 300 px ink card with a brass
## edge at the bottom right, segmented switches lit gold when chosen.

const EDGE := Color("8a6f35")
const INK := Color(0.059, 0.051, 0.039, 0.94)
const GOLD := Color("d9b25c")
const GOLD_HI := Color("f0cf82")
const SOFT := Color("bda880")
const MUTED := Color("a8997c")
const TEXT := Color("ece2cc")
const WELL := Color("16130e")
const LINE := Color("3a3125")
## id, name, line, attacks, mode, focus (musterOrderChoices).
const CHOICES := [
	["stay", "Stay", "Keeps its manpower here, staged for your next attack. Attacks nothing on its own.", false, "HOLD", "NONE"],
	["hold", "Hold the border", "Stays here and retakes enemy frontier within 3 steps. Never attacks settled land.", true, "HOLD", "BORDER"],
	["advance", "Clear nearby", "Attacks Insurgents and enemies within 10 steps, nearest first, then holds. Works while you are away, until the flag is 2 days old.", true, "ADVANCE", "NONE"],
	["towns", "Take towns", "Pushes toward the nearest enemy town you know of. With none, digs into one enemy House's land to find one.", true, "ADVANCE", "TOWNS"],
	["losses", "Inflict losses", "Hits one House's muster flags, relay beacons and supply lines first, digging into its land to find them.", true, "ADVANCE", "LOSSES"],
]
const PRESETS := [["normal", "Normal", 1.0], ["extra", "Extra", 1.5], ["double", "Double", 2.0]]
const HOUSE_REACH := 10

var orders: Orders
var session: LiveSession
var world: WorldData
var _card := PanelContainer.new()
var _body := HudKit.column(12)
var _flag := -1
var _target := -1
var _order := ""
var _preset := "normal"
var _house := ""
var _houses: Array = []
var _spend := 0
var _commit := 60
var _go := Callable()
## The server's base odds for the open march (ATTACK_PREVIEW march: true), or -1.
var _march_odds := -1.0
var _march_line: Label
var _march_notes: AttackSheetNotes
## The march preview's defender breakdown carried the siege row: 1, 0, or -1 before it lands.
var _march_besieged := -1
## Worked out once as the March sheet opens: route steps (-1: none), the claims on the way with their prices, the Integrity line.
var _route_steps := 0
var _claims: Array = []
var _claim_prices: Array = []
var _integrity := ""
var _travel: Array = []


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	_card.visible = false
	_card.add_theme_stylebox_override("panel", HudKit.box(INK, EDGE, 14))
	_card.add_child(_body)
	hub.hud.add_child(_card)
	hub.hud.blockers.append(_card)
	_card.get_viewport().size_changed.connect(_place)
	session.attack_preview.connect(_on_preview)


func close() -> void:
	_card.visible = false
	_flag = -1
	AmbientOrderMarks.clear_preview()


func open_orders(flag: int) -> void:
	var muster: Dictionary = orders.state.flags.get(flag, {})
	_flag = flag
	_target = -1
	var mode := String(muster.get("mode", "HOLD"))
	var focus := String(muster.get("focus", ""))
	_order = "" if mode == "MARCH" else (("hold" if focus == "BORDER" else "stay") if mode == "HOLD" else ("towns" if focus == "TOWNS" else ("losses" if focus == "LOSSES" else "advance")))
	_preset = "normal"
	if (mode == "ADVANCE" or focus == "BORDER") and muster.has("commitManpower"):
		_preset = ""
		for preset: Array in PRESETS:
			if orders.state.preset_amount(preset[2]) == int(muster["commitManpower"]):
				_preset = preset[0]
	_commit = int(muster.get("commitManpower", 60))
	_houses = _rival_houses(flag)
	_house = String(muster.get("focusOwnerId", "")) if String(muster.get("focusOwnerId", "")) in _houses else (String(_houses[0]) if not _houses.is_empty() else "")
	var cap := orders.state.flag_cap(int(muster.get("capLevel", 0)))
	_spend = int(muster.get("spendCap", 0)) if float(muster.get("spendCap", 0)) < cap else 0
	_paint()


func open_march(flag: int, target: int) -> void:
	_flag = flag
	_target = target
	_march_odds = -1.0
	_march_besieged = -1
	_commit = _march_floor()
	_read_march()
	# client-march-win-chance-preview.ts: the server scores the march's target, unless nothing can reach it.
	if _route_steps >= 0:
		session.send("ATTACK_PREVIEW", {"fromX": flag % world.width, "fromY": flag / world.width, "toX": target % world.width, "toY": target / world.width, "march": true, "requestId": "march:%d" % target})
	_paint()


func _on_preview(body: Dictionary) -> void:
	if String(body.get("requestId", "")) != "march:%d" % _target or not _card.visible:
		return
	_march_odds = float(body["winChance"]) if bool(body.get("valid", true)) and body.has("winChance") else -1.0
	var defender: Variant = body.get("defender")
	_march_besieged = -1
	if _march_odds >= 0.0 and defender is Dictionary:
		_march_besieged = 0
		for entry: Variant in defender.get("battle", []):
			if entry is Dictionary and String(entry.get("label", "")) == "Besieged":
				_march_besieged = 1
	_refresh_march()
	if _march_line != null and is_instance_valid(_march_line):
		_place()


func _refresh_march() -> void:
	if _march_line != null and is_instance_valid(_march_line):
		_march_line.text = _march_win_line()
	if _march_notes != null and is_instance_valid(_march_notes):
		_march_notes.show_notes(_march_note())


## The route, claims and Integrity change of the march (client-arrow-gesture-confirm-sheet.ts).
func _read_march() -> void:
	var way := OrdersMarchRoute.path_to(session, world, orders.state.bridges, _flag, _target).map(_point)
	_route_steps = way.size() if not way.is_empty() or _flag == _target else -1
	var tile_at := func(x: int, y: int) -> Dictionary: return session.tile(y * world.width + x)
	var sea_at := func(x: int, y: int) -> bool: return OrdersMarchRoute.unseen_sea(session, world, y * world.width + x)
	_claims = MarchNotes.claim_tiles(way if not way.is_empty() else MarchNotes.straight_line(_point(_flag), _point(_target), Vector2i(world.width, world.height)), tile_at, sea_at)
	_travel = MarchNotes.travel(_point(_flag), way, session.self_id, func(x: int, y: int) -> String: return String(session.tile(y * world.width + x).get("ownerId", "")), Vector2i(world.width, world.height))
	_claim_prices = _claims.map(func(point: Vector2i) -> float: return float(orders.state.route.expand_cost(point.y * world.width + point.x)))
	_integrity = MarchTruth.integrity_line(session.player, HudPanelIntegrityShape.new(session), _claims + _fights() + [_point(_target)])


## The enemy tiles the arrow crosses.
func _fights() -> Array:
	var owner_at := func(x: int, y: int) -> String: return String(session.tile(y * world.width + x).get("ownerId", ""))
	return MarchNotes.fight_tiles(_point(_flag), _point(_target), session.self_id, owner_at)


## floorForTarget: a garrisoned target's fort requirement, else the generic attack cost.
func _march_floor() -> int:
	if String(session.tile(_target).get("ownershipState", "")) == "SETTLED":
		return orders.state.route.muster_for(_target)
	return int(OrdersState.ATTACK_COST)


## What the fights on the way take and what is left for the target (client-march-budget.ts).
func march_budget() -> Dictionary:
	var way := _fights().filter(func(point: Vector2i) -> bool: return point != _point(_target)).map(func(point: Vector2i) -> int: return point.y * world.width + point.x)
	var muster: Dictionary = session.tile(_flag).get("muster", {})
	var held := float(muster.get("amount", 0)) if String(muster.get("ownerId", "")) == session.self_id else 0.0
	var claims: float = _claim_prices.reduce(func(sum: float, price: float) -> float: return sum + ceilf(price), 0.0)
	var pool := maxf(0.0, float(session.player["manpower"]) - claims) if session.player.has("manpower") else -1.0
	return MarchBudget.plan(way, _target, float(_commit), held, pool, session.tile, orders.launch.gate.floor_for, session.now_ms())


func _march_odds_model() -> MarchOdds:
	var hills := func(index: int) -> bool: return world.hills[index] == 1 and world.terrain[index] == WorldData.TERRAIN_LAND
	return MarchOdds.new(session.self_id, world.width, world.height, session.tile, hills, orders.state.flags)


## client-win-chance-paint-trigger.ts describeMarchWinChance: the web's own
## estimate shows at once; the server's march odds replace its base once they
## land. The claim-cost line follows (claimCostNote).
func _march_win_line() -> String:
	if _route_steps < 0:
		return MarchTruth.ODDS_UNKNOWN
	var state := session.tile(_target)
	var owner := String(state.get("ownerId", ""))
	if owner == "" or owner == session.self_id:
		return "The target isn't enemy-held — win chances show on enemy tiles along the arrow"
	var now := session.now_ms()
	var floor_mp := float(_march_floor())
	var model := _march_odds_model()
	var left := float(march_budget()["left"])
	var chance := model.chance(_target, left, floor_mp, now, _march_odds)
	var besieged: bool = _march_besieged == 1 if _march_odds >= 0.0 and _march_besieged >= 0 else model.besieged(_target)
	var effort := "commits %d manpower" % int(left) if MarchOdds.eligible(state, now) else "extra manpower doesn't change the odds here"
	return "Win chance %d%%%s at %s · %s%s" % [int(floor(chance * 100.0 + 0.5)), " · Besieged" if besieged else "", orders.state.at(_target), effort, _claim_note()]


func _point(index: int) -> Vector2i:
	return Vector2i(index % world.width, index / world.width)


func _claim_note() -> String:
	return MarchNotes.claim_line(_claim_prices, float(orders.state.route.expand_cost(_target)))


## The march's draw on the pool, Integrity after it, then marchSheetNote: nearby-war growth, launch-tile risk, flag fill time.
func _march_note() -> String:
	if _route_steps < 0:
		return ""
	var points: Array = [_point(_flag)]
	points.append_array(_fights())
	points.append(_point(_target))
	var towns: Array = []
	for index: int in session.own_towns:
		if String(session.tile(index).get("ownershipState", "")) == "SETTLED":
			towns.append(_point(index))
	var grows: bool = MarchNotes.CITADEL_RESERVES in session.player.get("domainIds", [])
	var growth := MarchNotes.growth_line(towns, points, grows)
	var pool := float(session.player["manpower"]) if session.player.has("manpower") else -1.0
	var muster: Dictionary = session.tile(_flag).get("muster", {})
	var held := float(muster.get("amount", 0)) if String(muster.get("ownerId", "")) == session.self_id else 0.0
	var note := MarchNotes.sheet_note(session.self_id, muster, float(_commit), pool, float(session.player.get("manpowerCap", 0)), String(session.tile(_target).get("ownerId", "")), _march_odds, growth, _march_stakes(), _fights().any(func(point: Vector2i) -> bool: return point != _point(_target)), _travel)
	var fought := String(session.tile(_target).get("ownerId", "")) not in ["", session.self_id]
	var need := MarchTruth.pool_need(_commit, held, _claim_prices)
	var draw := MarchTruth.pool_line(need, pool)
	var short := pool >= 0.0 and need > pool
	var head := AttackSheetNotes.compose([MarchBudget.line(march_budget(), fought), "" if short else draw, AttackSheetNotes.reach_line(session, [session.tile(_target)]) if fought else ""], [draw if short else "", _integrity], [])
	return "\n".join([head, note].filter(func(line: String) -> bool: return line != ""))


func _march_stakes() -> String:
	var tile_at := func(x: int, y: int) -> Dictionary: return session.tile(y * world.width + x)
	return MarchStakes.line(session.self_id, _fights() + [_point(_target)], Vector2i(world.width, world.height), tile_at, orders.select.confirm.building_name, session.now_ms())


## Rival Houses with land in sight within 10 tiles of the flag
## (client-muster-order-houses.ts): not us, allies, truces or Insurgents.
func _rival_houses(flag: int) -> Array:
	var out: Array = []
	var skip := {session.self_id: true}
	for ally: Variant in session.social.get("allies", []):
		skip[String(ally)] = true
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary:
			for key: String in ["playerAId", "playerBId", "otherPlayerId"]:
				skip[String(truce.get(key, ""))] = true
	var x := flag % world.width
	var y := flag / world.width
	for dy in range(-HOUSE_REACH, HOUSE_REACH + 1):
		for dx in range(-HOUSE_REACH, HOUSE_REACH + 1):
			if world.in_bounds(x + dx, y + dy):
				var owner := String(session.tile(world.index_of(x + dx, y + dy)).get("ownerId", ""))
				if owner != "" and not skip.has(owner) and not owner.begins_with("barbarian") and owner not in out:
					out.append(owner)
	return out


func _section(label: String, readout := "") -> VBoxContainer:
	var section := HudKit.column(6)
	var head := HudKit.row(8)
	var name := HudKit.label(label.to_upper(), HudKit.title_font, 10, GOLD)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(name)
	if readout != "":
		head.add_child(HudKit.mono(readout, SOFT, 11))
	section.add_child(head)
	_body.add_child(section)
	return section


func _text(text: String, color: Color, size := 13) -> Label:
	var label := HudKit.label(text, HudKit.body_font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size.x = 200
	return label


## One segment of a switch; `small` is the figure under the name.
func _segment(name: String, small: String, on: bool, disabled: bool, pick: Callable, boxed := false) -> Button:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.text = name.to_upper() + ("\n" + small if small != "" else "")
	button.disabled = disabled
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.custom_minimum_size = Vector2(0, 44)
	button.add_theme_font_override("font", HudKit.title_font)
	button.add_theme_font_size_override("font_size", 11)
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var lit := HudKit.box(Color("32281a"), GOLD, 4)
	var plain := HudKit.box(Color.TRANSPARENT, LINE if boxed else Color.TRANSPARENT, 4)
	for look: String in ["normal", "hover", "pressed", "disabled"]:
		button.add_theme_stylebox_override(look, lit if on else plain)
	button.add_theme_color_override("font_color", GOLD_HI if on else SOFT)
	button.add_theme_color_override("font_hover_color", GOLD_HI if on else TEXT)
	button.add_theme_color_override("font_pressed_color", GOLD_HI)
	button.add_theme_color_override("font_disabled_color", Color(MUTED, 0.45))
	button.pressed.connect(pick)
	return button


func _well(parent: Control) -> HBoxContainer:
	var well := PanelContainer.new()
	well.add_theme_stylebox_override("panel", HudKit.box(WELL, LINE, 3))
	var row := HudKit.row(3)
	well.add_child(row)
	parent.add_child(well)
	return row


func _slider(parent: Control, low: float, high: float, step: float, value: float, moved: Callable) -> void:
	var slider := HSlider.new()
	slider.min_value = low
	slider.max_value = maxf(high, low)
	slider.step = step
	slider.value = value
	slider.custom_minimum_size.y = 28
	slider.focus_mode = Control.FOCUS_NONE
	slider.value_changed.connect(moved)
	parent.add_child(slider)


## Presses the sheet's confirm button (test flag --orders-do=go).
func confirm() -> void:
	if _card.visible and _go.is_valid():
		_go.call()


## `gate` ({} or MarchTruth.go_gate) holds the button behind its reason and override.
func _actions(go_text: String, ready: bool, confirm: Callable, gate := {}) -> void:
	var row := HudKit.row(8)
	var cancel := HudKit.button("Cancel", false)
	cancel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cancel.pressed.connect(close)
	row.add_child(cancel)
	var go := HudKit.button(go_text, true)
	go.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	go.disabled = not ready
	row.add_child(go)
	_go = confirm if ready else Callable()
	if not gate.is_empty():
		var hold := OrdersGoGate.new(go)
		hold.update(gate)
		_body.add_child(hold)
		_go = func() -> void:
			if hold.allows_go():
				confirm.call()
	if _go.is_valid():
		go.pressed.connect(_go)
	_body.add_child(row)


func _paint() -> void:
	for child in _body.get_children():
		_body.remove_child(child)
		child.queue_free()
	if _target >= 0:
		_paint_march()
	else:
		_paint_orders()
	_card.visible = true
	_place.call_deferred()
	# Wrapped lines only know their height once the width is set.
	get_tree().create_timer(0.05).timeout.connect(_place)


func _place() -> void:
	if not _card.visible:
		return
	var view := _card.get_viewport_rect().size
	# 300 px at the bottom right; edge to edge with 12 px under 480 px.
	var margin := 12.0 if view.x <= 480.0 else 16.0
	var width := view.x - margin * 2.0 if view.x <= 480.0 else minf(300.0, view.x - 32.0)
	_card.size = Vector2(width, 0)
	_card.reset_size()
	_card.size.x = width
	_card.position = Vector2(view.x - width - margin, view.y - _card.size.y - margin)


func _paint_orders() -> void:
	var x := _flag % world.width
	var y := _flag / world.width
	_body.add_child(HudKit.label("Orders · flag (%d, %d)" % [x, y], HudKit.title_font, 15, GOLD_HI))
	_body.add_child(_text(orders.state.flag_status(_flag), MUTED))
	var picker := HFlowContainer.new()
	picker.add_theme_constant_override("h_separation", 6)
	picker.add_theme_constant_override("v_separation", 6)
	var picked: Array = []
	for choice: Array in CHOICES:
		var id: String = choice[0]
		var blocked: bool = id == "losses" and _houses.is_empty()
		if id == _order:
			picked = choice
		var segment := _segment(choice[1], "", id == _order, blocked, func() -> void:
			_order = id
			_paint(), true)
		segment.size_flags_horizontal = Control.SIZE_FILL
		# .muster-order: flex 1 1 30%, so three to a row, then two wider ones; 40 px tall, Cinzel 13.
		var view := _card.get_viewport_rect().size
		var inner := (view.x - 24.0 if view.x <= 480.0 else minf(300.0, view.x - 32.0)) - 28.0
		segment.custom_minimum_size = Vector2(floorf((inner - 12.0) / 3.0) if picker.get_child_count() < 3 else floorf((inner - 6.0) / 2.0), 40.0)
		segment.add_theme_font_size_override("font_size", 13)
		for look: String in ["normal", "hover", "pressed", "disabled"]:
			segment.add_theme_stylebox_override(look, HudKit.box(Color("2a2216") if id == _order else WELL, GOLD if id == _order else LINE, 4))
		segment.tooltip_text = "No rival House's land in reach" if blocked else String(choice[2])
		picker.add_child(segment)
	_body.add_child(picker)
	_body.add_child(_text(String(picked[2]) if not picked.is_empty() else "Pick what the flag does on its own.", SOFT, 12))
	AmbientOrderMarks.clear_preview() if _order == "" else AmbientOrderMarks.set_preview(orders, _flag, _order, _house if _order == "losses" else String(orders.state.flags.get(_flag, {}).get("focusOwnerId", "")))  # M41 order marks on the map
	if _order != "":
		_body.add_child(_preview_line(OrdersFlagMenu.order_line(orders, _flag, _order, _house if _order == "losses" else String(orders.state.flags.get(_flag, {}).get("focusOwnerId", "")))))
	if _order == "losses" and not _houses.is_empty():
		var houses := _well(_section("Target House"))
		for id: String in _houses:
			houses.add_child(_segment(session.name_of(id), "", id == _house, false, func() -> void:
				_house = id
				_paint()))
	if not picked.is_empty() and bool(picked[3]):
		var effort := _section("Effort per attack")
		var presets := _well(effort)
		for preset: Array in PRESETS:
			var key: String = preset[0]
			presets.add_child(_segment(preset[1], "%d MP" % orders.state.preset_amount(preset[2]), key == _preset, false, func() -> void:
				_preset = key
				_paint()))
		effort.add_child(_text(_effort_line(), MUTED, 12))
	var cap := orders.state.flag_cap(int(orders.state.flags.get(_flag, {}).get("capLevel", 0)))
	if cap > 0:
		var top := int(ceil(cap / 10.0)) * 10
		var spend := _section("Spend", "Up to %d MP" % _spend if _spend > 0 and _spend < cap else "No limit")
		var readout: Label = spend.get_child(0).get_child(1)
		_slider(spend, minf(60.0, cap), top, 10.0, _spend if _spend > 0 else top, func(value: float) -> void:
			_spend = int(value) if value < cap else 0
			readout.text = "Up to %d MP" % _spend if _spend > 0 else "No limit")
	var waiting := "Pick an order" if _order == "" else ("Pick a House" if _order == "losses" and _house == "" else "")
	_actions(waiting if waiting != "" else "Set orders", waiting == "", _send_orders)


## .muster-order-preview: what the picked order goes after, behind a red rule.
func _preview_line(text: String) -> PanelContainer:
	var box := PanelContainer.new()
	var rule := StyleBoxFlat.new()
	rule.bg_color = Color.TRANSPARENT
	rule.border_width_left = 2
	rule.border_color = Color("e8573f")
	rule.content_margin_left = 8
	box.add_theme_stylebox_override("panel", rule)
	box.add_child(_text(text, Color("f3e7cf"), 12))
	return box


## client-muster-advance-effort.ts describeAdvanceEffort.
func _effort_line() -> String:
	if _preset == "":
		return "Keeps its current %d MP per attack." % _commit
	for preset: Array in PRESETS:
		if preset[0] == _preset:
			var amount := orders.state.preset_amount(preset[2])
			if _preset == "normal":
				return "Each auto-attack commits just its target's floor (%d manpower on an unfortified tile)." % amount
			return "Each auto-attack commits %s× its target's floor (%d manpower on an unfortified tile). The flag saves up the full amount, growing to hold it, before attacking." % [str(preset[2]).trim_suffix(".0"), amount]
	return ""


func _send_orders() -> void:
	for choice: Array in CHOICES:
		if choice[0] != _order:
			continue
		var fields := {"mode": choice[4], "focus": choice[5], "spendCap": _spend}
		if _order == "losses":
			fields["focusOwnerId"] = _house
		if bool(choice[3]):
			var commit := _commit
			for preset: Array in PRESETS:
				if preset[0] == _preset:
					commit = orders.state.preset_amount(preset[2])
			fields["commitManpower"] = commit
		session.tile_command("SET_MUSTER", _flag, fields)
	close()


func _paint_march() -> void:
	var floor_cost := _march_floor()
	var top := maxi(floor_cost, int(session.player.get("manpowerCap", 0)))
	_body.add_child(HudKit.label("Commit march to (%d, %d)" % [_target % world.width, _target / world.width], HudKit.title_font, 15, GOLD_HI))
	_body.add_child(_text("From (%d, %d)" % [_flag % world.width, _flag / world.width], MUTED))
	var section := _section("Commit", "%d MP" % _commit)
	var readout: Label = section.get_child(0).get_child(1)
	# .effort-confirm-info: mono 12, under the slider.
	_march_line = HudKit.mono(_march_win_line(), TEXT, 12)
	_march_line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_march_line.custom_minimum_size.x = 200
	_slider(section, floor_cost, top, 10.0, _commit, func(value: float) -> void:
		_commit = int(value)
		readout.text = "%d MP" % _commit
		_refresh_march())
	_body.add_child(_march_line)
	# .effort-confirm-note: the fill time and risk lines under the info line.
	_march_notes = AttackSheetNotes.new()
	_march_notes.custom_minimum_size.x = 200
	_march_notes.show_notes(_march_note())
	_body.add_child(_march_notes)
	_actions("Go", true, func() -> void:
		session.tile_command("SET_MUSTER", _flag, {"mode": "MARCH", "targetX": _target % world.width, "targetY": _target / world.width, "commitManpower": _commit})
		orders.hud.toast("March sent: %d manpower from (%d, %d) to (%d, %d)" % [_commit, _flag % world.width, _flag / world.width, _target % world.width, _target / world.width], "", "info")
		close(), MarchTruth.go_gate(_route_steps))
