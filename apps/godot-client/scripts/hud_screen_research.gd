class_name HudScreenResearch
extends HudScreenBase
## Manifest (technology) and AFC (domains): the catalog by tier, each entry
## with its cost and state, and a button for the ones on offer.

var _open_id := ""


func _domains() -> bool:
	return name == "AFC"


func title() -> String:
	return "AFC" if _domains() else "Manifest"


func note() -> String:
	if _domains():
		return "%d held" % _owned().size()
	var picks := int(session.player.get("availableTechPicks", 0))
	return "%d held · %d %s" % [_owned().size(), picks, "pick" if picks == 1 else "picks"]


func listens() -> Array:
	return ["tech", "player"]


func interval() -> float:
	return 1.0 if not _domains() and session.current_research is Dictionary else 0.0


func _catalog() -> Array:
	return session.domain_catalog if _domains() else session.tech_catalog


func _choices() -> Array:
	return session.domain_choices if _domains() else session.tech_choices


func _owned() -> Array:
	return as_array(session.player.get("domainIds" if _domains() else "techIds"))


func _researching() -> String:
	if _domains() or not (session.current_research is Dictionary):
		return ""
	return String(pick(session.current_research, ["techId", "id"], ""))


func _tech_name(id: String) -> String:
	for entry: Variant in session.tech_catalog:
		if entry is Dictionary and String(entry.get("id", "")) == id:
			return String(entry.get("name", id))
	return id


func build(body: VBoxContainer) -> void:
	var tiers := {}
	for entry: Variant in _catalog():
		if entry is Dictionary:
			var tier := int(entry.get("tier", 0))
			if not tiers.has(tier):
				tiers[tier] = []
			tiers[tier].append(entry)
	if tiers.is_empty():
		empty(body, "No domains listed" if _domains() else "No technology listed")
		return
	var order := tiers.keys()
	order.sort()
	var owned := _owned()
	for tier: int in order:
		var held := 0
		for entry: Dictionary in tiers[tier]:
			if String(entry.get("id", "")) in owned:
				held += 1
		section(body, "Tier %d" % tier, "%d / %d" % [held, tiers[tier].size()])
		for entry: Dictionary in tiers[tier]:
			body.add_child(_row(entry, owned))


func _row(entry: Dictionary, owned: Array) -> Control:
	var id := String(entry.get("id", ""))
	var needs := as_dict(entry.get("requirements"))
	var on_offer := id in _choices()
	var state := "Locked"
	var tint := HudKit.MUTED
	if id in owned:
		state = "Owned"
		tint = HudKit.GOLD
	elif id == _researching():
		var ends := float(pick(session.current_research, ["completesAt", "completeAt", "endsAt"], 0.0))
		state = "Researching %s" % span(ends - session.now_ms()) if ends > 0.0 else "Researching"
		tint = HudKit.TEXT
	elif on_offer:
		state = "Available"
		tint = GOOD
	var panel := card(func() -> void:
		_open_id = "" if _open_id == id else id
		host.refresh(), id == _researching())
	var column := HudKit.column(4)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var left := HudKit.column(1)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left.add_child(name_label(String(entry.get("name", id)), HudKit.GOLD if id in owned else HudKit.TEXT))
	var price := cost(needs)
	var seconds := float(entry.get("researchTimeSeconds", 0))
	if seconds > 0.0 and not (id in owned):
		price += ("" if price == "" else " · ") + _hours(seconds)
	if price != "" and not (id in owned):
		var price_label := figure(price, HudKit.MUTED, 10)
		price_label.clip_text = true
		left.add_child(price_label)
	line.add_child(left)
	line.add_child(figure(state, tint, 11))
	if on_offer and not (id in owned) and id != _researching():
		var button := small_button("Choose" if _domains() else "Research", true, func() -> void:
			if _domains():
				session.command("CHOOSE_DOMAIN", {"domainId": id})
			else:
				session.command("CHOOSE_TECH", {"techId": id}))
		button.disabled = needs.get("canResearch") is bool and not bool(needs["canResearch"])
		line.add_child(button)
	column.add_child(line)
	if _open_id == id:
		column.add_child(wrapped(String(entry.get("description", ""))))
		var needed := PackedStringArray()
		for prereq: Variant in as_array(entry.get("prereqIds")):
			needed.append(_tech_name(String(prereq)))
		if String(entry.get("requiresTechId", "")) != "":
			needed.append(_tech_name(String(entry["requiresTechId"])))
		if not needed.is_empty():
			var requires := figure("Requires " + ", ".join(needed), HudKit.MUTED, 10)
			requires.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			column.add_child(requires)
	panel.add_child(column)
	return panel


func _hours(seconds: float) -> String:
	if seconds >= 3600.0:
		var hours := seconds / 3600.0
		return ("%dh" % int(hours)) if is_equal_approx(hours, roundf(hours)) else ("%.1fh" % hours)
	return "%dm" % int(ceil(seconds / 60.0))
