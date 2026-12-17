class_name OrdersRevealStats
extends Node
## "Reveal Empire Stats" on a rival House's tile (client-tile-action-logic.ts
## ~1408) and the Aether Tower dossier it opens
## (client-empire-intel/client-empire-intel.ts revealEmpireStatsDossierHtml,
## style.css .intel-*; at 900 px and under the phone rules).

const KICKER := Color(137 / 255.0, 226 / 255.0, 1.0, 0.88)
const LABEL := Color(150 / 255.0, 224 / 255.0, 1.0, 0.76)
const SUMMARY := Color(222 / 255.0, 238 / 255.0, 248 / 255.0, 0.82)
const DETAIL := Color(222 / 255.0, 238 / 255.0, 248 / 255.0, 0.72)

var orders: Orders
var session: LiveSession
var _shade := ColorRect.new()
var _modal := PanelContainer.new()
var _stats := {}


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	_shade.color = Color(1 / 255.0, 6 / 255.0, 12 / 255.0, 0.72)
	_shade.visible = false
	_shade.mouse_filter = Control.MOUSE_FILTER_STOP
	_shade.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed:
			close())
	_modal.visible = false
	_modal.z_index = 70
	_shade.z_index = 69
	hub.hud.add_child(_shade)
	hub.hud.add_child(_modal)
	hub.hud.blockers.append(_modal)
	hub.hud.blockers.append(_shade)
	_modal.get_viewport().size_changed.connect(_place)
	session.raw.connect(_on_raw)


func close() -> void:
	_modal.visible = false
	_shade.visible = false


## The row, with the web's label, detail and disabled reasons.
func row(index: int) -> Dictionary:
	var owner := String(session.tile(index).get("ownerId", ""))
	var targets: Array = session.player.get("activeRevealTargets", []) if session.player.get("activeRevealTargets") is Array else []
	var revealing := owner in targets
	var capable := session.has_tech("beacon-towers") or not targets.is_empty()
	var wait := _tower_wait(index)
	var reason := "Requires Augury Office" if not capable else ("Cancel reveal first" if revealing else ("Tower out of shots · next in %s" % HudScreenBase.span(wait) if wait > 0.0 else ""))
	return {"id": "reveal_empire_stats", "label": "Reveal Empire Stats", "detail": "Free • one-shot empire intel • 1 tower shot", "group": "ability", "disabled": reason != "", "reason": reason}


## readyOwnedObservatoryCooldownRemainingMs: 0 when a tower of ours in range
## has a shot, or none is in range; else the soonest refill.
func _tower_wait(index: int) -> float:
	var soonest := -1.0
	for tower: int in orders.state.towers:
		var record: Variant = session.tile(tower).get("observatory")
		if not (record is Dictionary) or record.has("siphon") or orders.state.march_distance(tower, index) > TileActionsMore.TOWER_RANGE:
			continue
		var left := float(record.get("cooldownUntil", 0)) - session.now_ms()
		if left <= 0.0:
			return 0.0
		soonest = left if soonest < 0.0 else minf(soonest, left)
	return maxf(soonest, 0.0)


func run(index: int, id: String) -> bool:
	if id != "reveal_empire_stats":
		return false
	session.send("REVEAL_EMPIRE_STATS", {"targetPlayerId": String(session.tile(index).get("ownerId", ""))})
	return true


func _on_raw(type: String, body: Dictionary) -> void:
	if type != "REVEAL_EMPIRE_STATS_RESULT" or not (body.get("stats") is Dictionary):
		return
	_stats = body["stats"]
	var name := session.name_of(String(_stats.get("playerId", "")))
	_stats["playerName"] = name if name != String(_stats.get("playerId", "")) else String(_stats.get("playerName", name))
	session.notice.emit("%s: %.1f/day, %d tiles, %d towns, %d coin." % [_stats["playerName"], float(_stats.get("incomePerMinute", 0)) * 1440.0, int(_stats.get("tiles", 0)), int(_stats.get("controlledTowns", 0)), int(_stats.get("gold", 0))], "combat", -1)
	_paint()


func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return label


func _card(label: String, value: String, detail := "") -> PanelContainer:
	var card := PanelContainer.new()
	var look := HudKit.box(Color(1, 1, 1, 0.05), Color(171 / 255.0, 220 / 255.0, 1.0, 0.14), 14, 18)
	card.add_theme_stylebox_override("panel", look)
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var column := HudKit.column(7)
	column.add_child(_label(label.to_upper(), HudKit.body_bold_font, 11, LABEL))
	column.add_child(HudKit.label(value, HudKit.body_bold_font, 24, Color("fff7df")))
	if detail != "":
		column.add_child(_label(detail, HudKit.body_font, 12, DETAIL))
	card.add_child(column)
	return card


func _grid(columns: int, cards: Array) -> GridContainer:
	var grid := GridContainer.new()
	grid.columns = columns
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	for card: Control in cards:
		grid.add_child(card)
	return grid


func _pad(node: Control, left: int, top: int, right: int, bottom: int) -> MarginContainer:
	var box := MarginContainer.new()
	for side: Array in [["left", left], ["top", top], ["right", right], ["bottom", bottom]]:
		box.add_theme_constant_override("margin_" + side[0], side[1])
	box.add_child(node)
	return box


func _n(key: String) -> String:
	return str(int(_stats.get(key, 0)))


func _paint() -> void:
	for child in _modal.get_children():
		_modal.remove_child(child)
		child.queue_free()
	var phone := _modal.get_viewport_rect().size.x <= 900.0
	var look := HudKit.box(Color(8 / 255.0, 16 / 255.0, 27 / 255.0, 0.98), Color(148 / 255.0, 218 / 255.0, 1.0, 0.22), 0, 20 if phone else 26)
	_modal.add_theme_stylebox_override("panel", look)
	var body := HudKit.column(0)
	var hero := HudKit.row(18)
	var copy := HudKit.column(8)
	copy.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	copy.add_child(_label("AETHER TOWER DOSSIER • ONE-SHOT EMPIRE INTEL", HudKit.body_bold_font, 12, KICKER))
	copy.add_child(_label(String(_stats.get("playerName", "")), HudKit.body_bold_font, 34 if phone else 54, Color("f4fbff")))
	copy.add_child(_label("Surveyors decoded a snapshot of this empire's economy, territory, manpower, and strategic reserves.", HudKit.body_font, 16, SUMMARY))
	hero.add_child(copy)
	if not phone:
		var sigil := PanelContainer.new()
		var ring := HudKit.box(Color(244 / 255.0, 209 / 255.0, 122 / 255.0, 0.14), Color(245 / 255.0, 208 / 255.0, 122 / 255.0, 0.28), 0, 24)
		sigil.add_theme_stylebox_override("panel", ring)
		sigil.custom_minimum_size = Vector2(76, 76)
		sigil.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		var mark := HudKit.label("◈", HudKit.body_font, 34, Color("ffe29a"))
		mark.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		mark.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		sigil.add_child(mark)
		hero.add_child(sigil)
	var hero_box := PanelContainer.new()
	var hero_look := StyleBoxFlat.new()
	hero_look.bg_color = Color(16 / 255.0, 38 / 255.0, 60 / 255.0, 0.85)
	hero_look.border_width_bottom = 1
	hero_look.border_color = Color(160 / 255.0, 218 / 255.0, 1.0, 0.14)
	hero_look.corner_radius_top_left = 20 if phone else 26
	hero_look.corner_radius_top_right = hero_look.corner_radius_top_left
	hero_box.add_theme_stylebox_override("panel", hero_look)
	hero_box.add_child(_pad(hero, 18 if phone else 28, 20 if phone else 26, 18 if phone else 28, 20 if phone else 24))
	body.add_child(hero_box)
	var income := "%.1f/day" % (float(_stats.get("incomePerMinute", 0)) * 1440.0)
	var stats := _grid(2 if phone else 4, [
		_card("Economy", income, "%s coin held" % _n("gold")),
		_card("Territory", _n("tiles"), "%s garrisoned • %s frontier" % [_n("settledTiles"), _n("frontierTiles")]),
		_card("Towns", _n("controlledTowns"), "%s Manifests known" % _n("techCount")),
		_card("Manpower", "%s/%s" % [_n("manpower"), _n("manpowerCap")]),
	])
	body.add_child(_pad(stats, 14 if phone else 20, 14 if phone else 18, 14 if phone else 20, 0))
	var stock: Dictionary = _stats.get("strategicResources", {}) if _stats.get("strategicResources") is Dictionary else {}
	var stockpile := HudKit.column(10)
	stockpile.add_child(_label("STRATEGIC STOCKPILES", HudKit.body_bold_font, 12, KICKER))
	var cards: Array = []
	for pair: Array in [["Food", "FOOD"], ["Titanium", "TITANIUM"], ["Crystal", "CRYSTAL"], ["Umbrite", "UMBRITE"]]:
		cards.append(_card(pair[0], str(int(stock.get(pair[1], 0)))))
	var stock_grid := _grid(2 if phone else 6, cards)
	stockpile.add_child(stock_grid)
	body.add_child(_pad(stockpile, 14 if phone else 20, 16 if phone else 20, 14 if phone else 20, 16 if phone else 20))
	var actions := HudKit.row(0)
	actions.alignment = BoxContainer.ALIGNMENT_END
	var ok := HudKit.button("OK", true)
	ok.custom_minimum_size.x = 128
	ok.pressed.connect(close)
	actions.add_child(ok)
	body.add_child(_pad(actions, 14 if phone else 20, 0, 14 if phone else 20, 16 if phone else 20))
	_modal.add_child(body)
	_modal.visible = true
	_shade.visible = true
	_place.call_deferred()


## #intel-overlay: centred with 20 px around; at 900 px and under, docked at
## the bottom with 12 px sides.
func _place() -> void:
	if not _modal.visible:
		return
	var view := _modal.get_viewport_rect().size
	_shade.position = Vector2.ZERO
	_shade.size = view
	var phone := view.x <= 900.0
	var width := minf(560.0, view.x - 24.0) if phone else minf(820.0, view.x - 40.0)
	_modal.size = Vector2(width, 0)
	_modal.reset_size()
	_modal.size.x = width
	_modal.position = Vector2((view.x - width) * 0.5, view.y - _modal.size.y - 12.0 if phone else (view.y - _modal.size.y) * 0.5)
