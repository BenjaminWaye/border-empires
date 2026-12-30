class_name HudScreenChronicleYours
extends RefCounted
## The Chronicle's Yours tab: the summary, rival filters and the dated
## rows of the personal activity timeline (client-hud-v2-chronicle.ts).

var s: HudScreenChronicle


func _init(screen: HudScreenChronicle) -> void:
	s = screen


func fill(list: VBoxContainer, phone: bool, now: float) -> void:
	if not (s.timeline is Dictionary):
		if s.rival == "":
			HudScreenChronicleFinds.survey_rows(s, list, phone)
		list.add_child(s.none(s.error if s.error != "" else ("Loading…" if s.loading else "No activity yet")))
		return
	var season := String(s.session.season().get("seasonId", HudScreenBase.as_dict(s.session.init.get("activitySeen")).get("lastActivitySeenSeasonId", "")))
	if season != "" and s._acknowledged < float(s.timeline.get("to", 0)):
		s._acknowledged = float(s.timeline["to"])
		s.session.send("ACKNOWLEDGE_ACTIVITY_SEEN", {"seenAt": s.timeline["to"], "seasonId": season})
	# A returning player's "Since you last looked" goes above everything else.
	var headline := HudScreenChronicleAway.headline(s, s.timeline)
	if headline != null:
		list.add_child(headline)
	var ranked: Control = HudScreenChronicleAway.rank_row(s) if s.rival == "" else null
	if ranked != null:
		list.add_child(ranked)
	var lapsed := HudScreenChronicleLapsed.block(s, s.timeline)
	if lapsed != null:
		list.add_child(lapsed)
	list.add_child(s.pad(_summary(), [14, 0 if headline != null or lapsed != null else 10, 14, 0]))
	var rivals: Array = HudScreenBase.as_array(s.timeline.get("rivals"))
	if not rivals.is_empty():
		list.add_child(_filters(rivals, phone))
	# Clues are not about rivals: a rival filter hides them.
	if s.rival == "":
		HudScreenChronicleFinds.survey_rows(s, list, phone)
	var cards: Array = HudScreenBase.as_array(s.timeline.get("cards")).filter(func(card: Variant) -> bool:
		return card is Dictionary and (s.rival == "" or _counterparties(card).has(s.rival)))
	cards.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.get("occurredAt", 0)) > float(b.get("occurredAt", 0)))
	var since := s.news_since()
	var results_until := HudScreenChronicleAway.news_until(s.away_since, s.session.welcome_back)
	var results: Array = []
	var losses: Array = []
	var rest: Array = []
	for card: Dictionary in cards:
		var at := float(card.get("occurredAt", 0))
		var kind := String(card.get("kind", ""))
		var tone := s.teller.tone(card)
		var own_attack := (kind == "COMBAT" and String(card.get("attackerId", "")) == s.session.self_id) or (kind == "COMBAT_GROUP" and String(card.get("role", "")) == "ATTACKER")
		if at > since and at <= results_until and (tone == "gain" or kind in ["BUILDING_COMPLETED", "WAYSTATION_ACTIVATED"]):
			results.append(card)
		elif at > since and at <= s.started_at and tone == "loss" and not own_attack:
			losses.append(card)
		else:
			rest.append(card)
	# Progress is about the player's own standing: a rival filter hides it.
	var moved: Control = HudScreenChronicleAway.progress(s) if s.rival == "" else null
	if cards.is_empty() and moved == null:
		list.add_child(s.none("No activity in the last %s" % HudScreenChronicleAway.span_text(s.timeline)))
		return
	for group: Array in [[HudScreenChronicle.AWAY_RESULTS, results, HudKit.GREEN_HI], [HudScreenChronicle.AWAY_LOSSES, losses, HudKit.RED_HI]]:
		if not group[1].is_empty():
			list.add_child(s.day(HudScreenChronicle.NIGHT_RESULTS if group[0] == HudScreenChronicle.AWAY_RESULTS and since != s.away_since else group[0], group[2]))
			for card: Dictionary in group[1]:
				list.add_child(_row(card, phone, now, true))
	if moved != null:
		list.add_child(moved)
	var heading := ""
	for card: Dictionary in rest:
		var next := HudScreenChronicleText.day_heading(float(card.get("occurredAt", 0)), now)
		if next != heading:
			heading = next
			list.add_child(s.day(heading))
		list.add_child(_row(card, phone, now, false))


func _counterparties(card: Dictionary) -> Array:
	var me := s.session.self_id
	match String(card.get("kind", "")):
		"COMBAT":
			return [card.get("attackerId"), card.get("defenderId")].filter(func(id: Variant) -> bool: return id != null and String(id) != "" and String(id) != me)
		"SIEGE":
			return HudScreenBase.as_array(card.get("attackerIds")).filter(func(id: Variant) -> bool: return String(id) != me)
		"TERRITORY_FLIP_GROUP", "COMBAT_GROUP", "TOWN_CAPTURED", "TOWN_LOST", "DOCK_CAPTURED", "DOCK_LOST", "MUSTER_CAPTURED", "MUSTER_LOST", "DIPLOMACY", "SUPPLY_ENDED":
			return [card["counterpartyPlayerId"]] if String(card.get("counterpartyPlayerId", "")) != "" else []
	return []


## .v2c-summary: "Last 36 hours", the tallies, then up to two rivals.
func _summary() -> Control:
	var totals: Dictionary = HudScreenBase.as_dict(s.timeline.get("summary"))
	var column := HudKit.column(8)
	var head := s.text("Last %s" % HudScreenChronicleAway.span_text(s.timeline), HudKit.title_font, 13, HudKit.TEXT, false, 1.3, 0.78)
	column.add_child(head)
	var chips := HudKit.row(5)
	var claimed := int(totals.get("tilesClaimed", 0))
	var lost := int(totals.get("tilesLost", 0))
	var taken := int(totals.get("townsCaptured", 0))
	var towns_lost := int(totals.get("townsLost", 0))
	var entries := [["+%d" % claimed if claimed > 0 else "0", "claimed", HudKit.GREEN_HI if claimed > 0 else HudKit.TEXT],
		["−%d" % lost if lost > 0 else "0", "lost", HudKit.RED_HI if lost > 0 else HudKit.TEXT]]
	if taken > 0:
		entries.append(["+%d" % taken, "town taken" if taken == 1 else "towns taken", HudKit.GREEN_HI])
	entries.append(["−%d" % towns_lost if towns_lost > 0 else "0", "town lost" if towns_lost == 1 else "towns lost", HudKit.RED_HI if towns_lost > 0 else HudKit.TEXT])
	entries.append([str(int(totals.get("buildingsCompleted", 0))), "built", HudKit.TEXT])
	for entry: Array in entries:
		var cell := HudKit.column(0)
		var value := s.text(entry[0], HudKit.mono_bold_font, 14, entry[2], false)
		value.custom_minimum_size.y = 18
		value.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		cell.add_child(value)
		var label := s.text(entry[1], HudKit.body_regular_font, 11, HudKit.MUTED, false)
		label.custom_minimum_size.y = 14
		label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		label.clip_text = true
		cell.add_child(label)
		var chip := s.pad(cell, [6, 6, 6, 6], HudKit.WELL)
		chip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		chip.custom_minimum_size.y = 44
		chips.add_child(chip)
	column.add_child(chips)
	for entry: Variant in HudScreenBase.as_array(s.timeline.get("rivals")).slice(0, 2):
		if not (entry is Dictionary):
			continue
		var id := String(entry.get("playerId", ""))
		var named := s.teller.who(id)
		var line := HudKit.row(8)
		line.add_child(SocialKit.crest(SocialState.of(s.session), id, named, s.color_of(id), 16))
		line.add_child(s.text(named if named != "" else "Empire", HudKit.title_font, 12, HudKit.TEXT, false))
		line.add_child(s.text(_tally(entry), HudKit.body_regular_font, 12, HudKit.TAN))
		column.add_child(line)
	return s.pad(column, [12, 10, 12, 10], HudKit.CHIP, HudKit.EDGE)


## "took 11 of your tiles · you held off 2 attacks".
func _tally(entry: Dictionary) -> String:
	var parts := PackedStringArray()
	if int(entry.get("tilesLost", 0)) > 0:
		parts.append("took %d of your tiles" % int(entry["tilesLost"]))
	if int(entry.get("tilesTaken", 0)) > 0:
		parts.append("you took %s" % HudScreenChronicleText.plural(int(entry["tilesTaken"]), "tile"))
	if int(entry.get("attacksRepelled", 0)) > 0:
		parts.append("you held off %s" % HudScreenChronicleText.plural(int(entry["attacksRepelled"]), "attack"))
	if int(entry.get("attacksFailed", 0)) > 0:
		parts.append("%s of yours failed" % HudScreenChronicleText.plural(int(entry["attacksFailed"]), "attack"))
	return " · ".join(parts) if not parts.is_empty() else "no ground changed hands"


## .v2c-filters: All, then one button a s.rival.
func _filters(rivals: Array, phone: bool) -> Control:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 4)
	flow.add_theme_constant_override("v_separation", 4)
	var ids: Array = [""]
	for entry: Variant in rivals:
		if entry is Dictionary:
			ids.append(String(entry.get("playerId", "")))
	for id: String in ids:
		var on := s.rival == id
		var named := s.teller.who(id)
		var button := HudKit.plain_button(Color("2a2216") if on else HudKit.WELL, HudKit.GOLD if on else HudKit.LINE, HudKit.GOLD, 10)
		button.text = "All" if id == "" else (named if named != "" else "Empire")
		button.add_theme_font_override("font", HudKit.mono_font)
		button.add_theme_font_size_override("font_size", 11)
		for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
			button.add_theme_color_override(state, HudKit.GOLD_HI if on else HudKit.TAN)
		button.custom_minimum_size.y = 34 if phone else 28
		button.pressed.connect(func() -> void:
			s.rival = id
			s.host.refresh())
		flow.add_child(button)
	return s.pad(flow, [14, 10, 14, 10])


## .v2c-row: clock, tone glyph, what happened over where, Show.
func _row(card: Dictionary, phone: bool, now: float, dated: bool) -> Control:
	var tone := s.teller.tone(card)
	var at := float(card.get("occurredAt", 0))
	var line := HudKit.row(8)
	var tag := HudScreenChronicleText.short_day_tag(at, now) if dated else ""
	var time := s.text(HudScreenChronicleText.clock(at) if tag == "" else "%s\n%s" % [tag, HudScreenChronicleText.clock(at)], HudKit.mono_font, 11, HudKit.MUTED, false)
	time.custom_minimum_size.x = 36 if phone else 40
	time.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(time)
	var glyph := s.text(String(HudScreenChronicleText.GLYPHS[tone]), HudKit.body_regular_font, 10, HudScreenChronicle.TONES[tone], false)
	glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	glyph.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	glyph.custom_minimum_size = Vector2(20, 20)
	var boxed := s.pad(glyph, [0, 0, 0, 0], Color.TRANSPARENT, HudScreenChronicle.TONES[tone])
	boxed.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(boxed)
	var column := HudKit.column(0)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var what := s.teller.text(card, now)
	var finds := HudScreenChronicleFinds.scout_text(s, card)
	column.add_child(finds if finds != null else s.text(what, HudKit.body_regular_font, 14, HudKit.TEXT))
	var where := HudScreenChronicleText.coordinates(card)
	if not where.is_empty():
		column.add_child(s.text("(%d, %d)" % where, HudKit.mono_font, 10, Color("8f8268"), false))
	line.add_child(column)
	var id := String(card.get("id", ""))
	if not where.is_empty():
		var said := ("%s (%d, %d)" % [what, where[0], where[1]])
		line.add_child(s.show_button("Show", phone, s.stop("show", id, said, s.show_place.bind(int(where[0]), int(where[1]), id, said))))
	var on := id != "" and id == s.selected_id
	var row := s.pad(line, [(10 if phone else 14) + (0 if on else 3), 6 if phone else 7, 10 if phone else 14, 6 if phone else 7], HudScreenChronicle.ROW_LIT if on else Color.TRANSPARENT, Color.TRANSPARENT, HudKit.GOLD if on else Color.TRANSPARENT)
	row.custom_minimum_size.y = 44 if phone else 0
	return row
