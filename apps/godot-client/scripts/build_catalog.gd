class_name BuildCatalog
extends RefCounted
## The shared build list: what our own tile (or a town) can build, greyed
## with the web's reasons, in the web's tabs. Shared by the Town screen and
## the tile panel's "Build" list. Ported from splitTileActionsIntoTabs /
## presentTechLockedTileAction / techLockedBuildingRow
## (client-tile-action-support), the tab grouping
## (client-tile-menu-building-category.ts) and the wire payloads
## (client-build-wire-payload.ts). Tables: data/build_catalog.json, made by
## tools/export-build-catalog.mjs from the web's own definitions.
##
## A row is a Dictionary:
##   id        "build_manufactory" (the web's action id)
##   label     "Build Manufactory"
##   detail    the row's description
##   cost      the cost line ("150 manpower • 1m • … • Upkeep: 1 FOOD slot")
##   disabled  bool;  reason  why ("Need a free FOOD slot"), "" when enabled
##   tech_id   set on a locked row: the research it waits on (open the Manifest there)
##   category  "military" | "resource" | "town_support" | "infrastructure" | "monument"
##   art       res:// path of the row's icon (or "");  crop  Rect2 in 0..1 of the art
##   structure the structure type it places ("" for the AFC call-down)
##   tiers     on Fortify / Siege: [{variant, label, stat, cost, disabled, reason, tech_id, ...}]
##   target    tile index the build goes on (for a town: the plot it would take)
## Send one with BuildCatalog.send(session, row[, tier_variant]).

const PREFIX := "build_"
const SHOWN_WHEN_LOCKED := ["build_hydrogarden", "build_hydrogarden_plot"]


## Every build row our tile `index` offers (enabled, greyed, and locked
## behind research), sorted the web's way.
static func rows_for_tile(session: LiveSession, index: int) -> Array:
	var state := BuildCatalogState.new(session)
	var rows := _present(state, _raw(state, index), index)
	BuildCatalogSlots.gate(state, rows, index)
	return rows


## The Town screen's list: the town tile's rows, each aimed at the plot the
## web's Place would use (the first support plot where it can be built), or
## the town tile itself while no plot qualifies.
static func rows_for_town(session: LiveSession, town: int) -> Array:
	var state := BuildCatalogState.new(session)
	var rows := _present(state, _raw(state, town), town)
	BuildCatalogSlots.gate(state, rows, town)
	var candidates := _plot_rows(state, town)
	var sites := BuildingSite.new(state, town)
	for row: Dictionary in rows:
		if row["disabled"] or not BuildCatalogState.structure(String(row["structure"])).get("requiresTownOrSupport", false):
			continue
		var takes: Array = []
		for plot: Array in candidates:
			if (plot[1] as Array).any(func(other: Dictionary) -> bool: return other["id"] == row["id"] and not other["disabled"]):
				takes.append(plot[0])
				if not BuildingSite.BITS.has(String(row["structure"])):
					break  # it gives the same everywhere: the first will do
		if not takes.is_empty():
			row["target"] = sites.best(String(row["structure"]), takes)
		if row["target"] == town:
			# Never a silent Place: no plot can take this building.
			row["disabled"] = true
			row["reason"] = BuildCatalogTown.no_plot_reason(state, town, String(row["structure"]))
	return rows


## The tabs present in `rows`, in the web's order: [{id, label, count}].
static func categories(rows: Array) -> Array:
	var data := BuildCatalogState.data()
	var out: Array = []
	for id: Variant in data.get("categoryOrder", []):
		var count := 0
		for row: Dictionary in rows:
			if row["category"] == id:
				count += 1
		if count > 0:
			out.append({"id": String(id), "label": String(data.get("categoryLabels", {}).get(id, id)), "count": count})
	return out


## The tab to open on (initialBuildingCategory): Resource, else Town Support,
## else the first tab, counting only rows not locked behind research.
static func default_category(rows: Array) -> String:
	# defaultBuildCategory looks at the buildable list, not the research-locked rows.
	var tabs := categories(rows.filter(func(row: Dictionary) -> bool: return String(row.get("tech_id", "")) == ""))
	if tabs.is_empty():
		tabs = categories(rows)
	for preferred: String in ["resource", "town_support"]:
		for tab: Dictionary in tabs:
			if tab["id"] == preferred:
				return preferred
	return String(tabs[0]["id"]) if not tabs.is_empty() else ""


## The command the web sends for `row` (and a chosen tier of Fortify / Siege):
## {type, fields} with x, y of the target tile.
static func command_for(session: LiveSession, row: Dictionary, variant := "") -> Dictionary:
	var target := int(row.get("target", -1))
	var fields := {"x": target % session.world.width, "y": target / session.world.width}
	if row["id"] == "build_afc":
		return {"type": "BUILD_AFC", "fields": fields}
	var structure := String(row.get("structure", ""))
	if variant != "":
		for tier: Dictionary in row.get("tiers", []):
			if tier["variant"] == variant:
				structure = String(tier["structure"])
				if String(tier.get("tier", "")) != "":
					fields["tier"] = tier["tier"]
	match structure:
		"FORT":
			return {"type": "BUILD_FORT", "fields": fields}
		"OBSERVATORY":
			return {"type": "BUILD_OBSERVATORY", "fields": fields}
		"SIEGE_BATTERY":
			return {"type": "BUILD_SIEGE_BATTERY", "fields": fields}
	fields["structureType"] = structure
	return {"type": "BUILD_ECONOMIC_STRUCTURE", "fields": fields}


## Sends `row` (no optimistic state: the map changes when the server says so).
## `extra` adds fields (a refinery's fieldX / fieldY). With every development
## slot busy, or builds already waiting, it joins the development queue
## (queueDevelopmentAction → DEV_QUEUE_ENQUEUE) instead. Returns the command
## id, or "" when the row (or tier) is disabled.
static func send(session: LiveSession, row: Dictionary, variant := "", extra := {}) -> String:
	if row.get("disabled", true) and variant == "":
		return ""
	for tier: Dictionary in row.get("tiers", []):
		if tier["variant"] == variant and tier["disabled"]:
			return ""
	if row.has("tiers") and variant == "":
		return ""
	var order := command_for(session, row, variant)
	var fields: Dictionary = order["fields"]
	fields.merge(extra, true)
	if queues(session) and order["type"] != "BUILD_AFC":
		var entry := {"x": fields["x"], "y": fields["y"], "tileKey": "%d,%d" % [fields["x"], fields["y"]], "kind": "BUILD"}
		entry["structureType"] = String(fields.get("structureType", {"BUILD_FORT": "FORT", "BUILD_OBSERVATORY": "OBSERVATORY", "BUILD_SIEGE_BATTERY": "SIEGE_BATTERY"}.get(order["type"], "")))
		for key: String in ["tier", "fieldX", "fieldY"]:
			if fields.has(key):
				entry[key] = fields[key]
		return BuildCatalogPlan.enqueue(session, entry)  # past the server's 20: "planned" on this device
	return session.command(String(order["type"]), fields)


## True when a build would wait in the development queue: every slot busy, or
## builds already queued ahead of it.
static func queues(session: LiveSession) -> bool:
	var queue: Variant = session.player.get("devQueue")
	var waiting := (queue is Array and not (queue as Array).is_empty()) or not BuildCatalogPlan.of(session).entries.is_empty()
	return waiting or int(session.player.get("activeDevelopmentProcessCount", 0)) >= int(session.player.get("developmentProcessLimit", 3))


static func _raw(state: BuildCatalogState, index: int) -> Array:
	var tile := state.tile(index)
	if String(tile.get("ownerId", "")) != state.me():
		return []
	var rules := BuildCatalogRules.new(state, index)
	var town := BuildCatalogTown.new(rules)
	var rows := rules.rows()
	rows.append_array(town.resource_rows())
	rows.append_array(town.town_rows())
	rows.append_array(town.dock_rows())
	return rows


## Each support plot of `town` with the rows it offers, in ring order.
static func _plot_rows(state: BuildCatalogState, town: int) -> Array:
	var out: Array = []
	for plot: Dictionary in BuildCatalogTown.plots(state, town):
		if plot["state"] != "open":
			continue
		var tile := state.tile(plot["index"])
		if tile.get("afc") is Dictionary:
			continue
		out.append([plot["index"], _raw(state, plot["index"])])
	return out


## presentTechLockedTileAction + techLockedBuildingRow, then the tab sort.
static func _present(state: BuildCatalogState, rows: Array, index: int) -> Array:
	var shown: Array = []
	var locked: Array = []
	for row: Dictionary in rows:
		var id := String(row["id"])
		if not id.begins_with(PREFIX):
			continue
		var spec := BuildCatalogState.action(id)
		var tech: Variant = spec.get("tech") if String(spec.get("tech", "")) != "" else null
		row["target"] = index
		row["tech_id"] = ""
		row["category"] = String(spec.get("category", "infrastructure"))
		row["rank"] = int(spec.get("sortRank", 99))
		_art(row, spec)
		if _hidden(state, row, tech):
			var keep := id in SHOWN_WHEN_LOCKED or _is_network(id)
			if tech is String and state.researched(tech):
				# Researched, but the AFC module isn't installed on an active AFC yet.
				if keep and not row["disabled"]:
					row["disabled"] = true
					row["reason"] = "Install %s on an active AFC" % state.tech_name(tech)
					shown.append(row)
				continue
			if not (tech is String):
				continue
			if row["disabled"] and not String(row["reason"]).begins_with("Requires "):
				continue
			row["disabled"] = true
			row["reason"] = "Requires %s" % state.tech_name(tech)
			row["tech_id"] = tech
			(shown if keep else locked).append(row)
			continue
		shown.append(row)
	for list: Array in [shown, locked]:
		_stable_rank_sort(list)
	shown.append_array(locked)
	return shown


static func _hidden(state: BuildCatalogState, row: Dictionary, tech: Variant) -> bool:
	if tech is String:
		if state.module_installed(tech):
			return false
		if not state.researched(tech):
			return true
		return state.is_module(tech)
	if not row["disabled"] or String(row["reason"]) == "":
		return false
	return String(row["reason"]).begins_with("Requires") or String(row["reason"]).begins_with("Need reveal capability")


static func _is_network(id: String) -> bool:
	for network: Variant in BuildCatalogState.data().get("networks", {}).values():
		if String(network.get("action", "")) == id:
			return true
	return false


static func _stable_rank_sort(list: Array) -> void:
	for i in list.size():
		list[i]["order"] = i
	list.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["rank"] < b["rank"] or (a["rank"] == b["rank"] and a["order"] < b["order"]))


static func _art(row: Dictionary, spec: Dictionary) -> void:
	var art: Variant = spec.get("art")
	if art is Dictionary and art.get("file") is String:
		row["art"] = "res://icons/" + String(art["file"])
		var crop: Variant = art.get("crop")
		row["crop"] = Rect2(crop[0], crop[1], crop[2], crop[3]) if crop is Array and crop.size() == 4 else Rect2(0, 0, 1, 1)
	else:
		row["art"] = ""
		row["crop"] = Rect2(0, 0, 1, 1)
