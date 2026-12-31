class_name SocialEnvoyCard
extends Control
## The first-contact card (the web client's client-ai-envoy-card.ts,
## client-ai-envoy-proposal.ts and client-ai-envoy.css): a 360-wide card over
## a dimmed map. An AI House's envoy speaks in its voice and offers the deal
## its diplomacy would take; a human House's card offers "Write to them".
## Every button answers the server with AI_ENVOY_ANSWER.

const CREAM := Color("fbf3e6")
const AMBER := Color("ffd68f")
## ENVOY_TRUCE_HOURS.
const TRUCE_HOURS := 12
## AI_ENVOY_FEALTY_NOTE.
const FEALTY_NOTE := "An oath of fealty: no attacks between you, and your land helps them win. Either side can end it."

var state: SocialState
var _card := PanelContainer.new()
var _box := HudKit.column(10)
var _shown := ""
var _accept_label: Label
## A tap in the card's first moment was meant for what it covered (AI_ENVOY_SETTLE_MS).
const SETTLE_MS := 700
var _opened_ms := -SETTLE_MS
## AI_ENVOY_OATH_CONFIRM: the oath button after its first tap.
const OATH_CONFIRM := "Swear the oath?"
var _oath_asked := false


## whereHtml (client-ai-envoy-card.ts): roughly which way a House that saw us first lies, or "" (it was seen: Show on map).
static func direction_text(card: Dictionary, saw_us: Dictionary) -> String:
	var directions: Variant = saw_us.get("directions")
	var way: Variant = directions.get(String(card.get("targetPlayerId", ""))) if directions is Dictionary and not (card.get("anchor") is Dictionary) else null
	return "Somewhere to the %s" % way if way is String and way in ChargeGuide.COMPASS else ""


func setup(social: SocialState) -> void:
	state = social
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	var dim := ColorRect.new()
	dim.color = Color(0.04, 0.024, 0.004, 0.76)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(dim)
	var style := HudKit.box(Color(0.075, 0.053, 0.03, 0.98), Color(0.9, 0.7, 0.42, 0.42), 20, 20)
	style.content_margin_top = 22
	style.content_margin_bottom = 18
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 24
	_card.add_theme_stylebox_override("panel", style)
	_card.add_child(_box)
	add_child(_card)
	get_viewport().size_changed.connect(_place)


func _process(_delta: float) -> void:
	var card := state.envoy.current()
	var id := String(card.get("targetPlayerId", ""))
	if id == _shown:
		return
	# What was lost overnight comes before any demand (the web's notice gate): wait for the report, and while a screen is open.
	if id != "" and (HudChronicleBadge.briefing_due() or (state.screens != null and bool(state.screens.call("is_open")))):
		return
	_shown = id
	visible = id != ""
	for child in _box.get_children():
		_box.remove_child(child)
		child.queue_free()
	if visible:
		_opened_ms = Time.get_ticks_msec()
		_oath_asked = false
		_build(card)
		_place.call_deferred()
		get_tree().process_frame.connect(_place, CONNECT_ONE_SHOT | CONNECT_DEFERRED)  # again once the wrapped lines have their width


func settled() -> bool:
	return Time.get_ticks_msec() - _opened_ms >= SETTLE_MS


func _place() -> void:
	if not visible:
		return
	var view := get_viewport_rect().size
	var width := minf(360.0, view.x - 32.0)
	_card.custom_minimum_size = Vector2(width, 0)
	_card.reset_size()
	var height := _card.get_combined_minimum_size().y
	_card.size = Vector2(width, height)
	_card.position = ((view - Vector2(width, height)) * 0.5).floor()


func _input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		state.envoy.answer("LATER")
		get_viewport().set_input_as_handled()


func _text(text: String, size: int, color: Color, font: Font = HudKit.body_font) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size.x = 40
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return label


func _action(label: String, cost: String, primary: bool, on_press: Callable, disabled := false) -> Button:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size = Vector2(0, 44)
	button.disabled = disabled
	var fills := {"normal": Color("dda846") if primary else Color(1, 0.84, 0.58, 0.06), "hover": Color("f0c060") if primary else Color(1, 0.84, 0.58, 0.12),
		"pressed": Color("c98a2c") if primary else Color(1, 0.84, 0.58, 0.03), "disabled": Color(0.87, 0.66, 0.27, 0.45) if primary else Color(1, 0.84, 0.58, 0.03)}
	for key: String in fills:
		var style := HudKit.box(fills[key], Color("f3c66d") if primary else Color(0.9, 0.7, 0.42, 0.42), 10, 12)
		style.content_margin_left = 14
		style.content_margin_right = 14
		button.add_theme_stylebox_override(key, style)
	var ink := Color("2a1806") if primary else CREAM
	var row := HudKit.row(10)
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	row.offset_left = 14
	row.offset_right = -14
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var name_label := HudKit.label(label, HudKit.body_font, 14, ink)
	name_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	row.add_child(name_label)
	if primary:
		_accept_label = name_label
	if cost != "":
		var cost_label := HudKit.label(cost, HudKit.body_font, 12, Color(ink, 0.85))
		cost_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		row.add_child(cost_label)
	button.add_child(row)
	button.pressed.connect(func() -> void:
		if settled():
			on_press.call())
	return button


## What the main button offers (aiEnvoyProposal): {kind, label, cost, send,
## blocked} or {kind: "none", reason}.
func proposal(card: Dictionary) -> Dictionary:
	var house := String(card.get("houseName", ""))
	var id := String(card.get("targetPlayerId", ""))
	var prices: Variant = card.get("prices")
	if not (prices is Dictionary):
		return {"kind": "talks", "label": "Open talks", "cost": "Deal screen"}
	var voice := String(card.get("voice", "TRUCE"))
	if voice == "TRADE":
		return {"kind": "trade", "label": "Open trade", "cost": "Pick the goods"}
	var truce_ok: bool = prices.get("truce12") != null and String(card.get("truceRefusal", "")) == ""
	var fealty_ok: bool = prices.get("alliance") != null and String(card.get("allianceRefusal", "")) == ""
	var pick := ""
	if voice == "DEMAND" and fealty_ok:
		pick = "fealty"
	elif truce_ok:
		pick = "truce"
	if pick == "":
		var why: Variant = card.get("allianceRefusal") if voice == "DEMAND" and card.get("allianceRefusal") != null else card.get("truceRefusal")
		return {"kind": "none", "reason": String(why) if why != null and String(why) != "" else "%s takes no deal right now." % house}
	var price := int(prices.get("alliance" if pick == "fealty" else "truce12"))
	var fields := {"targetPlayerName": house, "targetPlayerId": id}
	if price > 0:
		fields["terms"] = {"give": {"gold": price}, "ask": {"gold": 0}}
	elif price < 0:
		fields["terms"] = {"give": {"gold": 0}, "ask": {"gold": -price}}
	if pick == "fealty":
		fields["fealtyStanding"] = "SWEAR"
	else:
		fields["durationHours"] = TRUCE_HOURS
	var gold := int(floor(float(state.session.player.get("gold", 0))))
	var out := {"kind": pick, "label": "Support their claim" if pick == "fealty" else "Accept %dh truce" % TRUCE_HOURS, "type": "ALLIANCE_REQUEST" if pick == "fealty" else "TRUCE_REQUEST", "send": fields, "price": price,
		"cost": "Free" if price == 0 else ("They pay %s coin" % HudScreenBase.num(-price) if price < 0 else "%s coin" % HudScreenBase.num(price))}
	if price > gold:
		out["blocked"] = "Needs %s coin · you have %s coin" % [HudScreenBase.num(price), HudScreenBase.num(gold)]
	return out


## envoyPriceNote (client-ai-envoy-proposal.ts): the coin left, once the price takes the next Manifest out of reach.
static func price_note(offer: Dictionary, gold: float, manifest_cost: float) -> String:
	var price := int(offer.get("price", 0))
	var have := int(floor(gold))
	if price <= 0 or manifest_cost < 0.0 or have < manifest_cost or have - price >= manifest_cost:
		return ""
	return "Leaves %s coin · next Manifest %s coin" % [HudScreenBase.num(have - price), HudScreenBase.num(int(manifest_cost))]


func _build(card: Dictionary) -> void:
	var session := state.session
	var id := String(card.get("targetPlayerId", ""))
	var house := String(card.get("houseName", ""))
	var ai := String(card.get("kind", "")) == "AI"
	var eyebrow := HudKit.label("FIRST CONTACT", HudKit.mono_bold_font, 11, Color(1, 0.84, 0.58, 0.92))
	_box.add_child(eyebrow)
	var head := HudKit.row(12)
	var color := Color("5a4828")
	for entry: Variant in session.init.get("playerStyles", []):
		if entry is Dictionary and String(entry.get("id", "")) == id and Color.html_is_valid(String(entry.get("tileColor", ""))):
			color = Color.html(String(entry["tileColor"]))
	head.add_child(SocialKit.crest(state, id, house, color, 52))
	var who := HudKit.column(2)
	who.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	who.add_child(_text(house, 20, CREAM, HudKit.title_font))
	var noble: Dictionary = card.get("noble", {}) if card.get("noble") is Dictionary else {}
	who.add_child(_text("%s · %s" % [noble.get("name", ""), noble.get("title", "")] if ai else String(card.get("title", "")), 12, Color(0.94, 0.88, 0.78, 0.78)))
	var where := direction_text(card, session.houses_saw_us)
	if where != "":
		who.add_child(_text(where, 13, AMBER))
	head.add_child(who)
	_box.add_child(head)
	var offer := {}
	if ai:
		var traits := SocialKit.flow()
		for trait_name: Variant in [card.get("temperament"), card.get("attitude")]:
			if trait_name != null and String(trait_name) != "":
				var chip := PanelContainer.new()
				var chip_style := HudKit.box(Color.TRANSPARENT, Color(0.9, 0.7, 0.42, 0.4), 3, 12)
				chip_style.content_margin_left = 9
				chip_style.content_margin_right = 9
				chip.add_theme_stylebox_override("panel", chip_style)
				chip.add_child(HudKit.label(String(trait_name), HudKit.body_font, 11, AMBER))
				traits.add_child(chip)
		_box.add_child(traits)
		offer = proposal(card)
		var speech := PanelContainer.new()
		var speech_style := HudKit.box(Color(1, 0.84, 0.58, 0.06), Color("c98a2c"), 10, 4)
		speech_style.set_border_width_all(0)
		speech_style.border_width_left = 3
		speech_style.content_margin_left = 12
		speech.add_theme_stylebox_override("panel", speech_style)
		speech.add_child(_text("“%s”" % line_for("TRUCE" if offer["kind"] == "truce" else String(card.get("voice", "TRUCE")), id), 14, CREAM))
		if asks_nothing(card, offer) and offer["kind"] == "none":
			speech.queue_free()
		else:
			_box.add_child(speech)
		if offer["kind"] == "fealty":
			_box.add_child(_text(FEALTY_NOTE, 12, Color(0.94, 0.88, 0.78, 0.86)))
		var note := String(offer.get("reason", offer.get("blocked", price_note(offer, float(session.player.get("gold", 0)), HudScreenChronicleAway._next_manifest_cost(session)))))
		if note != "":
			_box.add_child(_text(note, 12, Color("f2b38a")))
	var actions := HudKit.column(8)
	if ai:
		if String(offer.get("kind", "none")) != "none":
			actions.add_child(_action(String(offer["label"]), String(offer["cost"]), true, _accept.bind(card, offer), offer.has("blocked")))
		actions.add_child(_action("Refuse", "", false, func() -> void: state.envoy.answer("REFUSED", not asks_nothing(card, offer))))
	else:
		actions.add_child(_action("Write to them", "", true, func() -> void:
			state.envoy.answer("ACCEPTED")
			_open(id, "Messages")))
	actions.add_child(_action("Decide later", "Diplomacy", false, func() -> void: state.envoy.answer("LATER")))
	_box.add_child(actions)
	if not (card.get("anchor") is Dictionary):
		return  # a House that saw us first only gives a direction
	var map := SocialKit.link("Show on map", func() -> void:
		var anchor: Dictionary = card.get("anchor", {}) if card.get("anchor") is Dictionary else {}
		state.envoy.answer("LATER")
		if session.world != null and anchor.has("x") and state.screens != null and state.screens.get("game") != null:
			state.screens.get("game").host.hud.hide_tile()  # the open tile sheet covered the place this shows
			state.screens.get("game").call("fly_to", session.world.index_of(int(anchor["x"]), int(anchor["y"]))))
	map.add_theme_font_override("font", HudKit.body_font)
	map.add_theme_font_size_override("font_size", 13)
	map.add_theme_color_override("font_color", AMBER)
	map.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_box.add_child(map)


## asksNothing (client-ai-envoy-card.ts): a demanding House that falls back to a truce, or takes no deal.
static func asks_nothing(card: Dictionary, offer: Dictionary) -> bool:
	return String(card.get("voice", "")) == "DEMAND" and String(offer.get("kind", "none")) in ["truce", "none"]


## An oath binds for a day, so it takes a second tap, with its own settling time (fast playtest run 9, pt-explorer).
func needs_oath_confirm(offer: Dictionary) -> bool:
	if String(offer.get("kind", "")) != "fealty" or _oath_asked:
		return false
	_oath_asked = true
	_opened_ms = Time.get_ticks_msec()
	return true


func _accept(card: Dictionary, offer: Dictionary) -> void:
	if needs_oath_confirm(offer):
		if _accept_label != null:
			_accept_label.text = OATH_CONFIRM
		return
	var id := String(card.get("targetPlayerId", ""))
	match String(offer["kind"]):
		"truce", "fealty":
			state.note_envoy_accepted(String(offer["kind"]), id)
			state.session.send(String(offer["type"]), with_counter(offer, id))
			state.envoy.answer("ACCEPTED")
		_:
			state.envoy.answer("ACCEPTED")
			state.draft = {"treaty": "truce", "hours": 12} if offer["kind"] == "talks" else {"treaty": ""}
			_open(id, "Deal")


## envoyCounters (client-ai-envoy-proposal.ts): the House's own offer still waiting is replaced by these terms;
## without it the server refuses with "a truce offer is already pending".
func with_counter(offer: Dictionary, id: String) -> Dictionary:
	var fields: Dictionary = offer["send"].duplicate(true)
	var kind := "truce" if offer["kind"] == "truce" else "alliance"
	var waiting: Variant = state.session.social.get("%sRequests" % kind, [])
	for request: Variant in waiting if waiting is Array else []:
		if request is Dictionary and String(request.get("fromPlayerId", "")) == id:
			fields["counters"] = {"kind": kind, "requestId": String(request.get("id", ""))}
	return fields


func _open(id: String, screen: String) -> void:
	state.focus_id = id
	if state.screens != null:
		state.screens.call("open", screen)


## The House's line for its voice, picked by House id (FNV-1a, aiEnvoyHash).
static func line_for(voice: String, id: String) -> String:
	var pool: Array = SocialState.data().get("envoyLines", {}).get(voice, [])
	if pool.is_empty():
		return ""
	var hash_value := 0x811c9dc5
	for code: int in id.to_utf8_buffer():
		hash_value = ((hash_value ^ code) * 0x01000193) & 0xffffffff
	return String(pool[hash_value % pool.size()])
