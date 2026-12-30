class_name OrdersBattleScreen
extends Control
## S12 Battle screen: you on the left, the defender on the right, the
## outcome in the bottom middle, in three states: the "ASSAULT" preview over
## the effort sheet (its Effort / Confirm attack / Back go to the sheet,
## which still sends), "BATTLE IN PROGRESS" (reopened from the tracker's
## "Battle at" row) and "RESOLVED" once that fight's result arrives.
## Confirm closes the screen with the camera on the target, where the result
## lands as a map marker. Ports client-hud-v2-battle.ts and
## client-hud-v2-battle-runtime.ts; look from client-hud-v2-town-battle.css
## `.v2b-*` and client-hud-v2-compact-screens.css.

## SETTLE_TIMEOUT_MS: how long to wait for a cleared fight's result.
const SETTLE_TIMEOUT_MS := 4000.0
const DEFENDER_ROLE := "DEFENDING"

var orders: Orders
var session: LiveSession
## {mode: preview|live|settling|result, target, defender, since, won,
## headline, detail, loss, odds (chance the strengths must explain)}
var battle := {}
## target index -> the locked fight from COMBAT_START.result
## {winChance, atkEff, defEff, defenderOwnerId}.
var snapshots := {}
## target index -> the preview breakdown seen at launch.
var _launch_breakdowns := {}
var _vignette: TextureRect
var _stage: Control
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	visible = false
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vignette = TextureRect.new()
	_vignette.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_vignette.texture = _vignette_texture()
	_vignette.stretch_mode = TextureRect.STRETCH_SCALE
	_vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_vignette)
	_stage = Control.new()
	_stage.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_stage.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_stage)
	hub.hud.add_child(self)
	hub.effort.closed.connect(_on_sheet_closed)
	session.raw.connect(_on_raw)
	get_viewport().size_changed.connect(render)


func is_open() -> bool:
	return visible


## onSheetOpened: Launch Attack from the tile bar opened the sheet.
func open_preview(target: int) -> void:
	var owner := String(session.tile(target).get("ownerId", ""))
	if owner == "":
		return
	battle = {"mode": "preview", "target": target, "defender": owner, "since": session.now_ms(), "confirmed": false}
	orders.effort.cover(true)
	_show()


## reopenLiveBattle: the tracker's "Battle at" row.
func open_live(target: int) -> void:
	if visible and int(battle.get("target", -1)) == target:
		return
	var snap: Dictionary = snapshots.get(target, {})
	var owner := String(session.tile(target).get("ownerId", snap.get("defenderOwnerId", "")))
	battle = {"mode": "live", "target": target, "defender": owner, "since": session.now_ms()}
	_show()


func close(keep_position := false) -> void:
	battle = {}
	visible = false
	if orders.effort.is_open():
		orders.effort.cover(false)
	if not keep_position:
		return


func _show() -> void:
	visible = true
	orders.hud.hide_tile()
	orders.fly_to(int(battle["target"]))
	render()


## The sheet closed: launched stays on the target tile, backed out returns.
func _on_sheet_closed(confirmed: bool) -> void:
	if battle.get("mode", "") != "preview":
		return
	close(confirmed)


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"COMBAT_START":
			var target := orders.state.index_of(body.get("target"))
			var result: Variant = body.get("result")
			if target >= 0 and result is Dictionary:
				snapshots[target] = result
			if target >= 0 and orders.launch.previews.has(target):
				_launch_breakdowns[target] = orders.launch.previews[target]
		"COMBAT_RESULT":
			var target := orders.state.index_of(body.get("target"))
			snapshots.erase(target)
			if visible and int(battle.get("target", -2)) == target and battle.get("mode", "") in ["live", "settling"]:
				var line := OrdersBattle.result_line(session, body).split(" · ", true, 1)
				battle["mode"] = "result"
				battle["won"] = bool(body.get("attackerWon", false))
				battle["headline"] = line[0]
				battle["detail"] = line[1] if line.size() > 1 else ""
				var delta := float(body.get("manpowerDelta", 0))
				battle["loss"] = -delta if delta < 0.0 else 0.0
				render()


func _fight() -> Dictionary:
	var target := int(battle.get("target", -1))
	for id: String in orders.state.captures:
		var capture: Dictionary = orders.state.captures[id]
		if int(capture["target"]) == target and capture["type"] != "EXPAND":
			return capture
	return {}


func _process(delta: float) -> void:
	if not visible:
		return
	_clock += delta
	if _clock < 0.4:
		return
	_clock = 0.0
	var mode := String(battle.get("mode", ""))
	if mode == "live" and _fight().is_empty():
		battle["mode"] = "settling"
		battle["since"] = session.now_ms()
	if battle.get("mode", "") == "settling" and session.now_ms() - float(battle["since"]) > SETTLE_TIMEOUT_MS:
		close()
		return
	if mode != "result":
		render()


func _unhandled_input(event: InputEvent) -> void:
	if not visible or not event.is_action_pressed("ui_cancel"):
		return
	# battleEscape: the sheet handles its own Esc while it is open.
	if orders.effort.is_open():
		return
	close()
	get_viewport().set_input_as_handled()


func _phone() -> bool:
	return get_viewport_rect().size.x <= 480.0


## A side: {name, color, initial, role, sub} (battleSides).
func _side(id: String, role: String, sub: String, fallback: String) -> Dictionary:
	var name := session.name_of(id) if id != "" else fallback
	if id == session.self_id and name == id:
		name = "You"
	var territory := orders.game.territory
	var color: Color = territory.colors[territory.empire_for(id)] if id != "" else HudKit.EDGE
	return {"name": name, "color": color, "initial": name.strip_edges().left(1).to_upper() if name.strip_edges() != "" else "?", "role": role, "sub": sub}


func _breakdown_for(target: int) -> Dictionary:
	var body: Dictionary = orders.launch.previews.get(target, _launch_breakdowns.get(target, {}))
	if body.is_empty() or not body.get("attacker") is Dictionary:
		return {}
	return {"winChance": float(body.get("winChance", 0)), "attacker": body["attacker"], "defender": body["defender"]}


## liveBattleBreakdown: the launch modifiers with the locked strengths.
func _live_breakdown(target: int) -> Dictionary:
	var snap: Dictionary = snapshots.get(target, {})
	if snap.is_empty() or not float(snap.get("atkEff", 0)) > 0.0:
		return _breakdown_for(target)
	var base := _breakdown_for(target)
	var flat := func(eff: float) -> Dictionary: return {"base": eff, "infrastructure": [], "battle": [], "effective": eff}
	var attacker: Dictionary = base["attacker"].duplicate(true) if not base.is_empty() else flat.call(float(snap["atkEff"]))
	var defender: Dictionary = base["defender"].duplicate(true) if not base.is_empty() else flat.call(float(snap.get("defEff", 0)))
	attacker["effective"] = float(snap["atkEff"])
	defender["effective"] = float(snap.get("defEff", 0))
	return OrdersBattleSide.matching_odds({"winChance": float(snap.get("winChance", 0)), "attacker": attacker, "defender": defender}, float(snap.get("winChance", -1)))


func render() -> void:
	if not visible or battle.is_empty():
		return
	for child in _stage.get_children():
		_stage.remove_child(child)
		child.queue_free()
	var target := int(battle["target"])
	var phone := _phone()
	var view := get_viewport_rect().size
	var tile := session.tile(target)
	var capture := _fight()
	var origin := int(capture.get("origin", -1))
	var you := _side(session.self_id, "YOU · ATTACKING", "From %s" % orders.state.at(origin) if origin >= 0 else "", "Empire")
	var them := _side(String(battle["defender"]), DEFENDER_ROLE, "Garrisoned" if String(tile.get("ownershipState", "")) == "SETTLED" else "Holding ground", "Defender")
	var mode := String(battle["mode"])
	var breakdown := {}
	var pct := -1
	if mode == "preview":
		var efforts := orders.effort.efforts()
		var chance := orders.launch.chance_at(target, orders.effort.commit())
		var info := orders.effort.info_text()
		var found := RegEx.create_from_string("(\\d+(?:\\.\\d+)?)\\s*%").search(info)
		pct = int(round(float(found.get_string(1)))) if found != null else (int(round(chance * 100.0)) if chance >= 0.0 else -1)
		breakdown = OrdersBattleSide.matching_odds(OrdersBattleSide.matching_odds(_breakdown_for(target), orders.launch.base_chance(target)), chance, "Effort")
		battle["odds"] = chance
		if bool(tile.get("fogged", false)):
			you["no_odds"] = OrdersBattleSide.OUT_OF_SIGHT
			them["no_odds"] = OrdersBattleSide.OUT_OF_SIGHT
		_layout(phone, view, _title(target), "ASSAULT", HudKit.MUTED, you, them, breakdown, OrdersBattlePanel.preview(self, pct, efforts, orders.effort.commit(), orders.effort.note_text(), phone))
		return
	breakdown = _live_breakdown(target)
	if mode == "result":
		_layout(phone, view, _title(target), "RESOLVED", HudKit.GREEN_HI if bool(battle.get("won", false)) else HudKit.AMBER, you, them, breakdown, OrdersBattlePanel.result(self, battle, phone))
		return
	var snap: Dictionary = snapshots.get(target, {})
	if snap.has("winChance"):
		pct = int(round(float(snap["winChance"]) * 100.0))
	var total := maxi(1, int(round((float(capture.get("resolvesAt", 0)) - float(capture.get("startAt", 0))) / 1000.0))) if not capture.is_empty() else 1
	var left := maxi(0, int(ceil((float(capture.get("resolvesAt", 0)) - session.now_ms()) / 1000.0))) if not capture.is_empty() else 0
	_layout(phone, view, _title(target), "BATTLE IN PROGRESS", HudKit.RED_HI, you, them, breakdown, OrdersBattlePanel.live(self, pct, left, total, phone))


## The tile panel's title without its "(x, y)".
func _title(target: int) -> String:
	var tile := session.tile(target)
	for key: String in ["townName", "name"]:
		if String(tile.get(key, "")) != "":
			return String(tile[key])
	var owner := String(tile.get("ownerId", battle.get("defender", "")))
	return session.name_of(owner) if owner != "" else "Battle"


func _layout(phone: bool, view: Vector2, title: String, phase: String, phase_color: Color, you: Dictionary, them: Dictionary, breakdown: Dictionary, panel: Control) -> void:
	var top := orders.hud.safe_top() if orders.hud.has_method("safe_top") else 0.0
	# .v2b-head
	var head := PanelContainer.new()
	var head_box := HudKit.box(HudKit.INK, HudKit.GILT, 6 if phone else 12)
	head_box.content_margin_left = 12 if phone else 40
	head_box.content_margin_right = 12 if phone else 40
	head_box.shadow_color = Color(0, 0, 0, 0.5)
	head_box.shadow_size = 12
	head.add_theme_stylebox_override("panel", head_box)
	var head_column := HudKit.column(1 if phone else 4)
	head_column.alignment = BoxContainer.ALIGNMENT_CENTER
	var phase_label := HudKit.label(phase, HudKit.mono_font, 11, phase_color)
	HudKit.track(phase_label, 1.98)
	var title_label := HudKit.label(title, HudKit.title_font, 17 if phone else 24, HudKit.GOLD)
	HudKit.track(title_label, 1.36 if phone else 1.92)
	var coords := HudKit.label(orders.state.at(int(battle["target"])), HudKit.body_font, 12 if phone else 14, HudKit.TAN)
	for label: Label in [phase_label, title_label, coords]:
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		head_column.add_child(label)
	head.add_child(head_column)
	_stage.add_child(head)
	head.reset_size()
	var head_width := view.x - 12.0 if phone else head.get_combined_minimum_size().x
	head.size = Vector2(head_width, 0)
	head.position = Vector2((view.x - head_width) * 0.5, top + 6.0 if phone else 22.0)
	# .v2b-panel
	_stage.add_child(panel)
	var panel_width := view.x if phone else 620.0
	panel.custom_minimum_size.x = panel_width
	panel.reset_size()
	var panel_height := minf(panel.get_combined_minimum_size().y, 290.0) if phone else panel.get_combined_minimum_size().y
	panel.size = Vector2(panel_width, panel_height)
	panel.position = Vector2((view.x - panel_width) * 0.5, view.y - panel_height - (0.0 if phone else 22.0))
	# .v2b-side: top 150, 360 wide, 28 from the edges; phone: under the head, half width each.
	var side_width := view.x * 0.5 - 9.0 if phone else 360.0
	var side_top := top + 84.0 if phone else 150.0
	var side_room := panel.position.y - side_top - 6.0
	for pair: Array in [[you, breakdown.get("attacker", {}), true], [them, breakdown.get("defender", {}), false]]:
		var card := OrdersBattleSide.card(pair[0], pair[1], pair[2], phone, side_width)
		var scroll := ScrollContainer.new()
		scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		scroll.add_child(card)
		_stage.add_child(scroll)
		var height := minf(card.get_combined_minimum_size().y, maxf(80.0, side_room))
		scroll.size = Vector2(side_width, height)
		var x := (6.0 if phone else 28.0) if pair[2] else view.x - side_width - (6.0 if phone else 28.0)
		scroll.position = Vector2(x, side_top)


## .v2b-vignette: radial, clear in the middle, dark at the edges.
func _vignette_texture() -> GradientTexture2D:
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.18, 0.62, 1.0])
	gradient.colors = PackedColorArray([Color(0.031, 0.027, 0.02, 0.05), Color(0.031, 0.027, 0.02, 0.05), Color(0.031, 0.027, 0.02, 0.8), Color(0.031, 0.027, 0.02, 0.8)])
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.46)
	texture.fill_to = Vector2(1.0, 0.46)
	texture.width = 256
	texture.height = 256
	return texture
