class_name GalaxyDukePanel
extends RefCounted
## The Duke panel's Planet and System tabs, after the web's
## client-duke-system-html.ts, client-duke-target-html.ts and the pills of
## client-duke-panel-html.ts: same sections, order and wording. Every value
## comes from the Duke status the gateway sent (GET /hq/galaxy/duke).

const K = preload("res://scripts/galaxy_kit.gd")
const F = preload("res://scripts/galaxy_format.gd")


## Returns the panel title; fills `body` with the selected planet.
static func build_system(view: GalaxySpaceView, body: VBoxContainer) -> String:
	var systems: Array = view.status.get("systems", [])
	var selected := view.selected_system()
	if selected.is_empty():
		body.add_child(K.note("You hold no planet."))
		return "Planet"
	if systems.size() > 1:
		var pills := K.row()
		pills.add_theme_constant_override("h_separation", 6)
		for system: Dictionary in systems:
			var on: bool = system["seasonId"] == selected["seasonId"]
			var pill := Button.new()
			pill.text = String(system["label"])
			pill.focus_mode = Control.FOCUS_NONE
			pill.custom_minimum_size.y = view.touch_height()
			pill.add_theme_font_override("font", K.font())
			pill.add_theme_font_size_override("font_size", 12)
			K.skin(pill, K.box(Color(K.BRASS, 0.22) if on else Color.TRANSPARENT, Color(K.BRASS, 0.35), 14, 10, 5), K.GOLD if on else K.NOTE)
			pill.pressed.connect(view.select_system.bind(String(system["seasonId"])))
			pills.add_child(pill)
		body.add_child(pills)
	_header(view, body, selected)
	_ships(view, body, selected)
	_builds(view, body, selected)
	return "Planet · %s" % String(selected["label"])


static func _header(view: GalaxySpaceView, body: VBoxContainer, s: Dictionary) -> void:
	var now := view.now()
	var head := HBoxContainer.new()
	var name := K.text(String(s["label"]), 17, K.GOLD, true, false)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(name)
	head.add_child(K.text(("%s planet" % String(s["specialization"]).capitalize()).to_upper(), 11, K.TAN, false, false))
	body.add_child(head)
	var stability := float(s["stability"])
	body.add_child(K.bar(stability / 100.0, Color("c9a227"), 8.0, K.TEAL))
	body.add_child(K.line("[b]Stability %s[/b] · %s before it is contested" % [F.n(stability), F.plural(int(s["hitsRemaining"]), "more hit")]))
	var defended: bool = s.get("fighters", []).any(func(hull: Variant) -> bool: return float(hull) > 0.0)
	if s.get("incursionArrivesAt") != null:
		body.add_child(K.alert("Craft arriving in %s. %s" % [F.duration(float(s["incursionArrivesAt"]) - now), "Your Fighter here will meet it." if defended else "No Fighter here: this system will lose 20 Stability."], defended))
	var order: Dictionary = s.get("order", {})
	var slot: Variant = s.get("slot")
	var order_text := "[b]order ready[/b]" if bool(order.get("ready", false)) else "next order in %s" % F.duration((float(order["readyAt"]) if order.get("readyAt") != null else now) - now)
	var slot_text := "nothing building"
	if slot is Dictionary:
		slot_text = "building [b]%s[/b], ready in %s" % [K.esc(slot["label"]), F.duration(float(slot["completesAt"]) - now)]
	body.add_child(K.line("Production [b]%s[/b] · %s · %s" % [F.n(s["ratePerDay"]), order_text, slot_text]))
	if slot is Dictionary:
		var span := float(slot["completesAt"]) - float(slot["startedAt"])
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		var progress := K.bar(1.0 if span <= 0.0 else (now - float(slot["startedAt"])) / span, K.TEAL)
		progress.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		row.add_child(progress)
		row.add_child(K.button("Cancel build", view.act.bind(view.system_path("build/cancel"), {}), true, "", false, view.touch_height()))
		body.add_child(row)


static func _target_label(view: GalaxySpaceView, season_id: String) -> String:
	for intel: Dictionary in view.status.get("intel", []):
		if intel["seasonId"] == season_id:
			return String(intel["label"])
	for i in view.targets.size():
		if view.targets[i]["seasonId"] == season_id:
			return "Unknown system %d" % (i + 1)
	return "Unknown system ?"


static func _ship(view: GalaxySpaceView, kind: String, icon: String, label: String, small: String) -> Button:
	var on := view.ship == kind
	var node := Button.new()
	node.text = "%s\n%s\n%s" % [icon, label, small]
	node.focus_mode = Control.FOCUS_NONE
	node.custom_minimum_size = Vector2(74, view.touch_height())
	node.add_theme_font_override("font", K.font(true))
	node.add_theme_font_size_override("font_size", 12)
	K.skin(node, K.box(Color(0.157, 0.431, 0.392, 0.3) if on else Color(0.176, 0.125, 0.071, 0.85), K.TEAL if on else Color(K.BRASS, 0.4), 8, 10, 8), K.TEXT)
	node.pressed.connect(view.pick_ship.bind(kind))
	return node


static func _ships(view: GalaxySpaceView, body: VBoxContainer, s: Dictionary) -> void:
	var card := K.card(body, "Ships here", "press one to give an order")
	var ships := K.row()
	for hull: Variant in s.get("fighters", []):
		ships.add_child(_ship(view, "FIGHTER", "▲", "Fighter", "hull %s%%" % F.n(hull)))
	var stock := int(s.get("probeStock", 0))
	if stock > 0:
		ships.add_child(_ship(view, "PROBE", "◎", "Probe%s" % ((" ×%d" % stock) if stock > 1 else ""), "ready"))
	if ships.get_child_count() > 0:
		card.add_child(ships)
	else:
		ships.free()
		card.add_child(K.note("No ships. Build a Fighter to defend this system, or a Probe to look at another."))
	_order_form(view, card)
	for flight: Dictionary in view.status.get("flights", []):
		if flight["fromSeasonId"] == s["seasonId"]:
			card.add_child(K.text("• %s on its way to %s, arriving in %s" % ["Probe" if flight["kind"] == "PROBE" else "Fighter", _target_label(view, String(flight["seasonId"])), F.duration(float(flight["arrivesAt"]) - view.now())], 13))


static func _order_form(view: GalaxySpaceView, card: VBoxContainer) -> void:
	if view.ship == "":
		return
	var probe := view.ship == "PROBE"
	var options: Array = []
	if probe:
		for target: Dictionary in view.targets:
			options.append([target["seasonId"], _target_label(view, String(target["seasonId"]))])
	else:
		for intel: Dictionary in view.status.get("intel", []):
			if not view.targets.any(func(t: Dictionary) -> bool: return t["seasonId"] == intel["seasonId"]):
				continue
			var defence := "undefended" if intel.get("defenderHull") == null else "defended (hull %s%%)" % F.n(intel["defenderHull"])
			var seen := "" if bool(intel.get("live", false)) else ", %s" % F.age(float(intel["at"]), view.now())
			options.append([intel["seasonId"], "%s: Stability %s, %s%s" % [intel["label"], F.n(intel["stability"]), defence, seen]])
	var rule := ColorRect.new()
	rule.color = Color(K.BRASS, 0.25)
	rule.custom_minimum_size = Vector2(0, 1)
	card.add_child(rule)
	card.add_child(K.note("A Probe surveys a system, then stays in orbit and keeps you updated on it (up to 3 at once). It is used up." if probe else "Fighters defend this system on their own. Sending one to raid leaves it one defender short until it returns. A raid that gets through costs the target 20 Stability."))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	var picker := K.select(options, view.touch_height())
	row.add_child(picker)
	var launch := K.button("Launch Probe" if probe else "Raid", Callable(), false, "", options.is_empty(), view.touch_height())
	launch.tooltip_text = "" if not options.is_empty() else ("No other systems yet." if probe else String(F.ERRORS["NOT_SURVEYED"]))
	launch.pressed.connect(func() -> void:
		var target := K.selected_value(picker)
		view.ship = ""
		view.act(view.system_path("order"), {"kind": "PROBE" if probe else "RAID", "targetSeasonId": target}))
	row.add_child(launch)
	card.add_child(row)


static func _option(view: GalaxySpaceView, option: Dictionary, payload: Dictionary) -> Button:
	var blocked: Variant = option.get("blockedBy")
	var sub := String(option.get("summary", ""))
	if blocked == null:
		sub += "\nready in %dh" % maxi(1, int(round(float(option["durationMs"]) / F.HOUR)))
	var node := K.button(String(option["label"]), view.act.bind(view.system_path("build"), payload), false, sub, blocked != null, view.touch_height(), true)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if blocked != null:
		node.tooltip_text = String(F.ERRORS.get(String(blocked), "Not available right now."))
	return node


static func _builds(view: GalaxySpaceView, body: VBoxContainer, s: Dictionary) -> void:
	var card := K.card(body, "Build here", "one order a day")
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	for option: Dictionary in s.get("options", []):
		grid.add_child(_option(view, option, {"kind": option["kind"]}))
	card.add_child(grid)
	var fortify: Dictionary = s.get("fortify", {})
	if fortify.get("blockedBy") != null:
		card.add_child(K.note("Stability is full: nothing to Fortify."))
	else:
		var row := K.row()
		row.add_child(K.button("Fortify", view.act.bind(view.system_path("build"), {"kind": "FORTIFY"}), false, "+%s Stability now" % F.n(fortify.get("stability", 0)), false, view.touch_height()))
		card.add_child(row)
	card.add_child(K.heading("Bodies in this system"))
	for item: Dictionary in s.get("bodies", []):
		var panel := PanelContainer.new()
		var style := K.box(Color(0, 0, 0, 0.2), Color.TRANSPARENT, 6, 8, 6)
		var built: bool = item.get("development") is Dictionary
		if built:
			style.border_color = K.TEAL
			style.border_width_left = 3
		panel.add_theme_stylebox_override("panel", style)
		var column := VBoxContainer.new()
		column.add_theme_constant_override("separation", 4)
		var kind := String(F.BODY_NAMES.get(String(item["kind"]), item["kind"])).to_upper()
		if built:
			column.add_child(K.text(kind, 11, K.TAN, false, false))
			column.add_child(K.text("%s online: %s" % [item["development"]["label"], item["development"]["summary"]], 12))
		elif item.get("baseOption") is Dictionary:
			column.add_child(K.text(kind, 11, K.TAN, false, false))
			column.add_child(_option(view, item["baseOption"], {"kind": "BASE", "bodyIndex": int(item["index"])}))
		else:
			column.add_child(K.text("%s  BASE" % kind, 11, K.TAN, false, false))
			if item.get("option") is Dictionary:
				column.add_child(_option(view, item["option"], {"kind": "DEVELOP", "bodyIndex": int(item["index"])}))
		panel.add_child(column)
		card.add_child(panel)
	var upkeep := float(view.status.get("economy", {}).get("developmentUpkeepPerCycle", 0))
	card.add_child(K.note("The first development in each system is free. Each extra one costs 1 Influence per Cycle%s, the same Influence you would wager against the Court." % ((" (you pay %s now)" % F.n(upkeep)) if upkeep > 0.0 else "")))


## Another Duke's system: what we know of it.
static func build_target(view: GalaxySpaceView, body: VBoxContainer) -> String:
	var target: Dictionary = view.target
	var season_id := String(target["seasonId"])
	var card := K.card(body, String(target["label"]))
	card.add_child(K.text(String(target["stateText"]), 13))
	var intel := {}
	for entry: Dictionary in view.status.get("intel", []):
		if entry["seasonId"] == season_id:
			intel = entry
	var watched: bool = view.status.get("orbiting", []).any(func(o: Dictionary) -> bool: return o["seasonId"] == season_id) or view.status.get("flights", []).any(func(f: Dictionary) -> bool: return f["seasonId"] == season_id)
	if intel.is_empty():
		card.add_child(K.note("You know nothing about its defences yet."))
	else:
		var seen := " (live, your Probe is watching)" if bool(intel.get("live", false)) else " %s" % F.age(float(intel["at"]), view.now())
		var defence := "[b]undefended[/b]" if intel.get("defenderHull") == null else "defended by a Fighter at [b]%s%%[/b] hull" % F.n(intel["defenderHull"])
		card.add_child(K.line("Surveyed%s: Stability [b]%s[/b], %s." % [seen, F.n(intel["stability"]), defence]))
	var advice := "Send a Probe from one of your planets (press the Probe, then pick this system) to survey its Stability and defender."
	if not intel.is_empty():
		advice = "Send a Fighter from one of your planets (press the Fighter, then pick this system) to raid it."
	elif watched:
		advice = "A Probe is on its way or already watching; the survey lands when it arrives."
	card.add_child(K.note(advice))
	return "System · %s" % String(target["label"])
