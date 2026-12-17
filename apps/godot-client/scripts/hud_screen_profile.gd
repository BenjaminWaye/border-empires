class_name HudScreenProfile
extends HudScreenBase
## Your own profile as the web client draws it (client-hud-v2-profile.ts,
## client-hud-v2-profile.css): the crest card (crest, "Edit crest", name,
## rank, Share profile) beside House charges, this contest's numbers, the
## Attack and Defense sources, career, trophies, galactic holdings, pacts and
## charge cards. On a phone the card sits over the panels in one column.
## The rename strip is this client's own
## and sits in the footer.

const P := preload("res://scripts/hud_screen_profile_parts.gd")
const BASE_COMBAT_POWER := 10.0
const RATING_START := 1200.0
const SCORE_INCOME_WEIGHT := 864.0   # LEADERBOARD_INCOME_WEIGHT (3 x 288)
const SCORE_MANIFEST_WEIGHT := 8.0
const AETHER := Color(0.498, 0.769, 0.839)
const WEEKDAYS := ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

var state: SocialState
var api: GalaxyApi
## The last HOUSE_CHARGES push; null before charges are dealt.
var _charges: Variant = null
var _wired := false
var _help_open := false
var share := {"on": false, "pending": "", "note": "", "link": ""}
var _main_scroll: ScrollContainer


func title() -> String:
	return "Your Empire"


func hint() -> String:
	return "Stats · House Charges"


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["player", "standings", "social"]


func opened() -> void:
	state = SocialState.of(session)
	api = GalaxyApi.of(session)
	_main_scroll = null
	_help_open = false
	if not _wired:
		_wired = true
		session.raw.connect(func(type: String, body: Dictionary) -> void:
			if type == "HOUSE_CHARGES" and body.get("charges") is Array:
				_charges = body
				if host.is_open():
					host.refresh())
		api.changed.connect(func(key: String) -> void:
			if key.begins_with("profile-") and host.is_open():
				host.refresh())
	var id := session.self_id.uri_encode()
	api.need("profile-career", "/hq/career/by-player/%s" % id, 60000.0, false)
	api.need("profile-holdings", "/hq/galaxy/by-player/%s" % id, 60000.0, false)
	api.need("profile-cards", "/hq/house-charges/cards/by-player/%s" % id, 60000.0, false)


func own_name() -> String:
	var styled := String(style_of(session.self_id).get("name", ""))
	return styled if styled != "" else String(session.player.get("name", session.self_id))


func own_color() -> Color:
	var code := String(session.player.get("tileColor", ""))
	return Color.html(code) if code != "" and Color.html_is_valid(code) else color_of(session.self_id)


## Our row in the standings (state.leaderboard.overall.find), or {}.
func entry() -> Dictionary:
	for entry: Variant in as_array(session.leaderboard.get("overall")):
		if entry is Dictionary and String(entry.get("id", "")) == session.self_id:
			return entry
	return {}


## A fetched reply: null while loading, else its body or the fallback.
func _fetched(key: String) -> Variant:
	if not api.has(key):
		return null
	return api.body(key) if api.code(key) == 200 else {}


func holdings() -> Variant:
	var body: Variant = _fetched("profile-holdings")
	if body == null:
		return null
	return {"planets": as_array(body.get("planets")), "outposts": as_array(body.get("outposts")), "trophyCase": as_array(body.get("trophyCase"))}


func build(body: VBoxContainer) -> void:
	var phone := host.is_phone()
	var at := _main_scroll.scroll_vertical if is_instance_valid(_main_scroll) else 0
	_main_scroll = ScrollContainer.new()
	_main_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_main_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_main_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_main_scroll.get_v_scroll_bar())
	var width := host.body_width() if phone else host.body_width() - 340.0
	var main := HudKit.column(14)
	main.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_fill_main(main, width, phone)
	if phone:
		var page := HudKit.column(10)
		page.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		page.add_child(HudScreenProfileHero.build(self))
		page.add_child(main)
		_main_scroll.add_child(page)
		body.add_child(_main_scroll)
	else:
		var line := HudKit.row(20)
		line.size_flags_vertical = Control.SIZE_EXPAND_FILL
		var hero := HudScreenProfileHero.build(self)
		hero.custom_minimum_size.x = 320
		hero.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		# max-height: 100%; overflow-y: auto
		var hero_scroll := ScrollContainer.new()
		hero_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		hero_scroll.custom_minimum_size.x = 320
		HudKit.thin_scrollbar(hero_scroll.get_v_scroll_bar())
		hero_scroll.add_child(hero)
		line.add_child(hero_scroll)
		_main_scroll.add_child(main)
		line.add_child(_main_scroll)
		body.add_child(line)
	if at > 0:
		_main_scroll.set_deferred("scroll_vertical", at)


# ---- the panels (.v2p-main) -------------------------------------------------

func _fill_main(main: VBoxContainer, width: float, phone: bool) -> void:
	main.add_child(_charges_panel())
	main.add_child(P.heading("This Sector Contest"))
	main.add_child(P.stats(_stat_cells(), 3 if phone else 7, width))
	var view: Variant = session.player.get("achievements")
	if view is Dictionary:
		main.add_child(P.achievements(as_array(SocialState.data().get("achievements")), view, width))
	var mods := as_dict(session.player.get("modBreakdown"))
	var combat := HudKit.column(10)
	combat.add_child(P.grid([_combat_panel("Attack", as_array(mods.get("attack"))), _combat_panel("Defense", as_array(mods.get("defense")))], width))
	combat.add_child(P.none("Forts, siege, terrain, effort and a rival lacking a weapons factory count per battle."))
	main.add_child(combat)
	var panels := [_career_panel(), _trophies_panel(), _holdings_panel(), _pacts_panel()]
	if not state.truce_breaks.is_empty():
		var broken: Array = []
		for row: Variant in state.truce_breaks:
			if row is Dictionary:
				broken.append(P.list_row(String(row.get("targetPlayerName", "")), "", "", HudKit.MUTED, "", false, HudKit.RED_HI))
		var made := P.panel("Broken truces")
		made[1].add_child(P.list(broken))
		panels.append(made[0])
	main.add_child(P.grid(panels, width))
	main.add_child(P.heading("Charge Cards"))
	var cards: Variant = _fetched("profile-cards")
	if cards == null:
		main.add_child(P.none("Loading…"))
	elif as_array(cards.get("cards")).is_empty():
		main.add_child(P.none("No charge cards yet. Fulfil a House Charge and hold it until a Sector Contest is decided to earn one."))
	else:
		main.add_child(P.cards(as_array(cards.get("cards")).slice(0, 500), width))


static func _when(epoch_ms: float) -> String:
	var bias := int(Time.get_time_zone_from_system().get("bias", 0)) * 60
	var at := Time.get_datetime_dict_from_unix_time(int(epoch_ms / 1000.0) + bias)
	return "%s %02d:%02d" % [WEEKDAYS[int(at["weekday"])], int(at["hour"]), int(at["minute"])]


## House Charges (client-house-charges-profile.ts): the kept charges and
## whether each is held.
func _charges_panel() -> Control:
	if not (_charges is Dictionary):
		_charges = ChargeState.of(session).payload  # a push that arrived before this screen listened
	if not (_charges is Dictionary):
		return P.note_panel("House Charges", "Your House's sealed charges arrive once your AFC has landed.")
	var all := as_array(_charges.get("charges"))
	if all.is_empty():
		return P.note_panel("House Charges", "No charges for this world.")
	var made := P.panel("House Charges")
	made[1].add_child(ChargeManage.button(session, game, host))  # "Manage charges" leads, glowing after the Charges panel's note
	made[1].add_child(P.none("Secret goals near your landing · hold them at season end"))
	var lines: Array = []
	for charge: Variant in all:
		if charge is Dictionary and charge.get("kept") == true:
			var status := "Not held"
			if charge.get("held") == true:
				status = "Held" + (" since %s" % _when(float(charge["completeSince"])) if charge.get("completeSince") != null else "")
			elif charge.get("lostAt") != null:
				status = "Broken %s" % _when(float(charge["lostAt"]))
			lines.append([String(charge.get("title", "")), status])
	made[1].add_child(P.rows(lines if not lines.is_empty() else [["None kept yet", ""]]))
	if session.now_ms() < float(_charges.get("choiceClosesAt", 0)) and all.size() > mini(2, all.size()):
		made[1].add_child(P.none("You can still change which 2 you keep."))
	return made[0]


static func _power(rows: Array) -> float:
	var total := BASE_COMBAT_POWER
	for row: Dictionary in _sources(rows):
		total *= float(row["mult"])
	return total


## The server's neutral { label: "Base", mult: 1 } row is the start, not a source.
static func _sources(rows: Array) -> Array:
	return rows.filter(func(row: Variant) -> bool:
		return row is Dictionary and (row.get("mult") is float or row.get("mult") is int) and is_finite(float(row["mult"])) and not (String(row.get("label", "")) == "Base" and float(row["mult"]) == 1.0))


static func _fmt_power(value: float) -> String:
	var rounded := roundf(value * 10.0) / 10.0
	return str(int(rounded)) if rounded == floorf(rounded) else "%.1f" % rounded


func _stat_cells() -> Array:
	var entry := self.entry()
	var has := not entry.is_empty()
	var score := {"label": "Score", "value": "—"}
	if has:
		var tiles := float(entry.get("tiles", 0))
		var coin := float(entry.get("incomePerMinute", 0)) * SCORE_INCOME_WEIGHT
		var manifests := float(entry.get("techs", 0)) * SCORE_MANIFEST_WEIGHT
		score = {"label": "Score", "value": num(float(entry.get("score", 0))), "parts": ["Tiles %s · Coin %.1f · Manifests %s" % [num(tiles), coin, num(manifests)], "Frontier scores once garrisoned"]}
	var net := (float(session.player.get("incomePerMinute", 0)) - float(as_dict(session.player.get("upkeepPerMinute")).get("gold", 0))) * 1440.0
	var mods := as_dict(session.player.get("modBreakdown"))
	return [score,
		{"label": "Garrisoned tiles", "value": num(float(entry.get("tiles", 0))) if has else "—"},
		{"label": "Net coin / day", "value": "%.1f" % net, "tip": "Net coin per day: income less coin upkeep"},
		{"label": "Manifests", "value": num(float(entry.get("techs", 0))) if has else "—"},
		{"label": "Manpower cap", "value": num(float(entry.get("manpowerCap", 0))) if has else "—"},
		{"label": "Attack", "value": _fmt_power(_power(as_array(mods.get("attack")))), "color": HudKit.GOLD},
		{"label": "Defense", "value": _fmt_power(_power(as_array(mods.get("defense")))), "color": HudKit.GOLD}]


func _combat_panel(named: String, rows: Array) -> Control:
	var made := P.panel(named)
	var lines := [["Base", _fmt_power(BASE_COMBAT_POWER)]]
	var sources := _sources(rows)
	for row: Dictionary in sources:
		var delta := roundf((float(row["mult"]) - 1.0) * 1000.0) / 10.0
		var size := absf(delta)
		var text := "±0%" if delta == 0.0 else "%s%s%%" % ["+" if delta > 0.0 else "−", str(int(size)) if size == floorf(size) else "%.1f" % size]
		lines.append([String(row.get("label", "")), text, HudKit.MUTED if delta == 0.0 else (HudKit.GREEN if delta > 0.0 else HudKit.RED)])
	lines.append(["Total", _fmt_power(_power(rows)), HudKit.TEXT, true])
	made[1].add_child(P.rows(lines))
	if sources.is_empty():
		made[1].add_child(P.none("No bonuses yet"))
	return made[0]


static func _signed(value: float) -> String:
	return "+%s" % num(value) if roundf(value) > 0.0 else ("−%s" % num(-value) if roundf(value) < 0.0 else "±0")


func _career_panel() -> Control:
	var career: Variant = _fetched("profile-career")
	if career == null:
		return P.note_panel("Career", "Loading…")
	var made := P.panel("Career")
	var rating: Variant = career.get("rating")
	var delta: Variant = career.get("lastRatingDelta")
	var dash := func(key: String, prefix := "") -> String: return prefix + num(float(career[key])) if career.get(key) != null else "—"
	made[1].add_child(P.rows([
		["Rating", "—" if rating == null else num(float(rating)) + (" (%s)" % _signed(float(delta)) if delta != null else "")],
		["Vs. starting 1,200", _signed(float(rating) - RATING_START) if rating != null else "—"],
		["Peak rating", dash.call("peakRating")],
		["Sector Contests", num(float(career.get("seasonsPlayed", 0)) if career.get("seasonsPlayed") != null else 0.0)],
		["Best finish", dash.call("bestRank", "#")],
		["Peak score", dash.call("peakScore")],
		["Peak tiles", dash.call("peakTiles")]]))
	var help := Button.new()
	help.flat = true
	help.focus_mode = Control.FOCUS_NONE
	help.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	help.text = "How rating works"
	help.alignment = HORIZONTAL_ALIGNMENT_LEFT
	help.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	help.add_theme_font_override("font", HudKit.body_regular_font)
	help.add_theme_font_size_override("font_size", 12)
	help.add_theme_color_override("font_color", HudKit.GOLD_HI if _help_open else HudKit.MUTED)
	help.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	var pad := StyleBoxEmpty.new()
	pad.content_margin_left = 24
	for style: String in ["normal", "hover", "pressed", "focus"]:
		help.add_theme_stylebox_override(style, pad)
	help.custom_minimum_size.y = 24
	help.draw.connect(func() -> void:
		# .v2p-help-q: an 18px ring with a Space Mono "?".
		var ink := help.get_theme_color("font_hover_color" if help.is_hovered() else "font_color")
		var mid := Vector2(9, help.size.y * 0.5)
		help.draw_arc(mid, 8.5, 0.0, TAU, 28, ink, 1.0, true)
		help.draw_string(HudKit.mono_bold_font, mid + Vector2(-3, 3.5), "?", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ink))
	help.pressed.connect(func() -> void:
		_help_open = not _help_open
		host.refresh())
	made[1].add_child(help)
	if _help_open:
		var said := HudKit.column(6)
		made[1].add_child(said)
		for text: String in ["Updated when a Sector Contest ends, from your final rank.",
				"You beat every empire ranked below you and lose to every empire above. Beating higher-rated empires gains more; losing to lower-rated ones costs more.",
				"Everyone starts at 1,200. One Sector Contest moves a rating at most 32 points."]:
			var line := P.none(text)
			line.add_theme_color_override("font_color", HudKit.TAN)
			line.add_theme_constant_override("line_spacing", -1)
			said.add_child(line)
	return made[0]


func _trophies_panel() -> Control:
	var holdings: Variant = self.holdings()
	if holdings == null:
		return P.note_panel("Trophies", "Loading…")
	var lines: Array = []
	for trophy: Variant in holdings["trophyCase"]:
		if trophy is Dictionary:
			lines.append(P.list_row(String(trophy.get("objectiveName", "")), "×%d" % int(trophy.get("count", 0)), "", HudKit.MUTED, String(P.TROPHY_ICON.get(String(trophy.get("objectiveId", "")), "leaderboard")), true))
	if lines.is_empty():
		return P.note_panel("Trophies", "No Sector Contest wins yet")
	var made := P.panel("Trophies")
	made[1].add_child(P.list(lines))
	return made[0]


static func _sector(holding: Dictionary) -> String:
	return "Sector #%03d" % int(holding["sectorNumber"]) if holding.get("sectorNumber") != null else "Season %d" % int(holding.get("seasonSequence", 0))


func _holdings_panel() -> Control:
	var holdings: Variant = self.holdings()
	if holdings == null:
		return P.note_panel("Galactic holdings", "Loading…")
	var lines: Array = []
	for planet: Variant in holdings["planets"]:
		if planet is Dictionary:
			var named := String(planet["planetName"]) if planet.get("planetName") != null and String(planet["planetName"]) != "" else "Unnamed planet"
			lines.append(P.list_row(named, "%s · %s" % [String(planet.get("objectiveName", "")), _sector(planet)]))
	for outpost: Variant in holdings["outposts"]:
		if outpost is Dictionary:
			var kind := String(outpost.get("specialization", ""))
			lines.append(P.list_row("Outpost", "%s · %s" % [(kind.left(1) + kind.substr(1).to_lower()).replace("_", " "), _sector(outpost)]))
	if lines.is_empty():
		return P.note_panel("Galactic holdings", "None")
	var made := P.panel("Galactic holdings")
	made[1].add_child(P.list(lines))
	return made[0]


static func _remaining(until_ms: float, now_ms: float) -> String:
	var minutes := maxi(1, int(ceil(maxf(0.0, until_ms - now_ms) / 60000.0)))
	if minutes < 60:
		return "%dm" % minutes
	return "%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60]


func _pacts_panel() -> Control:
	var fealty := as_dict(session.social.get("allianceFealty"))
	var lines: Array = []
	for id: String in state.allies():
		var liege := String(as_dict(fealty.get(id)).get("liegePlayerId", ""))
		var named := player_name(id)
		lines.append(P.list_row(named if named != "" else "Empire", "", "Liege" if liege == id else ("Sworn" if liege != "" else "Oath"), HudKit.GREEN_HI))
	for truce: Variant in as_array(session.social.get("activeTruces")):
		if truce is Dictionary:
			lines.append(P.list_row(String(truce.get("otherPlayerName", "")), "%s left" % _remaining(float(truce.get("endsAt", 0)), session.now_ms()), "Truce", AETHER))
	if lines.is_empty():
		return P.note_panel("Pacts", "None")
	var made := P.panel("Pacts")
	made[1].add_child(P.list(lines))
	return made[0]
