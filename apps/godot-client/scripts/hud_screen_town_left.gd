class_name HudScreenTownLeft
extends RefCounted
## The Town screen's left panel (client-hud-v2-town.ts leftPanelHtml): name
## row with the town steppers, growth bar, Upgrade, the stats grid with the
## build plots card, the focus card, "Town bonuses" and "In this town".

const K := preload("res://scripts/hud_screen_town_kit.gd")
const T := preload("res://scripts/hud_screen_town_text.gd")
const D := preload("res://scripts/hud_screen_towns_data.gd")
const PLOT_LEGEND := {"built": "built", "building": "in progress", "open": "open", "locked": "to garrison"}

var screen: HudScreenTown
var session: LiveSession
var index := -1
var phone := false


func _init(owner: HudScreenTown, at: int, compact: bool) -> void:
	screen = owner
	session = owner.session
	index = at
	phone = compact


func build() -> VBoxContainer:
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var tile: Dictionary = session.tiles.get(index, {})
	var town: Dictionary = tile.get("town", {})
	var terrain := T.terrain(session, index, town)
	var tier := String(town.get("populationTier", "SETTLEMENT"))
	var man := T.manpower(tier, terrain[0], terrain[1])
	var focus: Control = null
	if String(tile.get("ownershipState", "")) == "SETTLED":
		focus = HudScreenTownFocus.new(screen, index, phone).build(float(man.get("regenPerMinute", 0)))
	var extras := HudScreenTownExtras.new(screen, index, phone)
	var biota := extras.biota_status()
	var steps := extras.steps(biota) if extras.unruly_note(biota) != "" else []
	column.add_child(_name_row(town, terrain))
	column.add_child(_growth(town, extras, biota))
	var alert := extras.biota_alert(biota, steps)
	if alert != null:
		column.add_child(alert)
	if phone and focus != null:
		# Phones: the focus card sits right under the growth bar (compact-screens .v2tf order).
		column.add_child(focus)
	var grow := HudScreenTownUpgrade.new(screen, index, phone).build(screen.action("grow_town"), extras, biota, alert != null)
	if grow != null:
		column.add_child(grow)
	column.add_child(_stats(tile, town, man, extras.unruly_note(biota)))
	if not phone and focus != null:
		column.add_child(focus)
	var dormant := extras.dormant()
	if dormant != null:
		column.add_child(dormant)
	column.add_child(_heading("Town bonuses"))
	var biota_row := extras.biota_row(biota, steps)
	if biota_row != null:
		column.add_child(biota_row)
	for row: Array in T.terrain_rows(terrain[0], terrain[1]):
		column.add_child(_bonus(row[0], row[1]))
	var totals: Variant = town.get("townModifierTotals")
	var farms := HudScreenTownFarmPlotsBuilt.rows(BuildCatalogState.new(session), index)
	if (totals is Array and not totals.is_empty()) or not farms.is_empty():
		column.add_child(_heading("In this town"))
	if totals is Array:
		for group: Variant in totals:
			if group is Dictionary:
				var mods := PackedStringArray()
				for m: Variant in group.get("modifiers", []):
					if m is Dictionary:
						mods.append("%s %s" % [m.get("statLabel", ""), m.get("valueText", "")])
				column.add_child(_bonus(String(group.get("heading", "")), " · ".join(mods)))
	for farm: Array in farms:
		column.add_child(_bonus(farm[0], farm[1]))
	column.add_child(K.pad(Control.new(), [0, 0, 10 if phone else 14, 0]))
	return column


func _name_row(town: Dictionary, terrain: Array) -> Control:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 0)
	var side := 44 if phone else 36
	var many := screen.town_list().size() > 1
	var back := _step("◁", -1, side, many)
	var next := _step("▷", 1, side, many)
	var name := VBoxContainer.new()
	name.add_theme_constant_override("separation", 0)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.alignment = BoxContainer.ALIGNMENT_CENTER
	var title := K.cinzel(String(town.get("name", "Town")), 19 if phone else 24, HudKit.GOLD_HI, 1.52 if phone else 1.92)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	title.clip_text = true
	var sub := K.spectral("%s · %s" % [T.tier_label(String(town.get("populationTier", ""))), T.character(terrain[0], terrain[1])], 13, HudKit.MUTED)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.add_child(title)
	name.add_child(sub)
	row.add_child(back)
	row.add_child(name)
	row.add_child(next)
	return K.pad(row, [8, 10, 2, 10] if phone else [14, 14, 6, 14])


func _step(glyph: String, by: int, side: int, enabled: bool) -> Control:
	var node := K.label_button(glyph, HudKit.body_regular_font, 16, HudKit.GOLD, HudKit.WELL, HudKit.LINE, HudKit.GOLD)
	node.custom_minimum_size = Vector2(side, side)
	node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	node.disabled = not enabled
	node.pressed.connect(screen.step.bind(by))
	return node


func _row(left: String, right: String, color := HudKit.TAN) -> Control:
	var row := HBoxContainer.new()
	var a := K.spectral(left, 13, color)
	a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(a)
	row.add_child(K.mono(right, 13, HudKit.TEXT if color == HudKit.TAN else color))
	return row


func _growth(town: Dictionary, extras: HudScreenTownExtras, biota: Dictionary) -> Control:
	var food_fix := extras.food_fix()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	var next := T.milestone(town)
	var upgrade: Variant = town.get("nextPopulationTierUpgrade")
	var target := float(upgrade["requiredPopulation"]) if upgrade is Dictionary and upgrade.has("requiredPopulation") else (float(next[1]) if not next.is_empty() else 0.0)
	var population := float(town.get("population", 0))
	box.add_child(_row("Growth to %s" % next[0] if not next.is_empty() else "Population", T.fmt(population) + (" / %s" % T.fmt(target) if target > 0.0 else "")))
	var track := ColorRect.new()
	track.color = K.BAR_TRACK
	track.custom_minimum_size = Vector2(0, 6)
	var fill := ColorRect.new()
	fill.color = K.TEAL
	var share := minf(1.0, round(population / target * 100.0) / 100.0) if target > 0.0 else 1.0
	track.resized.connect(func() -> void: fill.size = Vector2(track.size.x * share, 6))
	track.add_child(fill)
	box.add_child(track)
	if D.number(town.get("populationGrowthPerMinute")) or town.get("isFed") is bool:
		var now := session.now_ms()
		var stalled := T.paused(town, now)
		box.add_child(_row(T.eta(town, now), T.rate(town, now), HudKit.AMBER if stalled else HudKit.TAN))
	var biota_note := HudScreenTownUpgradeRules.growth_note(BuildCatalogState.new(session), index, population, target, String(next[0]) if not next.is_empty() else "")
	if biota_note != "":
		var acts: Array[Control] = []
		if " needs " in biota_note:  # one town's own need; a shared shortfall names no town to fix
			var steps := extras.steps(biota)
			var made := extras.fix(steps)
			if not made.is_empty():
				acts.append(extras.fix_button(made))
			var where := extras.where_button(steps, made)
			if where != null:
				acts.append(where)
		_fold(box, "❋ " + biota_note, extras.explainer(), acts)
	if food_fix != null:
		box.add_child(food_fix)
	return K.pad(box, [6, 12, 6, 12] if phone else [10, 18, 10, 18])


## growthBiotaHtml's fold: tapping the line shows or hides what biota is, and the first step towards it.
static func _fold(box: Container, title: String, body: String, acts: Array[Control] = []) -> void:
	var line := K.spectral(title, 13, HudKit.AMBER, true)
	line.mouse_filter = Control.MOUSE_FILTER_STOP
	line.custom_minimum_size.y = 32
	line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var what := K.spectral(body, 13, HudKit.TAN, true)
	what.visible = false
	line.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
			what.visible = not what.visible
			for act in acts:
				act.visible = what.visible)
	box.add_child(line)
	box.add_child(what)
	for act in acts:
		act.visible = false
		box.add_child(act)


func _stats(tile: Dictionary, town: Dictionary, man: Dictionary, unruly: String) -> Control:
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 1)
	grid.add_theme_constant_override("v_separation", 1)
	var now := session.now_ms()
	var fed := T.coin_note(town)
	var garrisoned := String(tile.get("ownershipState", "")) == "SETTLED"
	var coin_v := "—"
	var warn: bool = town.get("isFed") == false or T.plot_note(town) != ""
	if not garrisoned:
		coin_v = "Not garrisoned"
		fed = "Garrison to start coin"
		warn = true
	elif D.number(town.get("goldPerMinute")):
		coin_v = "+%s/day" % T.fmt(D.coin_per_minute(tile, now) * 1440.0)
	elif town.get("isFed") is bool:
		coin_v = "…"
	var focus: Array = D.MULT.get(D.shown_focus(town), D.MULT["BALANCED"])
	var refill := T.per_batch(float(man.get("regenPerMinute", 0)) * float(focus[1]))
	var demand := int(town.get("foodSlotDemand", BuildCatalogState.data().get("town", {}).get("foodDemand", {}).get(String(town.get("populationTier", "")), 0)))
	var base := int(BuildCatalogState.data().get("town", {}).get("foodDemand", {}).get(String(town.get("populationTier", "")), demand))
	grid.add_child(_stat("COIN", coin_v, fed, HudKit.AMBER if warn else HudKit.TEXT))
	var base_note := unruly if unruly != "" else "Base town"
	grid.add_child(_stat("MANPOWER CAP", "+%s" % T.fmt(float(man.get("cap", 0))), "Starts once garrisoned" if not garrisoned else "%s · +%s per refill" % [base_note, T.fmt(refill)], HudKit.AMBER if not garrisoned or unruly != "" else HudKit.GOLD_HI))
	grid.add_child(_stat("FOOD UPKEEP", "%d slots" % demand, "%d base · %d waived by upgrades" % [base, base - demand] if demand < base else "", HudKit.TEXT))
	grid.add_child(_plots())
	var frame := K.panel(HudKit.LINE, HudKit.LINE, [1, 1, 1, 1])
	frame.add_child(grid)
	return K.pad(frame, [4, 12, 4, 12] if phone else [6, 18, 6, 18])


func _cell() -> Array:
	var cell := K.panel(HudKit.WELL, HudKit.WELL, [0, 0, 0, 0])
	cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 2)
	cell.add_child(K.pad(box, [6, 8, 6, 8] if phone else [10, 12, 10, 12]))
	return [cell, box]


func _stat(key: String, value: String, note: String, color: Color) -> Control:
	var made := _cell()
	var k := K.mono(key, 10, HudKit.MUTED)
	HudKit.track(k, 1.0)
	k.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	made[1].add_child(k)
	var v := K.mono(value, 14 if phone else 17, color, true)
	v.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	made[1].add_child(v)
	if note != "":
		made[1].add_child(K.spectral(note, 12, HudKit.MUTED, true))
	return made[0]


## townPlotsStatHtml: "2 open", pips grouped by state, and the legend.
func _plots() -> Control:
	var state := BuildCatalogState.new(session)
	var plots := BuildCatalogTown.plots(state, index)
	var made := _cell()
	var k := K.mono("BUILD PLOTS", 10, HudKit.MUTED)
	HudKit.track(k, 1.0)
	made[1].add_child(k)
	if plots.is_empty():
		made[1].add_child(K.mono("—", 14 if phone else 17, HudKit.TEXT, true))
		made[1].add_child(K.spectral("Grow to a Town for a support ring", 12, HudKit.MUTED, true))
		return made[0]
	var counts := {"built": 0, "building": 0, "open": 0, "locked": 0}
	for plot: Dictionary in plots:
		counts[plot["state"]] += 1
	var value := "%d open" % counts["open"] if counts["open"] > 0 else ("0 open" if counts["locked"] > 0 else "Full")
	made[1].add_child(K.mono(value, 14 if phone else 17, HudKit.GOLD_HI if counts["open"] > 0 else HudKit.TEXT, true))
	var pips := HFlowContainer.new()
	pips.add_theme_constant_override("h_separation", 3)
	pips.add_theme_constant_override("v_separation", 3)
	for kind: String in ["built", "building", "open", "locked"]:
		for i in int(counts[kind]):
			pips.add_child(_pip(kind))
	made[1].add_child(pips)
	for kind: String in ["built", "building", "open", "locked"]:
		if counts[kind] > 0:
			var line := HBoxContainer.new()
			line.add_theme_constant_override("separation", 4)
			var pip := _pip(kind)
			pip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			line.add_child(pip)
			line.add_child(K.spectral("%d %s" % [counts[kind], PLOT_LEGEND[kind]], 12, HudKit.MUTED))
			made[1].add_child(line)
	return made[0]


## .v2t-plot-*: built solid gold, building gold-edged, open green-edged, to garrison muted.
func _pip(kind: String) -> Control:
	var pip := PanelContainer.new()
	var fill: Color = {"built": HudKit.GOLD, "building": Color(HudKit.GOLD, 0.5), "open": Color(HudKit.GREEN_HI, 0.22), "locked": Color.TRANSPARENT}[kind]
	var edge: Color = {"built": HudKit.GOLD, "building": HudKit.GOLD, "open": HudKit.GREEN_HI, "locked": HudKit.MUTED}[kind]
	var box := HudKit.box(fill, edge, 0, 2)
	box.set_border_width_all(2 if kind == "open" else 1)
	pip.add_theme_stylebox_override("panel", box)
	pip.custom_minimum_size = Vector2(10, 10)
	pip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return pip


func _heading(words: String) -> Control:
	return K.pad(K.cinzel(words, 12, HudKit.GOLD, 1.44), [8, 12, 4, 12] if phone else [14, 18, 6, 18])


func _bonus(name: String, mods: String) -> Control:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 0)
	box.add_child(K.spectral(name, 14, HudKit.TEXT, true))
	box.add_child(K.spectral(mods, 12, HudKit.MUTED, true))
	return K.pad(box, [4, 12, 4, 12] if phone else [6, 18, 6, 18])
