class_name HudScreenTownExtras
extends RefCounted
## The left panel's warnings (client-hud-v2-town.ts leftPanelHtml):
## the FOOD fix under an unfed town's growth bar (foodFixButtonHtml, the
## tracker's own fix: OrdersTrackerRows.food), the Unruly biota alert and the
## "Sedative biota" bonus row with its next steps (client-hud-v2-town-biota.ts,
## -biota-steps.ts, -biota-fix.ts, from the simulation's
## manpowerBreakdown.biotaTowns), and the "Dormant" list (townDormantRows).

const K := preload("res://scripts/hud_screen_town_kit.gd")
const SLOTS_PER_SITE := 2  # BIOTA_SLOTS_PER_SITE
const VIVARIUM_SLOTS := 1  # VIVARIUM_BIOTA_SLOTS
const SLOT_NAMES := {"FOOD": "Food", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite"}
const HABITAT := "grows in grassland, plains, jungle and marsh"
const FIX_GOLD := Color("d9a84a")

var screen: HudScreenTown
var session: LiveSession
var town := -1
var phone := false


func _init(owner: HudScreenTown, at: int, compact: bool) -> void:
	screen = owner
	session = owner.session
	town = at
	phone = compact


## dormancyNeeds: "a Food slot", "a Titanium / Crystal slot".
static func slot_needs(resources: Array) -> String:
	return "a %s slot" % " / ".join(resources.map(func(r: Variant) -> String: return String(SLOT_NAMES.get(String(r), String(r).capitalize()))))


## The one-tap FOOD fix button ("Expand to grain ›"), or null.
func food_fix() -> Control:
	var tile := session.tile(town)
	if tile.get("town", {}).get("isFed") != false or screen.game == null:
		return null
	var food: Dictionary = screen.game.orders.tracker.rows.food()
	var fix: Dictionary = food.get("fix", {})
	if fix.is_empty():
		return null
	var button := K.label_button(String(fix["label"]) + " ›", HudKit.body_font, 12, Color("ffe9b0"), Color(FIX_GOLD, 0.14), FIX_GOLD, FIX_GOLD)
	button.add_theme_stylebox_override("hover", HudKit.box(Color(FIX_GOLD, 0.28), FIX_GOLD, 0))
	for state: String in ["normal", "hover", "pressed"]:
		var box: StyleBoxFlat = button.get_theme_stylebox(state)
		box.content_margin_left = 10
		box.content_margin_right = 10
		box.content_margin_top = 4
		box.content_margin_bottom = 4
	button.custom_minimum_size.y = 44 if phone else 0
	button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var at: int = fix["index"]
	var run: Callable = fix.get("run", Callable())
	button.pressed.connect(func() -> void:
		screen.host.close()
		var game: LiveGame = screen.game
		game.fly_to(at)
		if run.is_valid():
			run.call()  # "Build N Farm Plots": queued in that town, the map there
			return
		var ready: bool = game.actions.list(at).any(func(row: Dictionary) -> bool: return row["id"] == "settle" and not bool(row["disabled"]))
		if ready:
			game.actions.run(at, "settle")
		game.host._select_tile(Vector2i(at % session.world.width, at / session.world.width)))
	return K.pad(button, [6, 0, 0, 0])


## The simulation's biota record for this town (BiotaTownStatus), or {}.
func biota_status() -> Dictionary:
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	var list: Variant = breakdown.get("biotaTowns") if breakdown is Dictionary else null
	var key := "%d,%d" % [town % session.world.width, town / session.world.width]
	for entry: Variant in list if list is Array else []:
		if entry is Dictionary and String(entry.get("tileKey", "")) == key:
			return entry
	return {}


## "Unruly · missing 420 cap" while short; "" otherwise.
func unruly_note(status: Dictionary) -> String:
	if status.is_empty() or int(status.get("received", 0)) >= int(status.get("needed", 0)):
		return ""
	var cap := roundi(float(status.get("missingCap", 0)))
	return "Unruly · missing %s cap" % HudScreenTownText.fmt(cap) if cap > 0 else "Unruly · short of biota"


func missing_text(status: Dictionary) -> String:
	var parts := PackedStringArray()
	var cap := roundi(float(status.get("missingCap", 0)))
	var coin := roundi(float(status.get("missingGoldPerMinute", 0)) * 1440.0)
	if cap > 0:
		parts.append("%s manpower cap" % HudScreenTownText.fmt(cap))
	if coin > 0:
		parts.append("%s Coin/day" % HudScreenTownText.fmt(coin))
	return " and ".join(parts)


## biotaSteps: what to do next, each {kind, x, y, ...}.
func steps(status: Dictionary) -> Array:
	var out: Array = []
	var network: Dictionary = BuildCatalogState.data().get("networks", {}).get("LUXURY_BIOTA", {})
	var charter := String(network.get("tech", ""))
	var state := BuildCatalogState.new(session)
	var has_charter := state.researched(charter)
	if not has_charter:
		out.append({"kind": "research", "tech": charter, "name": state.tech_name(charter), "first": first_open_tech(session, charter)})
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	var others := 0
	for entry: Variant in breakdown.get("biotaTowns", []) if breakdown is Dictionary else []:
		if entry is Dictionary and entry != status:
			others += int(entry.get("received", 0))
	if others > 0:
		out.append({"kind": "taken", "slots": others})
	var found := {}
	var owns_any := false
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("resource", "")) != "LUXURY_BIOTA":
			continue
		if String(tile.get("ownerId", "")) == session.self_id:
			owns_any = true
			var works: Variant = tile.get("economicStructure")
			var estate: bool = works is Dictionary and String(works.get("type", "")) == String(network.get("building", ""))
			var kind := "idle" if not estate else ("building" if String(works.get("status", "")) == "under_construction" else ("inactive" if String(works.get("status", "")) != "active" else ""))
			if kind != "":
				_nearer(found, kind, index)
		else:
			_nearer(found, "seen", index)
	if found.has("idle"):
		var idle: int = found["idle"]
		out.append(_at("garrison" if String(session.tile(idle).get("ownershipState", "")) != "SETTLED" else ("build" if has_charter else "owned"), idle))
	elif found.has("inactive"):
		out.append(_at("inactive", found["inactive"]))
	elif found.has("building"):
		out.append(_at("building", found["building"]))
	elif found.has("seen"):
		out.append(_at("capture", found["seen"]))
	else:
		out.append({"kind": "more" if owns_any else "search"})
	var vivarium := {"kind": "vivarium", "researched": state.researched(String(BuildCatalogState.action("build_vivarium").get("tech", ""))), "plots": _vivarium_plots(state), "first": first_open_tech(session, String(BuildCatalogState.action("build_vivarium").get("tech", "")))}
	if found.has("idle") or found.has("inactive") or found.has("building"):
		out.append(vivarium)
		return out
	vivarium["lead"] = true
	var taken := out.filter(func(s: Dictionary) -> bool: return s["kind"] == "taken")
	return taken + [vivarium] + out.filter(func(s: Dictionary) -> bool: return s["kind"] != "taken")


func _at(kind: String, index: int) -> Dictionary:
	return {"kind": kind, "x": index % session.world.width, "y": index / session.world.width, "index": index}


func _nearer(found: Dictionary, key: String, index: int) -> void:
	if not found.has(key) or _distance(index) < _distance(found[key]):
		found[key] = index


## wrappedChebyshevDistance from the town.
func _distance(index: int) -> int:
	var world := session.world
	var dx := absi(index % world.width - town % world.width)
	var dy := absi(index / world.width - town / world.width)
	return maxi(mini(dx, world.width - dx), mini(dy, world.height - dy))


func _vivarium_plots(state: BuildCatalogState) -> String:
	var counts := {"built": 0, "building": 0, "open": 0, "locked": 0}
	for plot: Dictionary in BuildCatalogTown.plots(state, town):
		counts[plot["state"]] += 1
	if counts["open"] > 0:
		return "open"
	if counts["locked"] > 0:
		return "garrison"
	return "full" if counts["building"] == 0 and counts["built"] > 0 else ""


## One step line (stepHtml), as plain text.
func step_text(step: Dictionary) -> String:
	var estate := String(BuildCatalogState.data().get("networks", {}).get("LUXURY_BIOTA", {}).get("buildingName", "Cultivation Estate"))
	var at := "(%d, %d)" % [step.get("x", 0), step.get("y", 0)]
	match String(step["kind"]):
		"research":
			return "Research %s" % step["name"]
		"taken":
			return "%d %s to towns held longer" % [step["slots"], "slot goes" if step["slots"] == 1 else "slots go"]
		"build":
			return "Build a %s (+%d slots) on your biota at %s" % [estate, SLOTS_PER_SITE, at]
		"owned":
			return "Your biota at %s" % at
		"garrison":
			return "Garrison your biota at %s" % at
		"inactive":
			return "%s inactive at %s" % [estate, at]
		"building":
			return "%s going up at %s" % [estate, at]
		"capture":
			return "Nearest biota %s" % at
		"search":
			return "No biota seen yet · %s" % HABITAT
		"more":
			return "Capture more biota · %s" % HABITAT
	var gives := "(+%d slot each)" % VIVARIUM_SLOTS
	var lead := step.has("lead")
	if not step["researched"]:
		return "%s Census Office for a Vivarium %s" % ["Research" if lead else "Or research", gives]
	var note: String = {"garrison": " · claim and garrison a plot first", "full": " · every plot is taken: remove a building to make room"}.get(step["plots"], "")
	return "%s a Vivarium on this town's support tiles %s%s" % ["Build" if lead else "Or build", gives, note]


## The Manifest that can be commissioned now, and how many the goal takes: the goal's own page is locked until then.
func _research(step: Dictionary, tech: String, tech_name: String) -> Array:
	var first: Dictionary = step.get("first", {})
	if int(first.get("of", 0)) > 1:
		return ["Research %s (1 of %d)" % [first["name"], first["of"]], screen.open_tech.bind(String(first["tech"]))]
	return ["Research %s" % tech_name, screen.open_tech.bind(tech)]


## firstOpenTech (client-hud-v2-first-open-tech.ts): {tech, name, of}, or {} once the goal is held.
static func first_open_tech(live: LiveSession, goal: String) -> Dictionary:
	var by_id := {}
	for tech: Variant in live.tech_catalog:
		if tech is Dictionary:
			by_id[String(tech.get("id", ""))] = tech
	var missing := {}
	var queue: Array[String] = [goal]
	while not queue.is_empty():
		var id: String = queue.pop_back()
		if live.has_tech(id) or missing.has(id) or not by_id.has(id):
			continue
		missing[id] = true
		for before: Variant in _prereqs(by_id[id]):
			queue.append(String(before))
	var open: Array = missing.keys().map(func(id: String) -> Dictionary: return by_id[id]).filter(func(tech: Dictionary) -> bool:
		return _prereqs(tech).all(func(id: Variant) -> bool: return live.has_tech(String(id))))
	if open.is_empty():
		return {}
	open.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return int(a.get("tier", 0)) < int(b.get("tier", 0)) if int(a.get("tier", 0)) != int(b.get("tier", 0)) else String(a.get("name", "")).naturalnocasecmp_to(String(b.get("name", ""))) < 0)
	return {"tech": String(open[0].get("id", "")), "name": String(open[0].get("name", "")), "of": missing.size()}


static func _prereqs(tech: Dictionary) -> Array:
	return tech["prereqIds"] if tech.get("prereqIds") is Array else []


## biotaFix: the first step one tap acts on, as [label, Callable], or [].
func fix(list: Array) -> Array:
	for step: Dictionary in list:
		var at := "(%d, %d)" % [step.get("x", 0), step.get("y", 0)]
		match String(step["kind"]):
			"vivarium":
				if not step["researched"]:
					return _research(step, String(BuildCatalogState.action("build_vivarium").get("tech", "")), "Census Office")
				if step["plots"] in ["full", "garrison"]:
					continue
				return ["Build Vivarium", screen.pick_build.bind("build_vivarium")]
			"research":
				return _research(step, String(step["tech"]), String(step["name"]))
			"build":
				return ["Build Estate at %s" % at, _goto.bind(step["index"])]
			"owned":
				return ["Go to your biota %s" % at, _goto.bind(step["index"])]
			"garrison":
				return ["Garrison biota at %s" % at, _goto.bind(step["index"])]
			"inactive":
				return ["Go to idle Estate %s" % at, _goto.bind(step["index"])]
			"capture":
				return ["Capture biota at %s" % at, _goto.bind(step["index"])]
	return []


func _goto(index: int) -> void:
	screen.host.close()
	screen.game.fly_to(index)
	screen.game.host._select_tile(Vector2i(index % session.world.width, index / session.world.width))


## .v2t-biota-alert: what the town needs and misses, what biota is, the fix, where biota is.
func biota_alert(status: Dictionary, list: Array) -> Control:
	if unruly_note(status) == "":
		return null
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	box.add_child(K.cinzel("Unruly: needs %d more sedative biota" % (int(status["needed"]) - int(status["received"])), 15, HudKit.AMBER))
	var missing := missing_text(status)
	if missing != "":
		box.add_child(K.spectral("Missing %s" % missing, 14, HudKit.AMBER, true))
	box.add_child(K.spectral(explainer(), 13, HudKit.TAN, true))
	var made := fix(list)
	if not made.is_empty():
		box.add_child(fix_button(made))
	var where := where_button(list, made)
	if where != null:
		box.add_child(where)
	var frame := K.panel(Color(214 / 255.0, 140 / 255.0, 60 / 255.0, 0.08), HudKit.AMBER, [1, 1, 1, 1])
	frame.add_child(K.pad(box, [10, 12, 10, 12]))
	return K.pad(frame, [6, 12, 4, 12] if phone else [8, 18, 4, 18])


## BIOTA_EXPLAINER: what sedative biota is and how it is supplied.
func explainer() -> String:
	var network: Dictionary = BuildCatalogState.data().get("networks", {}).get("LUXURY_BIOTA", {})
	return "Sedative biota (❋) is a map resource that %s. A %s on one you have settled supplies %d slots; a Vivarium on this town's support tiles covers %d." % [HABITAT, network.get("buildingName", "Cultivation Estate"), SLOTS_PER_SITE, VIVARIUM_SLOTS]


## biotaFixButtonHtml: the fix as the primary button.
func fix_button(made: Array) -> Control:
	var button := K.label_button(made[0], HudKit.title_font, 13, Color("120f0b"), HudKit.GOLD, HudKit.GOLD, HudKit.GOLD_HI)
	button.custom_minimum_size.y = 44
	button.pressed.connect(made[1])
	return button


## biotaWhereHtml: "Show biota at (x, y)" (Resources lens on, camera there) or
## "Show resources on the map" (lens alone); null when the fix already goes there.
func where_button(list: Array, made: Array) -> Control:
	var site: Dictionary = {}
	for step: Dictionary in list:
		if step.has("index"):
			site = step
			break
	if not site.is_empty() and not made.is_empty() and String(made[0]).ends_with("(%d, %d)" % [site["x"], site["y"]]):
		return null
	var where := K.label_button("Show biota at (%d, %d)" % [site["x"], site["y"]] if not site.is_empty() else "Show resources on the map", HudKit.title_font, 13, HudKit.TEXT, HudKit.WELL, HudKit.GILT, HudKit.GOLD)
	where.custom_minimum_size.y = 44
	where.pressed.connect(func() -> void:
		# client-hud-v2-town-click.ts data-v2-biota-lens: close, Resources lens, fly to the site.
		var lens := HudLens.of(screen.game.host.hud)
		screen.host.close()
		if lens != null:
			lens.pick("resources")
		if not site.is_empty():
			screen.game.fly_to(site["index"]))
	return where


## The "Sedative biota" Town-bonuses row, with its step lines while short; null for a town that needs none.
func biota_row(status: Dictionary, list: Array) -> Control:
	var needed := int(status.get("needed", 0))
	if needed <= 0:
		return null
	var received := int(status.get("received", 0))
	var short := received < needed
	var local := " (%d from Vivaria)" % int(status["local"]) if int(status.get("local", 0)) > 0 else ""
	var head := "%s%s %d of %d%s" % ["●".repeat(received), "○".repeat(maxi(0, needed - received)), received, needed, local]
	var tier := HudScreenTownText.tier_label(String(session.tile(town).get("town", {}).get("populationTier", "")))
	var effect := "Gives a Town's manpower and Coin" if received == 0 else "Gives part of a %s's extra manpower and Coin" % tier
	var detail := (head if missing_text(status) != "" else "%s · %s" % [head, effect]) if short else "%s · Full manpower and Coin" % head
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 0)
	box.add_child(K.spectral("Unruly · sedative biota" if short else "Sedative biota", 14, HudKit.TEXT, true))
	box.add_child(K.spectral(detail, 12, HudKit.RED_HI if short else HudKit.GREEN, true))
	if short:
		for step: Dictionary in list:
			box.add_child(K.spectral(step_text(step), 12, HudKit.MUTED, true))
	return K.pad(box, [4, 12, 4, 12] if phone else [6, 18, 6, 18])


## The "Dormant" list: this town's buildings left without an upkeep slot; null when none.
func dormant() -> Control:
	var rows: Array = []
	var list: Variant = session.player.get("dormantStructures")
	var state := BuildCatalogState.new(session)
	for entry: Variant in list if list is Array else []:
		if not (entry is Dictionary) or (entry.get("resources", []) as Array).is_empty():
			continue
		var parts := String(entry.get("key", "")).split(":")
		var at := String(parts[0]).split(",")
		if parts.size() != 2 or at.size() != 2:
			continue
		var index := session.world.index_of(int(at[0]), int(at[1]))
		var tile := session.tile(index)
		if String(tile.get("ownerId", "")) != session.self_id or (index != town and state.assigned_town(index) != town):
			continue
		var standing: Variant = tile.get(parts[1])
		if not (standing is Dictionary):
			continue
		var type := String(standing.get("type", "")) if parts[1] == "economicStructure" else ("OBSERVATORY" if parts[1] == "observatory" else String(standing.get("variant", "FORT" if parts[1] == "fort" else "SIEGE_BATTERY")))
		rows.append([String(BuildCatalogState.structure(type).get("name", type.capitalize())), "Needs %s" % slot_needs(entry["resources"])])
	if rows.is_empty():
		return null
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	column.add_child(K.pad(K.cinzel("Dormant", 12, HudKit.GOLD, 1.44), [8, 12, 4, 12] if phone else [14, 18, 6, 18]))
	for row: Array in rows:
		var box := VBoxContainer.new()
		box.add_theme_constant_override("separation", 0)
		box.add_child(K.spectral(row[0], 14, HudKit.TEXT, true))
		box.add_child(K.spectral(row[1], 12, HudKit.RED_HI, true))
		column.add_child(K.pad(box, [4, 12, 4, 12] if phone else [6, 18, 6, 18]))
	return column
