class_name HudScreenTowns
extends HudScreenBase
## Our towns, then our docks and buildings; a row flies the camera there.

const STRUCTURES := [["fort", "Fort"], ["observatory", "Observatory"], ["siegeBattery", "Siege Battery"], ["economicStructure", "Structure"]]

var _town_count := 0


## Tiles change many times a second, so this redraws on a clock instead.
func interval() -> float:
	return 3.0


func note() -> String:
	return "%d held" % _town_count


func build(body: VBoxContainer) -> void:
	var towns: Array = []
	var others: Array = []
	for index: int in session.tiles:
		var state: Dictionary = session.tiles[index]
		if String(state.get("ownerId", "")) != session.self_id:
			continue
		if state.get("town") is Dictionary or state.has("townName"):
			towns.append([index, state])
		if state.has("dockId"):
			others.append([index, "Dock", "", HudKit.MUTED])
		for kind: Array in STRUCTURES:
			var overlay: Variant = state.get(kind[0])
			if overlay is Dictionary:
				var type := String(pick(overlay, ["type", "variant"], ""))
				var status := _status(overlay)
				others.append([index, words(type) if type != "" else String(kind[1]), status[0], status[1]])
	_town_count = towns.size()
	towns.sort_custom(func(a: Array, b: Array) -> bool:
		return float(as_dict(a[1].get("town")).get("population", 0)) > float(as_dict(b[1].get("town")).get("population", 0)))
	section(body, "Towns", str(towns.size()))
	if towns.is_empty():
		empty(body, "No towns held")
	for entry: Array in towns:
		body.add_child(_town_row(entry[0], entry[1]))
	others.sort_custom(func(a: Array, b: Array) -> bool:
		return String(a[1]) < String(b[1]) if String(a[1]) != String(b[1]) else int(a[0]) < int(b[0]))
	section(body, "Docks and structures", str(others.size()))
	if others.is_empty():
		empty(body, "None built")
	for entry: Array in others:
		var index: int = entry[0]
		var panel := card(fly.bind(index))
		var line := HudKit.row(10)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_child(name_label(String(entry[1])))
		line.add_child(figure(_at(index), HudKit.MUTED, 10))
		if String(entry[2]) != "":
			line.add_child(figure(String(entry[2]), entry[3], 11, 96.0 if host.is_phone() else 130.0))
		panel.add_child(line)
		body.add_child(panel)


func _at(index: int) -> String:
	var width := game.world.width
	return "(%d,%d)" % [index % width, index / width]


## [text, colour] for a building's state.
func _status(overlay: Dictionary) -> Array:
	var status := String(overlay.get("status", ""))
	if status == "active":
		return ["Active", GOOD]
	if status == "under_construction":
		var ends := float(overlay.get("completesAt", 0))
		return ["Building %s" % span(ends - session.now_ms()) if ends > 0.0 else "Building", HudKit.GOLD]
	return [words(status), HudKit.MUTED]


func _town_row(index: int, state: Dictionary) -> Control:
	var town := as_dict(state.get("town"))
	var panel := card(fly.bind(index))
	var column := HudKit.column(1)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(name_label(String(pick(town, ["name"], state.get("townName", "Town")))))
	if town.has("goldPerMinute"):
		line.add_child(figure("%s coin/day" % signed(per_day(town["goldPerMinute"])), HudKit.GOLD, 11))
	column.add_child(line)
	var facts := PackedStringArray()
	var tier := String(pick(town, ["populationTier"], state.get("townPopulationTier", "")))
	if tier != "":
		facts.append(words(tier))
	if town.has("population"):
		facts.append("%s pop" % num(float(town["population"])))
	facts.append(_at(index))
	var under := HudKit.row(10)
	under.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var detail := figure(" · ".join(facts), HudKit.MUTED, 10)
	detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail.clip_text = true
	under.add_child(detail)
	if town.has("isFed"):
		var fed := bool(town["isFed"])
		under.add_child(figure("Fed" if fed else "Unfed", GOOD if fed else HudKit.ALERT, 10))
	column.add_child(under)
	panel.add_child(column)
	return panel
