class_name SocialTownRows
extends RefCounted
## Towns in a deal (the web client's client-diplomacy-town-return.ts): under
## each side's goods, "Return a town" lists the towns of theirs we hold and
## "Ask for a town back" the towns of ours they hold, as the server's stance
## reply names them. Towns change hands only in a truce, or as a gift to an AI
## empire; three at most per deal.

const TIERS := {"SETTLEMENT": "Settlement", "TOWN": "Town", "CITY": "City", "GREAT_CITY": "Great City", "METROPOLIS": "Monumental City"}
const MAX_TOWNS := 3


static func _key(town: Variant) -> String:
	return "%d,%d" % [int(town.get("x", 0)), int(town.get("y", 0))]


static func _listed(screen: HudScreenBase, side: String) -> Array:
	var list: Variant = screen.reply().get("returnableTowns" if side == "give" else "askableTowns")
	return list if list is Array else []


static func _allowed(kind: String, side: String) -> bool:
	return kind == "truce" or (side == "give" and kind == "gift")


## townReturnDisabledReason: why no more towns can be picked on this side; "" when they can.
static func disabled_reason(kind: String, side: String, chosen: int) -> String:
	if not _allowed(kind, side):
		return "Only in a truce, or a gift to an AI" if side == "give" else "Only in a truce deal"
	return "Up to %d towns a deal" % MAX_TOWNS if chosen >= MAX_TOWNS else ""


static func _toggle(screen: HudScreenBase, side: String, town: Dictionary) -> void:
	var goods: Dictionary = screen.terms[side]
	var current: Array = SocialTerms.towns(goods).duplicate()
	var at := -1
	for index: int in current.size():
		if _key(current[index]) == _key(town):
			at = index
	if at >= 0:
		current.remove_at(at)
	elif current.size() < MAX_TOWNS:
		current.append({"x": int(town.get("x", 0)), "y": int(town.get("y", 0))})
	if current.is_empty():
		goods.erase("towns")
	else:
		goods["towns"] = current
	screen.host.refresh()


## The pick list under a side's goods.
static func section(screen: HudScreenBase, box: Control, side: String) -> void:
	var towns := _listed(screen, side)
	if towns.is_empty():
		return
	box.add_child(HudKit.mono("Return a town" if side == "give" else "Ask for a town back", HudKit.MUTED, 10))
	var chosen: Array = SocialTerms.towns(screen.terms[side]).map(func(town: Variant) -> String: return _key(town))
	var kind: String = screen.kind() if screen.treaty != "" or side == "give" else "trade"
	var allowed := _allowed(kind, side)
	var reason := disabled_reason(kind, side, chosen.size())
	if reason != "":
		var why := HudKit.mono(reason, HudKit.AMBER, 10)
		why.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		box.add_child(why)
	for town: Variant in towns:
		if not (town is Dictionary):
			continue
		var picked := _key(town) in chosen
		var locked := not picked and reason != ""
		var panel := screen.card(Callable() if locked else _toggle.bind(screen, side, town), picked)
		panel.modulate.a = 0.5 if locked else 1.0
		panel.tooltip_text = "" if allowed else ("Towns are returned only in a truce, or as a gift to an AI empire." if side == "give" else "Towns are asked back only in a truce.")
		var line := HudKit.row(8)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var names := HudKit.column(0)
		names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		names.mouse_filter = Control.MOUSE_FILTER_IGNORE
		names.add_child(screen.name_label(String(town.get("name", "Town")) if town.get("name") != null else "Town", HudKit.TEXT, 13))
		names.add_child(HudKit.mono("%s · %d, %d" % [TIERS.get(String(town.get("tier", "")), "Town"), int(town.get("x", 0)), int(town.get("y", 0))], HudKit.MUTED, 10))
		line.add_child(names)
		line.add_child(screen.figure("✓" if picked else "", HudKit.GOLD))
		panel.add_child(line)
		box.add_child(panel)


## The towns already in the deal, in "In this deal".
static func items(screen: HudScreenBase, box: Control, side: String) -> void:
	var known := _listed(screen, side)
	for town: Variant in SocialTerms.towns(screen.terms[side]):
		var named := "the town at (%d, %d)" % [int(town.get("x", 0)), int(town.get("y", 0))]
		for entry: Variant in known:
			if entry is Dictionary and _key(entry) == _key(town) and entry.get("name") != null:
				named = "%s (%d, %d)" % [entry["name"], int(town.get("x", 0)), int(town.get("y", 0))]
		screen.call("_item", box, "Return %s" % named, _toggle.bind(screen, side, town))
