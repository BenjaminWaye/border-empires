extends RefCounted
## The pieces of another House's profile (HudScreenPlayer): its crest card
## (heroHtml with a rival's input), the career / trophies / holdings / pacts
## panels as client-hud-v2-profile.ts draws them for anyone, and the
## Insurgents' explainer (client-hud-v2-insurgents-profile.ts).

const P := preload("res://scripts/hud_screen_profile_parts.gd")
const AETHER := Color(0.498, 0.769, 0.839)
const MEET_THEM_HOW := "Find their land to meet them"
## The Insurgents' explainer (SECTIONS), verbatim.
const INSURGENT_SECTIONS := [
	["Who they are", "The planet's own defense forces, the soldiers who survived the Court's purge of this world. They answer to no House and take no deals: there is no diplomacy with them."],
	["Camps and their land", "Each band holds out in a fortified camp, where its soldiers patrol. The land around a camp carries their raised-fist mark. Every tile must stay joined to its own camp: cut a tile off, or take the camp itself, and that land falls away to neutral."],
	["How they fight", "A camp acts one move at a time. Its soldiers march out from the camp to the front before every attack or claim, so you can see them coming, and after each move the camp holds its ground for a minute before it strikes again. Each camp raids a House's garrisoned land only a few times per manpower window."],
	["Beating them", "Take their camp and the land around it falls away. They cannot raise new garrisons, so every camp you take is gone for good, and with Pacification Routines each one pays a Coin bounty. Guard your towns and harbours: one they seize becomes a new camp."],
]


## .v2p-hero: a framed column, everything centred.
static func _frame() -> Array:
	var frame := PanelContainer.new()
	var edge := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	edge.content_margin_left = 25
	edge.content_margin_right = 25
	edge.content_margin_top = 33
	edge.content_margin_bottom = 33
	frame.add_theme_stylebox_override("panel", edge)
	var column := HudKit.column(12)
	frame.add_child(column)
	return [frame, column]


## .v2p-name: Cinzel 28 gold, wrapping when long.
static func _name(text: String) -> Control:
	var named := HudKit.label(text, HudKit.title_font, 28, HudKit.GOLD_HI)
	HudKit.track(named, 1.68)
	named.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if named.get_theme_font("font").get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 28).x <= 260.0:
		return HudScreenProfileHero.inset(HudScreenRanksTight.of(named, 37), 6)
	named.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	named.custom_minimum_size.x = 40
	return HudScreenProfileHero.inset(named, 6)


## .v2p-rel: mono capitals in a 1px box, coloured by the relation.
static func _relation(words: String, kind: String) -> Control:
	var edge: Color = {"ally": HudKit.GREEN, "truce": AETHER, "war": HudKit.RED}.get(kind, HudKit.LINE)
	var tint: Color = {"ally": HudKit.GREEN_HI, "truce": AETHER, "war": HudKit.RED}.get(kind, HudKit.MUTED)
	var rel := PanelContainer.new()
	var chip := HudKit.box(Color.TRANSPARENT, edge, 0)
	chip.content_margin_left = 11
	chip.content_margin_right = 11
	chip.content_margin_top = 4
	chip.content_margin_bottom = 4
	rel.add_theme_stylebox_override("panel", chip)
	rel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var text := HudKit.mono(words.to_upper(), tint, 11)
	HudKit.track(text, 0.88)
	rel.add_child(HudScreenRanksTight.of(text, 16))
	return rel


## .v2p-crest: their colour, their crest glyph or initial (not a button).
static func _crest(s: HudScreenPlayer) -> Control:
	var crest := PanelContainer.new()
	var face := HudKit.box(s.color_of(s.target), HudKit.GOLD_HI, 0, 18)
	face.set_border_width_all(2)
	face.shadow_color = Color(0, 0, 0, 0.55)
	face.shadow_size = 30
	face.shadow_offset = Vector2(0, 16)
	crest.add_theme_stylebox_override("panel", face)
	crest.custom_minimum_size = Vector2(116, 116)
	crest.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var ring := StyleBoxFlat.new()
	ring.draw_center = false
	ring.border_color = Color(HudKit.GOLD_HI, 0.12)
	ring.set_border_width_all(6)
	ring.set_corner_radius_all(24)
	ring.anti_aliasing = true
	crest.draw.connect(func() -> void: crest.draw_style_box(ring, Rect2(Vector2(-6, -6), crest.size + Vector2(12, 12))))
	var texture := SocialKit.crest_texture(s.state.crest_of(s.target), 78)
	if texture != null:
		var glyph := TextureRect.new()
		glyph.texture = texture
		glyph.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		glyph.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		glyph.custom_minimum_size = Vector2(78, 78)
		glyph.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		glyph.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		crest.add_child(glyph)
	else:
		var trimmed := s.shown_name().strip_edges()
		var letter := HudKit.label(trimmed.left(1).to_upper() if trimmed != "" else "?", HudKit.title_font, 56, Color.html(SocialKit.CREST_INK))
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		crest.add_child(letter)
	return crest


## "#9 / RANK" between two rules, or "— / UNRANKED".
static func _rank(row: Dictionary) -> Control:
	var frame := PanelContainer.new()
	var rules := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
	rules.set_border_width_all(0)
	rules.border_width_top = 1
	rules.border_width_bottom = 1
	rules.content_margin_left = 28
	rules.content_margin_right = 28
	rules.content_margin_top = 13
	rules.content_margin_bottom = 13
	frame.add_theme_stylebox_override("panel", rules)
	frame.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var column := HudKit.column(4)
	var figure := HudKit.label("#%d" % int(row["rank"]) if row.has("rank") else "—", HudKit.title_font, 40, HudKit.TEXT)
	figure.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	column.add_child(HudScreenRanksTight.of(figure, 40))
	var word := HudKit.mono("RANK" if row.has("rank") else "UNRANKED", HudKit.MUTED, 10)
	HudKit.track(word, 1.4)
	word.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	column.add_child(HudScreenRanksTight.of(word, 15))
	frame.add_child(column)
	return HudScreenProfileHero.inset(frame, 8)


## "Meet them first" greyed, with how to meet them under it (data-v2-profile-not-met).
static func _not_met() -> Control:
	var button := HudScreenProfileHero.action("", "", true, func() -> void: pass)
	var column := HudKit.column(2)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var word := HudKit.label("MEET THEM FIRST", HudKit.title_font, 13, HudKit.MUTED)
	HudKit.track(word, 1.3)
	word.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(word)
	var how := HudKit.label(MEET_THEM_HOW.to_upper(), HudKit.title_font, 11, HudKit.MUTED)
	HudKit.track(how, 1.1)
	how.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(how)
	button.add_child(column)
	return button


## The rival's crest card (heroHtml).
static func hero(s: HudScreenPlayer) -> Control:
	var made := _frame()
	var column: VBoxContainer = made[1]
	column.add_child(_crest(s))
	column.add_child(_name(s.shown_name()))
	var rel := s.relation()
	column.add_child(_relation(String(rel[0]), String(rel[1])))
	column.add_child(_rank(s.entry()))
	var holdings: Variant = s.fetched("holdings")
	var social: Variant = s.fetched("social")
	var breaks := HudScreenBase.as_array(social.get("truceBreaksThisSeason")) if social is Dictionary else []
	var badges := HFlowContainer.new()
	badges.alignment = FlowContainer.ALIGNMENT_CENTER
	badges.add_theme_constant_override("h_separation", 6)
	if holdings is Dictionary and not HudScreenBase.as_array(holdings.get("planets")).is_empty():
		badges.add_child(P.badge("Duke · holds a planet", HudKit.GOLD, HudKit.GOLD_HI))
	if not breaks.is_empty():
		badges.add_child(P.badge("Oathbreaker ×%d" % breaks.size(), HudKit.RED, HudKit.RED_HI))
	if badges.get_child_count() > 0:
		column.add_child(badges)
	var actions := HudKit.column(8)
	actions.add_child(_not_met() if not s.met() else HudScreenProfileHero.action("Diplomacy ▸", "", false, s.open_diplomacy))
	_map_button(s, actions, "Land not on your map yet")
	column.add_child(HudScreenProfileHero.inset(actions, 14))
	return made[0]


static func _map_button(s: HudScreenPlayer, column: VBoxContainer, unseen: String) -> void:
	if s.seen_tile() >= 0:
		column.add_child(HudScreenProfileHero.action("Show on map", "", false, s.show_on_map))
	else:
		column.add_child(HudScreenProfileHero.action(unseen, "", true, func() -> void: pass))


## insurgentsProfileHtml's hero: the name, "Hostile to every House", Show on map.
static func insurgent_hero(s: HudScreenPlayer) -> Control:
	var made := _frame()
	var column: VBoxContainer = made[1]
	column.add_child(_name("Insurgents"))
	column.add_child(_relation("Hostile to every House", "war"))
	var actions := HudKit.column(8)
	_map_button(s, actions, "Not discovered yet")
	column.add_child(HudScreenProfileHero.inset(actions, 14))
	return made[0]


static func insurgent_panels() -> Array:
	var out: Array = []
	for section: Array in INSURGENT_SECTIONS:
		var made := P.panel(section[0])
		var text := HudKit.label(section[1], HudKit.body_regular_font, 14, HudKit.TEXT)
		text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		text.custom_minimum_size.x = 40
		made[1].add_child(text)
		out.append(made[0])
	return out


static func _pending(title: String, _value: Variant) -> Control:
	return P.note_panel(title, "Loading…")


static func _signed(value: float) -> String:
	return "+%s" % HudScreenBase.num(value) if roundf(value) > 0.0 else ("−%s" % HudScreenBase.num(-value) if roundf(value) < 0.0 else "±0")


## careerHtml with the "How rating works" fold.
static func career(s: HudScreenPlayer, data: Variant) -> Control:
	if data == null:
		return _pending("Career", data)
	var made := P.panel("Career")
	var rating: Variant = data.get("rating")
	var delta: Variant = data.get("lastRatingDelta")
	var dash := func(key: String, prefix := "") -> String: return prefix + HudScreenBase.num(float(data[key])) if data.get(key) != null else "—"
	made[1].add_child(P.rows([
		["Rating", "—" if rating == null else HudScreenBase.num(float(rating)) + (" (%s)" % _signed(float(delta)) if delta != null else "")],
		["Vs. starting 1,200", _signed(float(rating) - HudScreenProfile.RATING_START) if rating != null else "—"],
		["Peak rating", dash.call("peakRating")],
		["Sector Contests", HudScreenBase.num(float(data.get("seasonsPlayed", 0)) if data.get("seasonsPlayed") != null else 0.0)],
		["Best finish", dash.call("bestRank", "#")],
		["Peak score", dash.call("peakScore")],
		["Peak tiles", dash.call("peakTiles")]]))
	made[1].add_child(_help(s))
	if s.help_open:
		for text: String in ["Updated when a Sector Contest ends, from your final rank.",
				"You beat every empire ranked below you and lose to every empire above. Beating higher-rated empires gains more; losing to lower-rated ones costs more.",
				"Everyone starts at 1,200. One Sector Contest moves a rating at most 32 points."]:
			var line := P.none(text)
			line.add_theme_color_override("font_color", HudKit.TAN)
			made[1].add_child(line)
	return made[0]


## .v2p-help summary: an 18px ring with "?" and "How rating works".
static func _help(s: HudScreenPlayer) -> Control:
	var help := Button.new()
	help.flat = true
	help.focus_mode = Control.FOCUS_NONE
	help.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	help.text = "How rating works"
	help.alignment = HORIZONTAL_ALIGNMENT_LEFT
	help.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	help.add_theme_font_override("font", HudKit.body_regular_font)
	help.add_theme_font_size_override("font_size", 12)
	help.add_theme_color_override("font_color", HudKit.GOLD_HI if s.help_open else HudKit.MUTED)
	help.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	var pad := StyleBoxEmpty.new()
	pad.content_margin_left = 24
	for style: String in ["normal", "hover", "pressed", "focus"]:
		help.add_theme_stylebox_override(style, pad)
	help.custom_minimum_size.y = 24
	help.draw.connect(func() -> void:
		var ink := help.get_theme_color("font_hover_color" if help.is_hovered() else "font_color")
		var mid := Vector2(9, help.size.y * 0.5)
		help.draw_arc(mid, 8.5, 0.0, TAU, 28, ink, 1.0, true)
		help.draw_string(HudKit.mono_bold_font, mid + Vector2(-3, 3.5), "?", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ink))
	help.pressed.connect(func() -> void:
		s.help_open = not s.help_open
		s.host.refresh())
	return help


static func trophies(data: Variant) -> Control:
	if data == null:
		return _pending("Trophies", data)
	var lines: Array = []
	for trophy: Variant in HudScreenBase.as_array(data.get("trophyCase")):
		if trophy is Dictionary:
			lines.append(P.list_row(String(trophy.get("objectiveName", "")), "×%d" % int(trophy.get("count", 0)), "", HudKit.MUTED, String(P.TROPHY_ICON.get(String(trophy.get("objectiveId", "")), "leaderboard")), true))
	if lines.is_empty():
		return P.note_panel("Trophies", "No Sector Contest wins yet")
	var made := P.panel("Trophies")
	made[1].add_child(P.list(lines))
	return made[0]


static func _sector(holding: Dictionary) -> String:
	return "Sector #%03d" % int(holding["sectorNumber"]) if holding.get("sectorNumber") != null else "Season %d" % int(holding.get("seasonSequence", 0))


static func holdings(data: Variant) -> Control:
	if data == null:
		return _pending("Galactic holdings", data)
	var lines: Array = []
	for planet: Variant in HudScreenBase.as_array(data.get("planets")):
		if planet is Dictionary:
			var named := String(planet["planetName"]) if planet.get("planetName") != null and String(planet["planetName"]) != "" else "Unnamed planet"
			lines.append(P.list_row(named, "%s · %s" % [String(planet.get("objectiveName", "")), _sector(planet)]))
	for outpost: Variant in HudScreenBase.as_array(data.get("outposts")):
		if outpost is Dictionary:
			var kind := String(outpost.get("specialization", ""))
			lines.append(P.list_row("Outpost", "%s · %s" % [(kind.left(1) + kind.substr(1).to_lower()).replace("_", " "), _sector(outpost)]))
	if lines.is_empty():
		return P.note_panel("Galactic holdings", "None")
	var made := P.panel("Galactic holdings")
	made[1].add_child(P.list(lines))
	return made[0]


## pactsHtml from their public social view: Liege / Sworn / Oath, then truces.
static func pacts(s: HudScreenPlayer, data: Variant) -> Control:
	if data == null:
		return _pending("Pacts", data)
	var fealty := HudScreenBase.as_dict(data.get("allianceFealty"))
	var lines: Array = []
	for ally: Variant in HudScreenBase.as_array(data.get("allies")):
		var id := String(ally)
		var liege := String(HudScreenBase.as_dict(fealty.get(id)).get("liegePlayerId", ""))
		var named := s.player_name(id)
		lines.append(P.list_row(named if named != "" else "Empire", "", "Liege" if liege == id else ("Sworn" if liege != "" else "Oath"), HudKit.GREEN_HI))
	for truce: Variant in HudScreenBase.as_array(data.get("activeTruces")):
		if truce is Dictionary:
			lines.append(P.list_row(String(truce.get("otherPlayerName", "")), "%s left" % SocialTerms.remaining(float(truce.get("endsAt", 0)), s.session.now_ms()), "Truce", AETHER))
	if lines.is_empty():
		return P.note_panel("Pacts", "None")
	var made := P.panel("Pacts")
	made[1].add_child(P.list(lines))
	return made[0]
