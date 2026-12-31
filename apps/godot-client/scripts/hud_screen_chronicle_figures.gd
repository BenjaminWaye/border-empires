class_name HudScreenChronicleFigures
extends RefCounted
## The pressable figures in "Since you last looked" (client-hud-v2-chronicle-headline-figures.ts): a press shows where it
## happened. On a phone the bar's arrows then keep to that figure's own events; beside the map each press goes to the next.
## A headline line is parts of [text, figure]; a figure whose events carry no place stays plain text.


## joinedParts: "23 tiles, 1 town and 2 AFCs" as parts.
static func joined(figures: Array) -> Array:
	var out: Array = []
	for i: int in figures.size():
		if i > 0:
			out.append([" and " if i == figures.size() - 1 else ", ", ""])
		out.append(figures[i])
	return out


static func line_text(parts: Array) -> String:
	return "".join(PackedStringArray(parts.map(func(part: Array) -> String: return part[0])))


## headlineFigureCards: the unread rows behind each figure, newest first.
static func cards_behind(timeline: Dictionary, me: String, since: float) -> Dictionary:
	var out := {}
	var recent: Array = HudScreenBase.as_array(timeline.get("cards")).filter(func(card: Variant) -> bool: return card is Dictionary and float(card.get("occurredAt", 0)) > since)
	recent.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["occurredAt"]) > float(b["occurredAt"]))
	var by_kind := {"BUILDING_COMPLETED": "built", "WAYSTATION_ACTIVATED": "waystations", "TOWN_CAPTURED": "towns_taken", "TOWN_LOST": "towns_lost"}
	for card: Dictionary in recent:
		if HudScreenChronicleText.coordinates(card).is_empty():
			continue
		var moved := HudScreenChronicleAway._ground(card, me)
		var figures := []
		for at: int in 3:
			if moved[at] > 0:
				figures.append(["lost", "gained", "afcs"][at])
		if HudScreenChronicleAway._camps(card, me) > 0:
			figures.append("camps")
		if HudScreenChronicleAway._raided(card, me) > 0.0:
			figures.append("raided")
		if by_kind.has(card.get("kind")):
			figures.append(by_kind[card["kind"]])
		for figure: String in figures:
			if not out.has(figure):
				out[figure] = []
			out[figure].append(card)
	return out


## headlineLineHtml: plain words, with each figure that has a place a gold link.
static func line(s: HudScreenChronicle, parts: Array, behind: Dictionary) -> Control:
	var words := PackedStringArray()
	var links := {}
	for part: Array in parts:
		var said := String(part[0]).replace("[", "[lb]")
		var figure := String(part[1])
		if figure.begins_with("at:"):
			var spot := figure.trim_prefix("at:").split(",")
			links[figure] = s.show_place.bind(int(spot[0]), int(spot[1]), "", String(part[0]))
		elif behind.has(figure):
			links[figure] = press.bind(s, behind[figure])
		words.append("[color=#%s][url=%s]%s[/url][/color]" % [HudKit.GOLD_HI.to_html(false), figure, said] if links.has(figure) else said)
	if links.is_empty():
		return s.text(line_text(parts), HudKit.body_regular_font, 13, HudKit.TEXT, true, 1.35)
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.scroll_active = false
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 20
	label.meta_underlined = true
	label.mouse_filter = Control.MOUSE_FILTER_PASS
	# Taller lines than plain text: each figure is a thumb's target.
	label.add_theme_font_override("normal_font", HudScreenChronicle.tight(HudKit.body_regular_font, 13, 2.2 if s.host != null and s.host.is_phone() else 1.35))
	label.add_theme_font_size_override("normal_font_size", 13)
	label.add_theme_color_override("default_color", HudKit.TEXT)
	label.add_theme_constant_override("line_separation", 0)
	label.text = "".join(words)
	label.meta_clicked.connect(func(meta: Variant) -> void: (links[String(meta)] as Callable).call_deferred())
	return label


## chronicleHeadlineClick: the first of the figure's rows as the list has them, or, pressed again beside the map, the next.
static func press(s: HudScreenChronicle, cards: Array) -> void:
	var ids: Array = cards.map(func(card: Dictionary) -> String: return String(card.get("id", "")))
	# The figures count every House, so a House filter that hides their rows comes off; the arrows need the rows back now.
	if s.rival != "":
		s.rival = ""
		s.host.call("_rebuild")
	press_in_run(s, pick(s, ids, not s.host.is_phone()), ids)


## The stop to show: the first of `ids` in the list, or the one after the last shown when `cycle` and this figure showed it.
static func pick(s: HudScreenChronicle, ids: Array, cycle: bool) -> Variant:
	var again := cycle and s.only == ids and s.shown_kind == "show" and s.shown_key == s.selected_id
	s.shown_kind = "show"
	s.only = ids
	var list := s.run_stops()
	if list.is_empty():
		return null
	return list[(s.shown_index() + 1) % list.size() if again else 0]


## Shows `stop`, keeping the arrows to `run` (a stop pressed on its own ends the run).
static func press_in_run(s: HudScreenChronicle, stop: Variant, run: Array) -> void:
	if not (stop is Dictionary):
		return
	(stop["press"] as Callable).call()
	if run.is_empty():
		return
	s.only = run
	s._shown_at = s.shown_index()
	if s._viewer != null and is_instance_valid(s._viewer):
		s._viewer.sync(String(stop["label"]))
