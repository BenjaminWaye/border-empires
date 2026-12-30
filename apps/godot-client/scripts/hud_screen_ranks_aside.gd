class_name HudScreenRanksAside
extends RefCounted
## The cards beside the Ranks race (.v2r-aside in client-hud-v2-ranks.ts):
## "Your closest path", the Longest Road holder and the Standings list.

const STANDINGS_CAP := 120  # a whole world of Houses fits
const BAR := Color(0.165, 0.141, 0.106)
const HOVER := Color(0.133, 0.11, 0.075)


static func card() -> Array:
	var panel := PanelContainer.new()
	var edge := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	edge.content_margin_left = 17
	edge.content_margin_right = 17
	edge.content_margin_top = 15
	edge.content_margin_bottom = 15
	panel.add_theme_stylebox_override("panel", edge)
	var column := HudKit.column(6)
	panel.add_child(column)
	return [panel, column]


## A card heading (.v2s-h2: 8px under it, on top of the card's 6px gap).
static func heading(column: VBoxContainer, text: String, meta := "") -> void:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_bottom", 8)
	var line := HudKit.row(8)
	line.add_child(HudScreenRanksTight.of(HudKit.heading(text), 18))
	if meta != "":
		var tail := HudKit.label(meta, HudKit.mono_bold_font, 12, HudKit.TAN)
		HudKit.track(tail, 1.56)
		line.add_child(HudScreenRanksTight.of(tail, 18))
	wrap.add_child(line)
	column.add_child(wrap)


static func closest(s: HudScreenRanks, paths: Array) -> Control:
	var best := {}
	var share := -1.0
	for entry: Dictionary in paths:
		if s.self_share(entry) > share:
			share = s.self_share(entry)
			best = entry
	if best.is_empty():
		return null
	var made := card()
	var column: VBoxContainer = made[1]
	heading(column, "Your closest path")
	var named := HudKit.label(String(best.get("name", "")), HudKit.title_font, 17, HudKit.GOLD_HI)
	named.clip_text = true
	column.add_child(HudScreenRanksTight.of(named, 23))
	column.add_child(HudScreenRanksTight.of(HudKit.label("%d%%" % int(round(share * 100.0)), HudKit.mono_bold_font, 28, HudKit.TEXT), 41))
	column.add_child(s.line(HudScreenRanks.readable(best.get("progressLabel") if String(best.get("leaderPlayerId", "")) == s.session.self_id else best.get("selfProgressLabel"))))
	return made[0]


## Who holds Longest Road (client-achievements-html.ts); hidden until the
## server's first push.
static func road_card(s: HudScreenRanks) -> Control:
	if s.road is bool:
		return null
	var made := card()
	var column: VBoxContainer = made[1]
	heading(column, "Longest Road")
	if s.road == null:
		column.add_child(s.line("No road yet: join two Towns with garrisoned land"))
	else:
		var road: Dictionary = s.road
		var id := String(road.get("playerId", ""))
		var holder := "You" if id == s.session.self_id else (s.player_name(id) if s.player_name(id) != "" else String(road.get("playerName", "")))
		column.add_child(HudScreenRanksTight.of(HudKit.label(holder, HudKit.title_font, 17, HudKit.GOLD_HI), 23))
		column.add_child(HudScreenRanksTight.of(HudKit.label("%s tiles" % HudScreenBase.num(float(road.get("tileCount", 0))), HudKit.mono_bold_font, 28, HudKit.TEXT), 41))
		column.add_child(s.line("%s to %s" % [String(road.get("fromTown", "")), String(road.get("toTown", ""))]))
	column.add_child(s.line("Updated every 4 hours"))
	return made[0]


## Your row with the House right above and the one right below it.
static func around_own(overall: Array, own: Dictionary) -> Array:
	var at := -1
	for i in overall.size():
		if overall[i] is Dictionary and overall[i].get("id") == own.get("id"):
			at = i
	if at < 0:
		return [own]
	var out: Array = [own]
	if at - 1 >= STANDINGS_CAP and overall[at - 1] is Dictionary:
		out.push_front(overall[at - 1])
	if at + 1 < overall.size() and overall[at + 1] is Dictionary:
		out.append(overall[at + 1])
	return out


static func standings(s: HudScreenRanks, phone: bool) -> Control:
	var made := card()
	var column: VBoxContainer = made[1]
	heading(column, "Standings", "power score")
	var rows: Array = []
	var listed := false
	for row: Variant in s.overall().slice(0, STANDINGS_CAP):
		if row is Dictionary:
			rows.append(row)
			listed = listed or String(row.get("id", "")) == s.session.self_id
	var top := rows.size()
	if not listed and s.session.self_id != "":
		var own := HudScreenBase.as_dict(s.session.leaderboard.get("selfOverall"))
		if String(own.get("id", "")) != s.session.self_id:
			own = {}
			for row: Variant in s.overall():
				if row is Dictionary and String(row.get("id", "")) == s.session.self_id:
					own = row
		if not own.is_empty():
			rows.append_array(around_own(s.overall(), own))
	var best := 1.0
	for row: Dictionary in rows:
		best = maxf(best, float(row.get("score", 0)))
	for i in rows.size():
		if i == top and top > 0 and int(rows[i].get("rank", 0)) > int(rows[top - 1].get("rank", 0)) + 1:
			var gap := HudKit.label("⋯", HudKit.body_regular_font, 12, HudKit.MUTED)
			gap.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			column.add_child(gap)
		column.add_child(stand(s, rows[i], best, phone))
	return made[0]


## One standings row (.v2r-stand): rank, crest, name, bar, score.
static func stand(s: HudScreenRanks, row: Dictionary, best: float, phone: bool) -> Control:
	var id := String(row.get("id", ""))
	var mine := id == s.session.self_id
	var panel := PanelContainer.new()
	var plain := HudKit.box(Color.TRANSPARENT, Color.TRANSPARENT, 0)
	plain.set_border_width_all(0)
	plain.content_margin_left = 4
	plain.content_margin_right = 4
	plain.content_margin_top = 5
	plain.content_margin_bottom = 5
	var lit: StyleBoxFlat = plain.duplicate()
	lit.bg_color = HOVER
	panel.add_theme_stylebox_override("panel", plain)
	panel.custom_minimum_size.y = 40 if phone else 36
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", lit))
	panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", plain))
	var line := HudKit.row(8)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var rank := HudKit.mono(str(int(row.get("rank", 0))), HudKit.MUTED, 12)
	rank.custom_minimum_size.x = 22 if phone else 24
	line.add_child(rank)
	var named := String(row.get("name", ""))
	var slot := Control.new()
	slot.custom_minimum_size = Vector2(26 if phone else 30, 26)
	slot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	slot.add_child(small_crest(s.state, id, s.letters_of(named), s.color_of(id)))
	line.add_child(slot)
	var who := HudKit.label("You" if mine else named, HudKit.body_regular_font, 14, HudKit.GOLD_HI if mine else HudKit.TEXT)
	who.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	who.clip_text = true
	who.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	who.custom_minimum_size.x = 20
	line.add_child(who)
	var bar := ColorRect.new()
	bar.color = BAR
	bar.custom_minimum_size = Vector2(48 if phone else 70, 4)
	bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var fill := ColorRect.new()
	fill.color = HudKit.GOLD
	fill.size = Vector2(roundf(bar.custom_minimum_size.x * clampf(float(row.get("score", 0)) / best, 0.0, 1.0)), 4)
	bar.add_child(fill)
	line.add_child(bar)
	var value := HudKit.mono(HudScreenBase.num(float(row.get("score", 0))), HudKit.TEXT, 12)
	value.custom_minimum_size.x = 52 if phone else 56
	value.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	line.add_child(value)
	panel.add_child(line)
	HudScreenPlayerLinks.stand(s, panel, id)  # the row opens that House's profile (S10)
	return panel


## The 26px crest of a list row (.v2r-stand .v2r-crest).
static func small_crest(social: SocialState, id: String, letters: String, color: Color) -> Control:
	var panel := PanelContainer.new()
	var face := HudKit.box(color, HudKit.TEXT, 0, 7)
	face.shadow_color = Color(0, 0, 0, 0.5)
	face.shadow_size = 8
	face.shadow_offset = Vector2(0, 3)
	panel.add_theme_stylebox_override("panel", face)
	panel.custom_minimum_size = Vector2(26, 26)
	panel.size = Vector2(26, 26)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var texture := SocialKit.crest_texture(social.crest_of(id), 15)
	if texture != null:
		var glyph := TextureRect.new()
		glyph.texture = texture
		glyph.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		glyph.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		glyph.custom_minimum_size = Vector2(15, 15)
		glyph.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		glyph.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		glyph.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(glyph)
	else:
		var text := HudKit.label(letters, HudKit.title_font, 10 if letters.length() > 1 else 11, HudScreenRanksTrack.CREST_INK)
		text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		text.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(text)
	return panel
