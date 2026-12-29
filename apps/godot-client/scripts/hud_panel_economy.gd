class_name HudPanelEconomy
extends HudPanelDock
## P1 Economy (client-economy-rows.ts renderEconomyRowsHtml,
## client-economy-commitments.ts, network-supply-html.ts; look:
## client-hud-v2-economy.css): one row per resource (Coin, then the slot
## resources the player has revealed or holds), each with what you have,
## where it comes from and what uses it; then live trade commitments.
## Opened by the Coin and Food chips (focus on that row).

const MAX_ITEMS := 4
const NAMES := {"GOLD": "Coin", "FOOD": "Food", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite"}
const ICONS := {"GOLD": "gold-96.png", "FOOD": "food-96.png", "TITANIUM": "resources/titanium-96.png", "CRYSTAL": "simple/crystal.svg", "UMBRITE": "resources/umbrite-96.png"}
const SLOT_ROWS := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]
const NETWORKS := {"LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}
const SOFT := Color("bda880")
const LINE := Color("3a3125")

var focus := "GOLD"


func title() -> String:
	return "Economy"


func listens() -> Array:
	return ["player", "tiles", "social"]


func interval() -> float:
	return 30.0


## The Coin chip focuses Coin, the Food chip Food (client-hud-v2-resource-panel.ts).
func opened() -> void:
	super.opened()
	var bar := hud()
	focus = "GOLD"
	if bar != null:
		var food: Variant = bar.get("_food")
		if food is Control and (food as Control).get_global_rect().has_point(bar.get_viewport().get_mouse_position()):
			focus = "FOOD"


func build_panel(column: VBoxContainer) -> void:
	var rows := HudKit.column(0)
	rows.add_theme_constant_override("separation", 0)
	rows.add_child(_coin_row())
	var totals := HudPanelEconomyData.slot_totals(session.player)
	for resource: String in SLOT_ROWS:
		var supply: int = totals["supply"][resource]
		var demand: int = totals["demand"][resource]
		if _revealed(resource) or supply > 0 or demand > 0:
			rows.add_child(_rule())
			rows.add_child(_slot_row(resource, supply, demand))
	column.add_child(rows)
	_networks(column)
	HudPanelEconomyTrade.build(self, column)


## hasRevealedResourceCategory: FOOD always; the rest once a researched tech reveals them.
func _revealed(resource: String) -> bool:
	if resource == "FOOD":
		return true
	var owned: Variant = session.player.get("techIds")
	for tech: Variant in session.tech_catalog:
		if tech is Dictionary and owned is Array and String(tech.get("id", "")) in owned:
			if String(as_dict(tech.get("effects")).get("revealResource", "")) == resource.to_lower():
				return true
	return false


func _rule() -> ColorRect:
	var rule := ColorRect.new()
	rule.color = LINE
	rule.custom_minimum_size.y = 1
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return rule


## .v2e-row: 10px 12px, a 3px left bar for focus (gold) or shortage (red).
func _row_box(resource: String, short: bool) -> VBoxContainer:
	var panel := PanelContainer.new()
	var lit := focus == resource
	var face := HudKit.box(HudKit.INK if lit else Color.TRANSPARENT, HudKit.GOLD if lit else (HudKit.RED if short else Color.TRANSPARENT), 0)
	face.set_border_width_all(0)
	face.border_width_left = 3
	face.content_margin_left = 12
	face.content_margin_right = 12
	face.content_margin_top = 10
	face.content_margin_bottom = 10
	panel.add_theme_stylebox_override("panel", face)
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var inner := HudKit.column(6)
	panel.add_child(inner)
	inner.set_meta("card", panel)
	return inner


func _head(resource: String, amount: String, status: String, tone: Color) -> HBoxContainer:
	var row := HudKit.row(8)
	row.add_child(HudKit.icon(ICONS[resource], 18))
	var named := HudKit.label(NAMES[resource], HudKit.title_font, 14, HudKit.TEXT)
	HudKit.track(named, 0.84)
	named.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(named)
	row.add_child(HudKit.mono(amount, HudKit.TEXT, 16))
	var state := HudKit.mono(status, tone, 12)
	state.custom_minimum_size.x = 74
	state.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	row.add_child(state)
	return row


## .v2e-list: a 52px label column, then wrapping items.
func _list(label: String, items: Array, empty: Variant) -> HBoxContainer:
	var row := HudKit.row(10)
	var head := HudKit.mono(label.to_upper(), HudKit.MUTED, 10)
	HudKit.track(head, 1.0)
	head.custom_minimum_size.x = 52
	head.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	head.add_theme_constant_override("line_spacing", 0)
	row.add_child(head)
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 10)
	flow.add_theme_constant_override("v_separation", 4)
	flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if items.is_empty():
		if empty is Control:
			flow.add_child(empty)
		else:
			flow.add_child(HudKit.label(String(empty), HudKit.body_regular_font, 13, HudKit.MUTED))
	for item: Control in items.slice(0, MAX_ITEMS):
		flow.add_child(item)
	row.add_child(flow)
	return row


## .v2e-item: the name in soft tan, the amount in mono.
func _item(text_value: String, amount: String, warn := false) -> HBoxContainer:
	var item := HudKit.row(5)
	item.add_child(HudKit.label(text_value, HudKit.body_regular_font, 13, HudKit.AMBER if warn else SOFT))
	var value := HudKit.mono(amount, HudKit.AMBER if warn else HudKit.TEXT, 12)
	value.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	item.add_child(value)
	return item


static func _named(row: Dictionary) -> String:
	return "%s%s" % [row["label"], " ×%d" % row["count"] if int(row["count"]) > 1 else ""]


func _coin_row() -> Control:
	var coin := HudPanelEconomyData.coin(session.player)
	var net: float = coin["net"]
	var inner := _row_box("GOLD", false)
	inner.add_child(_head("GOLD", num(floorf(float(session.player.get("gold", 0)))), coin_per_day(net), HudKit.GREEN_HI if net >= 0.0 else HudKit.RED_HI))
	var earned := HudPanelEconomyData.pin_integrity(coin["earned"], MAX_ITEMS)
	inner.add_child(_list("Earned", _coin_items(earned, 1.0), "No income yet"))
	inner.add_child(_list("Upkeep", _coin_items(coin["upkeep"], -1.0), "None"))
	return inner.get_meta("card")


## Coin lines past MAX_ITEMS fold into "+N more" carrying their total.
func _coin_items(rows: Array, sign: float) -> Array:
	var items: Array = []
	for row: Dictionary in rows.slice(0, MAX_ITEMS):
		var amount := coin_per_day(sign * float(row["amount"]))
		var key := String(row.get("resourceKey", ""))
		if sign < 0.0 and key != "" and key != "GOLD":
			amount += " " + String(NAMES.get(key, key))
		items.append(_item(_named(row), amount))
	if rows.size() > MAX_ITEMS:
		var rest := 0.0
		for row: Dictionary in rows.slice(MAX_ITEMS):
			rest += float(row["amount"])
		items.append(_item("+%d more" % (rows.size() - MAX_ITEMS), coin_per_day(sign * rest)))
	return items


func _slot_row(resource: String, supply: int, demand: int) -> Control:
	var status := "%d free" % (supply - demand)
	var tone := HudKit.GREEN_HI
	if demand > supply:
		status = "Short %d" % (demand - supply)
		tone = HudKit.RED_HI
	elif supply == 0:
		status = "None yet"
		tone = HudKit.MUTED
	elif demand == supply:
		status = "Full"
		tone = HudKit.AMBER
	var inner := _row_box(resource, demand > supply)
	inner.add_child(_head(resource, "%d / %d used" % [demand, supply], status, tone))
	var sources: Array = []
	for row: Dictionary in HudPanelEconomyData.sources(session, resource):
		var amount: int = row["amount"]
		sources.append(_item(_named(row), ("−" if amount < 0 else "+") + str(absi(amount))))
	inner.add_child(_list("From", sources, _no_sources(resource) if sources.is_empty() else null))
	var users: Array = []
	for row: Dictionary in HudPanelEconomyData.occupants(session, resource, demand):
		var dormant: int = row.get("dormant", 0)
		var label := _named(row)
		if dormant > 0:
			label += " · %d %s" % [dormant, "unfed" if row["label"] == HudPanelEconomyData.TOWN_SUPPORT else "dormant"]
		var amount: int = row["amount"]
		users.append(_item(label, "−%d" % -amount if amount < 0 else str(amount), dormant > 0))
	inner.add_child(_list("Used by", users, "Nothing yet"))
	var coverage: Variant = as_dict(session.player.get("upkeepLastTick")).get("foodCoverage")
	if resource == "FOOD" and (coverage is float or coverage is int) and float(coverage) < 1.0:
		inner.add_child(HudKit.label("Towns %d%% fed" % roundi(float(coverage) * 100.0), HudKit.body_regular_font, 12, HudKit.RED_HI))
	return inner.get_meta("card")


## noSourcesHtml: how to get slots, and a button to the nearest known deposit.
func _no_sources(resource: String) -> Control:
	var row := HudKit.row(6)
	var what := "grain or fish site" if resource == "FOOD" else "%s deposit" % String(NAMES[resource]).to_lower()
	var known := _nearest_deposit(resource) >= 0
	var words := HudKit.label("Garrison a %s%s" % [what, "" if known else " · none explored yet"], HudKit.body_regular_font, 13, HudKit.MUTED)
	words.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(words)
	if not known:
		return row
	var go := HudKit.plain_button(Color.TRANSPARENT, HudKit.GOLD, HudKit.GOLD_HI, 8)
	go.text = "Find on map"
	go.add_theme_font_override("font", HudKit.body_regular_font)
	go.add_theme_font_size_override("font_size", 13)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		go.add_theme_color_override(state, HudKit.GOLD)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var style: StyleBoxFlat = go.get_theme_stylebox(state)
		style.set_corner_radius_all(6)
	go.custom_minimum_size.y = 28
	go.pressed.connect(_find.bind(resource))
	row.add_child(go)
	return row


## nearestKnownDeposit: the explored deposit nearest the view, or -1.
func _nearest_deposit(resource: String) -> int:
	var keys := {"FARM": "FOOD", "FISH": "FOOD", "TITANIUM": "TITANIUM", "GEMS": "CRYSTAL", "UMBRITE": "UMBRITE"}
	var world := session.world
	var from := Vector2.ZERO
	if game != null and game.host != null and game.host.get("rig") != null:
		var at: Vector3 = game.host.rig.focus
		from = Vector2(at.x, at.z)
	var best := -1
	var best_distance := INF
	for index: int in session.tiles:
		if keys.get(String(session.tiles[index].get("resource", "")), "") != resource or not session.explored.has(index):
			continue
		var dx := absf(index % world.width - from.x)
		var dy := absf(index / world.width - from.y)
		var distance := maxf(minf(dx, world.width - dx), minf(dy, world.height - dy))
		if distance < best_distance:
			best_distance = distance
			best = index
	return best


## bindHudEconomyPanelControls [data-economy-lens]: turn on the Resources
## lens, close the panel and pan to the nearest explored deposit.
func _find(resource: String) -> void:
	var best := _nearest_deposit(resource)
	host.close()
	if hud() != null:
		for child: Node in hud().get_children():
			if child is HudLens:
				(child as HudLens).pick("resources")
	if best >= 0:
		game.fly_to(best)
	elif hud() != null:
		hud().toast("No known %s deposits. Explore more of the map to find one." % resource.to_lower())


## networkSupplyHtml: "Frontier resources" while the player holds developed sites.
func _networks(column: VBoxContainer) -> void:
	var slots := as_dict(session.player.get("resourceSlots"))
	var status := as_dict(slots.get("bonusSupply"))
	var supply := as_dict(status.get("supply"))
	var used := as_dict(status.get("used"))
	var lines: Array = []
	for resource: String in NETWORKS:
		var sites := int(supply.get(resource, 0))
		if sites <= 0:
			continue
		var value := "+%d%% attack and defense" % roundi(minf(0.1, sites * 0.01) * 100.0)
		var note := "Each site holds loads you can ship to the Court"
		if resource == "LUXURY_BIOTA":
			var spare := sites - int(used.get(resource, 0))
			value = "%d biota slots" % (sites * 2)
			note = "%d %s spare · trade spares to a House that needs them" % [spare, "site" if spare == 1 else "sites"] if spare > 0 else "All slots go to your Cities and larger towns"
		var left := HudKit.column(2)
		left.add_child(text("%s ×%d" % [NETWORKS[resource], sites], LINE_TEXT, 13))
		left.add_child(text(note, PARCHMENT_MUTED, 11))
		lines.append(shaded_line(left, strong(value)))
	if lines.is_empty():
		return
	var inner := card_box(12)
	inner.add_child(HudKit.label("Frontier resources", HudKit.title_font, 19, PARCHMENT_100))
	inner.add_child(text("Developed sites you hold, including trades", PARCHMENT_MUTED, 11))
	for line: Control in lines:
		inner.add_child(line)
	add_card(column, inner)
