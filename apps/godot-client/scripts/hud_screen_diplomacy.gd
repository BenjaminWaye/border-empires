class_name HudScreenDiplomacy
extends HudScreenBase
## The web client's Diplomacy list (client-hud-v2-diplomacy.ts,
## diplomacyListHtml): truces about to end, requests waiting on us, offers we
## sent, then every House we have met as a crest card, then ranked Houses not
## met yet. A card opens that House's deal (the "Deal" screen).

var state: SocialState


func hint() -> String:
	return "Fealty and truces"


func listens() -> Array:
	return ["social", "standings"]


func interval() -> float:
	return 30.0


func max_width() -> float:
	return 0.0


func opened() -> void:
	state = SocialState.of(session)
	state.on_screen = ""
	state.sync_threads()


func note() -> String:
	var unread := state.total_unread() if state != null else 0
	return "%d unread" % unread if unread > 0 else ""


func _name(id: String, fallback: Variant = "") -> String:
	var named := player_name(id)
	if named != "" and named != id:
		return named
	if fallback != null and String(fallback) != "":
		return String(fallback)
	return named if named != "" else "Empire"


func _open(id: String) -> void:
	state.focus_id = id
	state.draft = {}
	host.open("Deal")


func build(body: VBoxContainer) -> void:
	var now := session.now_ms()
	var ending: Array = []
	for truce: Variant in as_array(session.social.get("activeTruces")):
		if truce is Dictionary and SocialTerms.ending_soon(truce, now):
			ending.append(truce)
	ending.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.get("endsAt", 0)) < float(b.get("endsAt", 0)))
	var phone := host.is_phone()
	body.add_theme_constant_override("separation", 8 if phone else 14)
	if not ending.is_empty():
		var endings := HudScreenDiplomacyCard.wrap(body, "Truces ending · %d" % ending.size(), phone)
		for truce: Dictionary in ending:
			var id := String(truce.get("otherPlayerId", ""))
			var fits := SocialTerms.extension_fits(truce, 12, now)
			endings.add_child(_row(id, _name(id, truce.get("otherPlayerName")), "Truce ends %s" % SocialTerms.remaining(float(truce.get("endsAt", 0)), now), HudKit.RED_HI,
				[small_button("Extend" if fits else "Open", fits, _open.bind(id))]))

	var requests: Array = []
	for offer: Variant in state.offers:
		if not (offer is Dictionary):
			continue
		var incoming := String(offer.get("toPlayerId", "")) == session.self_id
		var id := String(offer.get("fromPlayerId" if incoming else "toPlayerId", ""))
		var what := "settling payment" if String(offer.get("status", "")) == "settling" else ("offer received" if incoming else "offer sent")
		requests.append(_row("", String(offer.get("fromPlayerName" if incoming else "toPlayerName", "")), "Resource trade · %s" % what, HudKit.MUTED, [small_button("Review trade", true, _open.bind(id))]))
	for request: Variant in as_array(session.social.get("truceRequests")):
		if request is Dictionary:
			requests.append(_request_row("truce", request))
	for request: Variant in as_array(session.social.get("allianceRequests")):
		if request is Dictionary:
			requests.append(_request_row("alliance", request))
	if not requests.is_empty():
		var asked := HudScreenDiplomacyCard.wrap(body, "Requests · %d" % requests.size(), phone)
		for row: Control in requests:
			asked.add_child(row)

	var sent: Array = []
	for request: Variant in as_array(session.social.get("outgoingTruceRequests")):
		if request is Dictionary:
			sent.append(_sent_row("truce", request))
	for request: Variant in as_array(session.social.get("outgoingAllianceRequests")):
		if request is Dictionary:
			sent.append(_sent_row("alliance", request))
	if not sent.is_empty():
		var waiting := HudScreenDiplomacyCard.wrap(body, "Sent · %d" % sent.size(), phone)
		for row: Control in sent:
			waiting.add_child(row)

	var order := {"war": 0, "truce": 1, "ally": 2, "met": 3}
	var empires: Array = []
	var contacts := state.contact_ids()
	for id: String in contacts:
		empires.append({"id": id, "name": _name(id), "stance": state.stance(id), "tiles": state.tiles_of(id)})
	empires.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var rank_a := int(order[a["stance"]["kind"]])
		var rank_b := int(order[b["stance"]["kind"]])
		if rank_a != rank_b:
			return rank_a < rank_b
		if int(a["tiles"]) != int(b["tiles"]):
			return int(a["tiles"]) > int(b["tiles"])
		return String(a["name"]).naturalnocasecmp_to(String(b["name"])) < 0)
	var inner := HudScreenDiplomacyCard.inner_width(host.body_width(), phone)
	var met := HudScreenDiplomacyCard.wrap(body, "Empires you've met · %d" % empires.size(), phone)
	if empires.is_empty():
		met.add_child(HudScreenDiplomacyCard.line("No empires met yet", 14, 18, 18))
	else:
		var grid := HudScreenDiplomacyCard.grid(inner, phone)
		var wide := (inner - (grid.columns - 1) * (8.0 if phone else 10.0)) / grid.columns
		for entry: Dictionary in empires:
			var id := String(entry["id"])
			grid.add_child(HudScreenDiplomacyCard.card(self, state, id, String(entry["name"]), String(entry["stance"]["label"]), String(entry["stance"]["kind"]), int(entry["tiles"]), bool(entry["stance"]["ending"]), wide, _open.bind(id)))
		met.add_child(grid)

	var unmet: Array = []
	for entry: Variant in as_array(session.leaderboard.get("overall")):
		if entry is Dictionary:
			var id := String(entry.get("id", ""))
			if id != "" and id != session.self_id and not id.begins_with("barbarian") and not contacts.has(id):
				unmet.append(entry)
	if not unmet.is_empty():
		var strangers := HudScreenDiplomacyCard.wrap(body, "Not met yet · %d" % unmet.size(), phone)
		strangers.add_child(HudScreenDiplomacyCard.line("Find their land to meet them", 12, 1, 8))
		var grid := HudScreenDiplomacyCard.grid(inner, phone)
		var wide := (inner - (grid.columns - 1) * (8.0 if phone else 10.0)) / grid.columns
		for entry: Dictionary in unmet:
			var id := String(entry["id"])
			grid.add_child(HudScreenDiplomacyCard.card(self, state, id, _name(id, entry.get("name")), "Not met", "met", int(entry.get("tiles", 0)), false, wide, _open.bind(id)))
		strangers.add_child(grid)


## A request line (.v2d-req): crest (none for a resource trade), name over a
## detail line, then buttons; a phone wraps the buttons under.
func _row(id: String, named: String, detail: String, detail_tint: Color, buttons: Array, warning := "") -> Control:
	var phone := host.is_phone()
	var line := HudKit.row(10)
	if id != "":
		line.add_child(SocialKit.crest(state, id, named, color_of(id)))
	var column := HudKit.column(0)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_child(name_label(named, HudKit.TEXT, 14))
	column.add_child(wrapped(detail, detail_tint, 12))
	if warning != "":
		column.add_child(wrapped(warning, HudKit.RED_HI, 12))
	line.add_child(column)
	for button: Control in buttons:
		button.custom_minimum_size.y = 36 if phone else 30
	var pad := MarginContainer.new()
	pad.add_theme_constant_override("margin_top", 6)
	pad.add_theme_constant_override("margin_bottom", 6)
	if phone and buttons.size() > 1:
		var stack := HudKit.column(10)
		stack.add_child(line)
		var flow := SocialKit.flow()
		for button: Control in buttons:
			flow.add_child(button)
		stack.add_child(flow)
		pad.add_child(stack)
	else:
		for button: Control in buttons:
			line.add_child(button)
		pad.add_child(line)
	return pad


func _alliance_what(request: Dictionary, incoming: bool) -> String:
	var other := String(request.get("fromPlayerId" if incoming else "toPlayerId", ""))
	var standing := SocialFealty.standing(request.get("fealty"), session.self_id, other)
	return SocialFealty.incoming_label(standing) if incoming else SocialFealty.sent_label(standing)


func _truce_what(request: Dictionary) -> String:
	return "Extend truce %dh" % int(request.get("durationHours", 12)) if bool(request.get("extendsTruce", false)) else "Truce"


func _request_row(kind: String, request: Dictionary) -> Control:
	var now := session.now_ms()
	var id := String(request.get("fromPlayerId", ""))
	var named := _name(id, request.get("fromName"))
	var what := _alliance_what(request, true) if kind == "alliance" else _truce_what(request)
	if kind == "truce" and not bool(request.get("extendsTruce", false)):
		what += " · %s left" % SocialTruceOffers.left(request, now)
	var terms := SocialTerms.describe(request.get("terms"), named, true)
	if terms != "":
		what += " · " + terms
	var request_id := String(request.get("id", ""))
	var family := "ALLIANCE" if kind == "alliance" else "TRUCE"
	var accept := small_button(SocialTruceOffers.accept_label(request, now) if kind == "truce" else state.fealty.accept_text(request_id, now), true, _accept.bind(kind, request))
	accept.disabled = kind == "alliance" and state.fealty.is_sent(request_id, now)
	return _row(id, named, what, HudKit.MUTED, [
		accept,
		small_button("Counter", false, func() -> void:
			state.focus_id = id
			state.draft = {"counters": {"kind": kind, "requestId": request_id}, "treaty": kind, "hours": int(request.get("durationHours", 12)),
				"terms": SocialTerms.swapped(request["terms"]) if request.get("terms") is Dictionary else SocialTerms.empty()}
			host.open("Deal")),
		small_button("Decline", false, func() -> void: session.send(family + "_REJECT", {"requestId": request_id})),
	], state.second_liege_note(request) if kind == "alliance" else "")


## Accept; a demand that would add a second liege asks for a second tap first.
func _accept(kind: String, request: Dictionary) -> void:
	var request_id := String(request.get("id", ""))
	var now := session.now_ms()
	if kind == "truce":
		session.send("TRUCE_ACCEPT", {"requestId": request_id, "confirmedResourceSupply": true})
		return
	if state.fealty.tap_arms(request_id, state.second_liege_note(request), now):
		_redraw_after(SocialFealty.CONFIRM_MS)
		return
	state.fealty.accept_sent(request_id, now)
	session.send("ALLIANCE_ACCEPT", {"requestId": request_id, "confirmedResourceSupply": true})
	_redraw_after(SocialFealty.PENDING_MS)


## Redraws now, and once more when "Confirm" or "Sending…" has run out.
func _redraw_after(ms: float) -> void:
	host.refresh()
	state.get_tree().create_timer(ms / 1000.0 + 0.1).timeout.connect(state.touched)


func _sent_row(kind: String, request: Dictionary) -> Control:
	var id := String(request.get("toPlayerId", ""))
	var named := _name(id, request.get("toName"))
	var what := _alliance_what(request, false) if kind == "alliance" else _truce_what(request)
	var terms := SocialTerms.describe(request.get("terms"), named, false)
	if terms != "":
		what += " · " + terms
	what += " · waiting"
	if kind == "truce" and SocialTruceOffers.remaining_ms(request, session.now_ms()) >= 0.0:
		what += " · %s left" % SocialTruceOffers.left(request, session.now_ms())
	elif request.get("expiresAt") is float or request.get("expiresAt") is int:
		what += " · %s left" % SocialTerms.remaining(float(request["expiresAt"]), session.now_ms())
	var request_id := String(request.get("id", ""))
	var family := "ALLIANCE" if kind == "alliance" else "TRUCE"
	return _row(id, named, what, HudKit.MUTED, [small_button("Withdraw", false, func() -> void: session.send(family + "_CANCEL", {"requestId": request_id}))])
