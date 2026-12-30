class_name HudScreenRanks
extends HudScreenBase
## Ranks as the web client draws it (client-hud-v2-ranks.ts, .v2r-* in
## client-hud-v2-screens.css): the race for the Duke's seat, one track per
## victory path from Start to the win line with the leader's, runners-up's
## and our own crest placed by progress; beside it (under it on a phone) our
## closest path, the Longest Road holder and the top-ten standings.


var state: SocialState
## false until the first LONGEST_ROAD push; then null or the holder.
var road: Variant = false
var _wired := false
var _scroll: ScrollContainer
var _letters := {}


func title() -> String:
	return "The Duke's Seat"


func hint() -> String:
	return "Victory race"


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["standings", "social"]


func opened() -> void:
	state = SocialState.of(session)
	_scroll = null
	if not _wired:
		_wired = true
		session.raw.connect(func(type: String, body: Dictionary) -> void:
			if type == "LONGEST_ROAD" and body.has("road"):
				road = body["road"] if body["road"] is Dictionary else null
				if host.is_open():
					host.refresh())


## The banner (.v2r-banner): the winner, who is holding a path, or the rule.
func note() -> String:
	var winner := as_dict(session.season_winner)
	if not winner.is_empty():
		var path := String(winner.get("objectiveName", ""))
		return "♛ %s won %s" % [_winner_name(winner), path if path != "" else "the Sector Contest"]
	var holding := {}
	for entry: Variant in session.season_victory:
		if entry is Dictionary and bool(entry.get("conditionMet", false)) and String(entry.get("leaderName", "")) != "":
			if holding.is_empty() or _hold_left(entry) < _hold_left(holding):
				holding = entry
	if holding.is_empty():
		return "Hold any path past the line for 24h"
	var who := "You are" if String(holding.get("leaderPlayerId", "")) == session.self_id else "%s is" % _leader_name(holding)
	var left := " · %s to win" % format_hold(holding["holdRemainingSeconds"]) if holding.get("holdRemainingSeconds") != null else ""
	return "⧗ %s holding %s%s" % [who, String(holding.get("name", "")), left]


func _hold_left(entry: Dictionary) -> float:
	return float(entry["holdRemainingSeconds"]) if entry.get("holdRemainingSeconds") != null else INF


func _winner_name(winner: Dictionary) -> String:
	var id := String(winner.get("playerId", ""))
	if id == session.self_id:
		return "You"
	var named := player_name(id)
	if named != "":
		return named
	return String(winner.get("playerName", "")) if String(winner.get("playerName", "")) != "" else "An empire"


func _leader_name(entry: Dictionary) -> String:
	var id := String(entry.get("leaderPlayerId", ""))
	var named := player_name(id) if id != "" else ""
	return named if named != "" else String(entry.get("leaderName", ""))


## "Sworn to you" or "Your liege" under a leader you are bound to: their lead concerns you (fast playtest run 10, pt-warlord).
static func oath_line(live: LiveSession, id: String) -> String:
	var allies: Array = live.social.get("allies", [])
	if not id in allies:  # an offer still waiting is no oath
		return ""
	return {"DEMAND": "Sworn to you", "SWEAR": "Your liege"}.get(SocialFealty.recorded(live.social, allies, live.self_id, id), "")


static func format_hold(seconds: Variant) -> String:
	var minutes := int(ceil(float(seconds) / 60.0))
	var h := minutes / 60
	var m := minutes % 60
	if h > 0:
		return "%dh%s" % [h, " %dm" % m if m > 0 and h < 10 else ""]
	return "%dm" % maxi(1, m)


## "55979" -> "55,979" inside a server label (client-victory-labels.ts).
static func readable(label: Variant) -> String:
	var text := String(label) if label != null else ""
	var pattern := RegEx.create_from_string("(^|[^\\d.,])(\\d{4,})(?!\\d|,\\d)")
	var out := ""
	var at := 0
	for found: RegExMatch in pattern.search_all(text):
		out += text.substr(at, found.get_start(2) - at) + num(float(found.get_string(2)))
		at = found.get_end(2)
	return out + text.substr(at)


func _lead_share(entry: Dictionary) -> float:
	if bool(entry.get("conditionMet", false)):
		return 1.0
	var value: Variant = entry.get("progress")
	return clampf(float(value), 0.0, 1.0) if (value is float or value is int) else -1.0


## Our own share of the way, or -1 when we cannot be placed.
func self_share(entry: Dictionary) -> float:
	if String(entry.get("leaderPlayerId", "")) == session.self_id:
		return _lead_share(entry)
	var value: Variant = entry.get("selfProgress")
	return clampf(float(value), 0.0, 1.0) if (value is float or value is int) else -1.0


func overall() -> Array:
	return as_array(session.leaderboard.get("overall"))


## One letter per crest, two where Houses on this screen share an initial
## (client-hud-v2-crest-letters.ts).
func _take_letters() -> void:
	var own := player_name(session.self_id)
	var names := [own if own != "" else "You"]
	for row: Variant in overall():
		if row is Dictionary:
			names.append(String(row.get("name", "")))
	for entry: Variant in session.season_victory:
		if entry is Dictionary:
			names.append(_leader_name(entry))
			for rival: Variant in as_array(entry.get("contenders")):
				if rival is Dictionary:
					names.append(_rival_name(rival))
	_letters = {}
	for named: String in names:
		var trimmed := named.strip_edges()
		if trimmed != "":
			var key := trimmed.left(1).to_upper()
			if not _letters.has(key):
				_letters[key] = {}
			_letters[key][trimmed.to_lower()] = true


func letters_of(named: String) -> String:
	var trimmed := named.strip_edges()
	var first := trimmed.left(1).to_upper() if trimmed != "" else "?"
	if as_dict(_letters.get(first)).size() <= 1:
		return first
	var kept := ""
	for i in trimmed.length():
		var glyph := trimmed.substr(i, 1)
		if glyph.is_valid_int() or glyph.to_upper() != glyph.to_lower():
			kept += glyph
	return (kept.left(1).to_upper() if kept != "" else "?") + kept.substr(1, 1).to_lower()


func _rival_name(rival: Dictionary) -> String:
	var named := player_name(String(rival.get("playerId", "")))
	return named if named != "" else String(rival.get("name", ""))


func _pin(id: String, named: String, share: float, priority: int, kind: String, holding: bool, tip: String) -> Dictionary:
	return {"share": share, "priority": priority, "kind": kind, "color": color_of(id) if id != "" else HudScreenRanksTrack.FALLBACK, "holding": holding,
		"texture": SocialKit.crest_texture(state.crest_of(id), 15 if kind == "rival" else 20), "letters": letters_of(named), "title": tip, "lane": 0, "id": id}


func build(body: VBoxContainer) -> void:
	_take_letters()
	var phone := host.is_phone()
	var at := _scroll.scroll_vertical if is_instance_valid(_scroll) else 0
	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	body.add_child(_scroll)
	var layout: BoxContainer = HudKit.column(12) if phone else HudKit.row(20)
	layout.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroll.add_child(layout)

	var race := PanelContainer.new()
	var edge := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	edge.content_margin_left = 13 if phone else 21
	edge.content_margin_right = 13 if phone else 21
	edge.content_margin_top = 11 if phone else 15
	edge.content_margin_bottom = 11 if phone else 15
	race.add_theme_stylebox_override("panel", edge)
	race.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	race.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var rows := HudKit.column(0)
	race.add_child(rows)
	if not phone:
		rows.add_child(_axis())
	var paths: Array = []
	for entry: Variant in session.season_victory:
		if entry is Dictionary:
			paths.append(entry)
	if paths.is_empty():
		var none := HudKit.label("No Sector Contest running", HudKit.body_regular_font, 14, HudKit.MUTED)
		none.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		none.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		none.custom_minimum_size.y = 56
		rows.add_child(none)
	for i in paths.size():
		rows.add_child(_row(paths[i], i == paths.size() - 1, phone))
	layout.add_child(race)

	var aside := HudKit.column(16)
	aside.custom_minimum_size.x = 0.0 if phone else 340.0
	aside.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var closest := HudScreenRanksAside.closest(self, paths)
	if closest != null:
		aside.add_child(closest)
	var longest := HudScreenRanksAside.road_card(self)
	if longest != null:
		aside.add_child(longest)
	aside.add_child(HudScreenRanksAside.standings(self, phone))
	layout.add_child(aside)
	if at > 0:
		_scroll.set_deferred("scroll_vertical", at)


## "Start" over the track's left end and "Win line" a row lower at its right
## (.v2r-axis: both sit in the middle grid column, so they take two rows).
func _axis() -> Control:
	var line := HudKit.row(32)
	line.custom_minimum_size.y = 62
	var mid := Control.new()
	mid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mid.add_child(HudKit.mono("Start", HudKit.MUTED, 10))
	var win := HudKit.mono("Win line", HudKit.MUTED, 10)
	win.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	win.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	win.offset_top = 46
	mid.add_child(win)
	for part: Control in [Control.new(), mid, Control.new()]:
		if part != mid:
			part.custom_minimum_size.x = 220
		line.add_child(part)
	return line


func line(text: String, color := HudKit.MUTED) -> Label:
	# A word joiner after each slash: a browser keeps "coin/day" on one line.
	var label := HudScreenRanksTight.mono_label(text.replace("/", "/\u2060"), color, 11)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD
	label.custom_minimum_size.x = 40
	label.add_theme_constant_override("line_spacing", -1)
	return label


func _row(entry: Dictionary, last: bool, phone: bool) -> Control:
	var me := session.self_id
	var leader_id := String(entry.get("leaderPlayerId", ""))
	var leader := _leader_name(entry)
	var has_leader := String(entry.get("leaderName", "")) != ""
	var i_lead := leader_id == me
	var holding := bool(entry.get("conditionMet", false)) and has_leader
	var lead := _lead_share(entry)
	var mine := self_share(entry)
	var pins: Array = []
	if lead >= 0.0 and leader_id != "" and not i_lead:
		pins.append(_pin(leader_id, leader, lead, 3, "lead", holding, "%s · %s" % [leader, readable(entry.get("progressLabel"))]))
	for rival: Variant in as_array(entry.get("contenders")):
		if rival is Dictionary and String(rival.get("playerId", "")) != me and (rival.get("progress") is float or rival.get("progress") is int):
			pins.append(_pin(String(rival["playerId"]), _rival_name(rival), clampf(float(rival["progress"]), 0.0, 1.0), 1, "rival", false, _rival_name(rival)))
	if mine >= 0.0:
		var own := player_name(me)
		pins.append(_pin(me, own if own != "" else "You", mine, 2, "you", i_lead and holding, "You · %s" % readable(entry.get("progressLabel") if i_lead else entry.get("selfProgressLabel"))))
	var track := HudScreenRanksTrack.new()
	track.setup(pins)
	HudScreenPlayerLinks.pins(self, track)  # each crest opens that House's profile (S10)

	var path := HudKit.column(3)
	var named := HudKit.label(String(entry.get("name", "")), HudKit.title_font, 15, HudKit.TEXT)
	HudKit.track(named, 0.6)
	named.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	named.custom_minimum_size.x = 40
	path.add_child(named)
	path.add_child(line(readable(entry.get("thresholdLabel"))))

	var side := HudKit.column(3)
	side.add_child(_status(entry, leader, holding, i_lead, has_leader))
	var oath := "" if i_lead else oath_line(session, leader_id)
	if oath != "":
		side.add_child(line(oath, HudKit.GOLD_HI))
	if has_leader:
		side.add_child(line(readable(entry.get("progressLabel"))))
	if not i_lead and String(entry.get("selfProgressLabel", "")) != "":
		side.add_child(line("You · %s" % readable(entry["selfProgressLabel"]), HudKit.GOLD_HI))

	var panel := PanelContainer.new()
	var under := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
	under.set_border_width_all(0)
	under.border_width_bottom = 0 if last else 1
	var pad := 12 if phone else 18
	under.content_margin_top = pad
	under.content_margin_bottom = pad + (0 if last else 1)
	panel.add_theme_stylebox_override("panel", under)
	var box: BoxContainer = HudKit.column(6) if phone else HudKit.row(32)
	if phone:
		var inset := MarginContainer.new()
		inset.add_theme_constant_override("margin_left", 16)
		inset.add_theme_constant_override("margin_right", 16)
		inset.add_child(track)
		for part: Control in [path, inset, side]:
			box.add_child(part)
	else:
		for part: Control in [path, side]:
			part.custom_minimum_size.x = 220
			part.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		for part: Control in [path, track, side]:
			box.add_child(part)
	panel.add_child(box)
	return panel


## "<House> leads", "★ You lead", "⧗ <House> holding · 3h left", "♛ <House> won".
func _status(entry: Dictionary, leader: String, holding: bool, i_lead: bool, has_leader: bool) -> Control:
	var winner := as_dict(session.season_winner)
	var text := "No contender"
	var color := HudKit.TAN
	var linked := ""
	if not winner.is_empty() and String(winner.get("objectiveId", "")) == String(entry.get("id", "-")):
		text = "♛ %s won" % _winner_name(winner)
		color = HudKit.GOLD_HI
	elif holding:
		linked = "" if i_lead else leader
		var left := " · %s left" % format_hold(entry["holdRemainingSeconds"]) if entry.get("holdRemainingSeconds") != null else ""
		text = ("⧗ You holding" if i_lead else " holding") + left
		color = HudKit.RED_HI
	elif i_lead:
		text = "★ You lead"
		color = HudKit.GOLD_HI
	elif has_leader:
		linked = leader
		text = " leads"
	if linked == "":
		var plain := HudKit.label(text, HudKit.body_regular_font, 13, color)
		plain.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		plain.custom_minimum_size.x = 40
		return plain
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 0)
	flow.add_theme_constant_override("v_separation", 0)
	if holding:
		flow.add_child(HudKit.label("⧗ ", HudKit.body_regular_font, 13, color))
	var link := HudKit.label(linked, HudKit.body_regular_font, 13, color)
	link.draw.connect(func() -> void:
		# text-decoration: underline dotted; text-underline-offset: 3px
		var x := 0.0
		while x < link.size.x:
			link.draw_rect(Rect2(x, link.size.y - 2.0, 1, 1), color)
			x += 3.0)
	HudScreenPlayerLinks.stand(self, link, String(entry.get("leaderPlayerId", "")))  # opens the leader's profile (S10)
	flow.add_child(link)
	flow.add_child(HudKit.label(text, HudKit.body_regular_font, 13, color))
	return flow
