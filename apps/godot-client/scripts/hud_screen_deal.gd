class_name HudScreenDeal
extends HudScreenBase
## The deal with one House, as the web client's deal screen lays it out
## (client-hud-v2-diplomacy.ts dealSkeletonHtml, client-diplomacy-trade/*):
## the pact line, how an AI House feels and why, your treaties and goods, the
## deal on the table with the verdict, theirs, then offers and agreements.
## Sends TRUCE_REQUEST, ALLIANCE_REQUEST, RESOURCE_TRADE_REQUEST and
## DIPLOMACY_GIFT; the offer is in force only once the server says so.

const GOODS := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE", "LUXURY_BIOTA", "PRECURSOR_SALVAGE"]

var state: SocialState
var id := ""
var treaty := ""
var hours := 12
var fealty := "SWEAR"
var terms := SocialTerms.empty()
var counters := {}
var counters_offer := ""
var _open_row := ""
var _note: LineEdit
var _confirm := ""
var _sent_at := -1.0e12
var rows: SocialTradeRows


func title() -> String:
	return "Diplomacy"


func hint() -> String:
	return "Fealty and truces"


func listens() -> Array:
	return ["social", "player", "standings"]


func interval() -> float:
	return 30.0


func named() -> String:
	var text := player_name(id)
	return text if text != "" else "Empire"


func opened() -> void:
	state = SocialState.of(session)
	rows = SocialTradeRows.new()
	rows.screen = self
	id = state.focus_id
	state.on_screen = ""
	var draft := state.draft
	state.draft = {}
	treaty = String(draft.get("treaty", ""))
	hours = int(draft.get("hours", 12))
	fealty = String(draft.get("fealty", state.starting_fealty(id)))
	terms = draft["terms"] if draft.get("terms") is Dictionary else SocialTerms.empty()
	counters = draft["counters"] if draft.get("counters") is Dictionary else {}
	counters_offer = String(draft.get("countersOfferId", ""))
	_open_row = ""
	_confirm = ""
	if met():
		state.request_stance(id)
	if state.test_act == "send":
		state.test_act = ""
		state.get_tree().create_timer(4.0).timeout.connect(_send)
	# A House with unread letters opens on them, as on the web.
	if int(state.unread.get(id, 0)) > 0 and draft.is_empty():
		host.open.call_deferred("Messages")


func met() -> bool:
	return state.contact_ids().has(id)


func reply() -> Dictionary:
	return state.stances.get(id, {})


func is_ai() -> bool:
	return bool(reply().get("found", false)) and bool(reply().get("ai", false))


func own() -> Dictionary:
	var held: Variant = session.player.get("resourceTradeHoldings")
	return {"gold": int(floor(float(session.player.get("gold", 0)))), "resources": held if held is Dictionary else {}}


func kind() -> String:
	if treaty != "":
		return treaty
	var human := not reply().is_empty() and not is_ai()
	if SocialTerms.any_supply(terms) or SocialTerms.has_recurring(terms) or not SocialTerms.goods_empty(terms["ask"]) or human:
		return "trade"
	return "gift"


func extension() -> bool:
	return treaty == "truce" and not state.truce_with(id).is_empty()


func build(body: VBoxContainer) -> void:
	var view := state.stance(id)
	var nav := SocialKit.flow()
	nav.add_child(SocialKit.link("◁ All empires", func() -> void: host.open("Diplomacy")))
	var who := HudKit.label(named(), HudKit.title_font, 18, HudKit.TEXT)
	who.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	nav.add_child(who)
	var theirs := state.tiles_of(id)
	var mine := state.tiles_of(session.self_id)
	var facts := PackedStringArray()
	if not met():
		facts.append("Not met")
	elif String(view["label"]) != "Met":
		facts.append(String(view["label"]))
	if theirs >= 0:
		facts.append(SocialKit.tiles_label(theirs))
	if mine >= 0:
		facts.append("you have %s" % num(mine))
	var facts_label := HudKit.mono(" · ".join(facts), HudKit.MUTED, 12)
	facts_label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	nav.add_child(facts_label)
	if met():
		var unread := int(state.unread.get(id, 0))
		nav.add_child(small_button("Messages · %d" % unread if unread > 0 else "Messages", false, func() -> void: host.open("Messages")))
	HudScreenPlayerLinks.deal_nav(self, who, nav, id)  # the name and "Profile ▸" open their profile (S10)
	body.add_child(nav)
	if _note != null:
		_note.get_parent().visible = met() and not is_ai() and kind() != "gift" and not reply().is_empty()
		SocialKit.sync_note(_note.get_parent(), kind())
	if not met():
		var first := HudKit.label("Meet them first", HudKit.title_font, 15, HudKit.MUTED)
		first.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		body.add_child(first)
		var how := HudKit.mono("Find their land to meet them", HudKit.MUTED, 11)
		how.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		body.add_child(how)
		return
	_pact(body)
	body.add_child(HudKit.mono("DIPLOMACY", HudKit.GOLD, 10))
	body.add_child(HudKit.label(("Counter %s's offer" if not counters.is_empty() or counters_offer != "" else "Deal with %s") % named(), HudKit.title_font, 18, HudKit.TEXT))
	_header(body)
	var allied := id in state.allies()
	var wide := not host.is_phone()
	var columns: Control = HudKit.row(14) if wide else HudKit.column(8)
	var left := HudKit.column(5)
	var middle := HudKit.column(5)
	var right := HudKit.column(5)
	for side: VBoxContainer in [left, middle, right]:
		side.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		side.size_flags_stretch_ratio = 1.0
		columns.add_child(side)
	body.add_child(columns)
	section(left, "Yours")
	left.add_child(HudKit.mono("TREATIES", HudKit.MUTED, 9))
	if allied:
		left.add_child(wrapped("Already bound by fealty. Trade goods below.", HudKit.MUTED, 12))
	else:
		_treaties(left)
	left.add_child(HudKit.mono("GOODS", HudKit.MUTED, 9))
	_goods(left, "give")
	section(middle, "In this deal")
	_table(middle)
	section(right, "%s's" % named())
	right.add_child(HudKit.mono("GOODS", HudKit.MUTED, 9))
	_goods(right, "ask")
	rows.build(body)


func _pact(body: Control) -> void:
	var now := session.now_ms()
	var line := SocialKit.flow()
	if id in state.allies():
		line.add_child(HudKit.mono(state.ally_label(id).to_upper(), SocialKit.AMBER, 12))
		var breaking := 0.0
		for row: Variant in state.alliance_breaks:
			if row is Dictionary and String(row.get("otherPlayerId", "")) == id and float(row.get("endsAt", 0)) > now:
				breaking = float(row["endsAt"])
		if breaking > 0.0:
			line.add_child(HudKit.mono("Oath ends in %s" % SocialTerms.remaining(breaking, now), HudKit.MUTED, 12))
		else:
			line.add_child(_confirmed("Break Oath", "oath", "Break your oath with %s?" % named(), "Breaking takes 24 hours.", func() -> void: session.send("ALLIANCE_BREAK", {"targetPlayerId": id})))
	else:
		var truce := state.truce_with(id)
		if truce.is_empty():
			return
		if String(truce.get("origin", "")) == "court":
			line.add_child(HudKit.mono("COURT ARMISTICE · BINDING", SocialKit.AMBER, 12))
		else:
			var soon := SocialTerms.ending_soon(truce, now)
			var left := SocialTerms.remaining(float(truce.get("endsAt", 0)), now)
			line.add_child(HudKit.mono(("TRUCE ENDS IN %s" % left) if soon else ("TRUCE · %s LEFT" % left.to_upper()), SocialKit.RED if soon else SocialKit.AMBER, 12))
			line.add_child(_confirmed("Break Truce", "truce", "Break truce with %s?" % named(), "Breaking a truce locks you out of new truces for 24h", func() -> void: session.send("TRUCE_BREAK", {"targetPlayerId": id})))
		body.add_child(line)
		body.add_child(wrapped(SocialTruceOffers.cap_note(truce, now), HudKit.MUTED, 12))
		return
	body.add_child(line)


## A button that asks once more before it acts (the web's confirm sheet).
func _confirmed(label: String, key: String, question: String, detail: String, act: Callable) -> Control:
	if _confirm != key:
		var first := small_button(label, false, func() -> void:
			_confirm = key
			host.refresh())
		first.tooltip_text = detail
		return first
	var box := SocialKit.flow()
	box.add_child(wrapped("%s %s" % [question, detail], HudKit.TEXT, 12))
	box.add_child(small_button(label, true, func() -> void:
		_confirm = ""
		act.call()
		host.refresh()))
	box.add_child(small_button("Cancel", false, func() -> void:
		_confirm = ""
		host.refresh()))
	return box


func _header(body: Control) -> void:
	var stance := reply()
	if not is_ai():
		return
	if stance.get("stance") is Dictionary:
		var attitude: Variant = stance.get("attitude")
		var parts := PackedStringArray()
		if attitude is Dictionary:
			var war: Dictionary = as_dict(stance.get("war"))
			var mood := String(SocialTerms.ATTITUDES.get(String(attitude.get("level", "")), ""))
			if bool(war.get("atWar", false)):
				mood += " · At war" + (" (they're winning)" if bool(war.get("aiWinning", false)) else (" (they're losing)" if bool(war.get("aiLosing", false)) else ""))
			parts.append(mood)
		if String(stance["stance"].get("reason", "")) != "":
			parts.append(String(stance["stance"]["reason"]))
		body.add_child(wrapped("Right now: " + ". ".join(parts), HudKit.TEXT, 13))
	if stance.get("temperament") is Dictionary:
		body.add_child(wrapped("By nature: %s · %s" % [stance["temperament"].get("label", ""), stance["temperament"].get("traits", "")], HudKit.MUTED, 13))
	for modifier: Variant in as_array(as_dict(stance.get("attitude")).get("modifiers")):
		if modifier is Dictionary:
			var value := int(modifier.get("value", 0))
			var line := HudKit.row(8)
			line.add_child(figure(("+" if value > 0 else "") + str(value), GOOD if value >= 0 else HudKit.ALERT, 11, 30))
			line.add_child(HudKit.mono(String(modifier.get("label", "")), HudKit.MUTED, 11))
			body.add_child(line)
	var war := as_dict(stance.get("war"))
	if bool(war.get("atWar", false)) and war.has("tilesTakenFromAi") and war.has("tilesTakenByAi"):
		var took := int(war["tilesTakenFromAi"])
		var lost := int(war["tilesTakenByAi"])
		body.add_child(HudKit.mono("War tally · as %s weighs it, recent captures count most" % named(), HudKit.MUTED, 10))
		body.add_child(HudKit.mono("%d %s you took from %s" % [took, "tile" if took == 1 else "tiles", named()], HudKit.TEXT, 11))
		body.add_child(HudKit.mono("%d %s %s took from you" % [lost, "tile" if lost == 1 else "tiles", named()], HudKit.TEXT, 11))


func _pick(next_treaty: String, next_hours := 12, next_fealty := "") -> void:
	treaty = next_treaty
	hours = next_hours
	if next_fealty != "":
		fealty = next_fealty
	host.refresh()


func _treaties(box: Control) -> void:
	var flow := HudKit.column(6)
	var truce := state.truce_with(id)
	var now := session.now_ms()
	var notes := ""
	for length: int in [12, 24]:
		var chosen := treaty == "truce" and hours == length
		var button := small_button(("Extend %dh" if not truce.is_empty() else "Truce %dh") % length, chosen, _pick.bind("truce", length))
		if not truce.is_empty() and not SocialTerms.extension_fits(truce, length, now):
			button.disabled = true
			notes = "Only 12h fits." if length == 24 and SocialTerms.extension_fits(truce, 12, now) else "Can't extend."
		flow.add_child(button)
	flow.add_child(small_button("Swear fealty", treaty == "alliance" and fealty == "SWEAR", _pick.bind("alliance", 12, "SWEAR")))
	flow.add_child(small_button("Demand fealty", treaty == "alliance" and fealty == "DEMAND", _pick.bind("alliance", 12, "DEMAND")))
	box.add_child(flow)
	if notes != "":
		box.add_child(HudKit.mono(notes, HudKit.MUTED, 10))
	if state.sworn_elsewhere(id):
		box.add_child(wrapped(SocialFealty.SWORN_ELSEWHERE, HudKit.MUTED, 12))


## What a side can put in: [key, label, limit, shown value, unit scale].
func _limit(side: String, key: String) -> int:
	var mine := own()
	var theirs: Dictionary = as_dict(as_dict(reply().get("pricing")).get("aiHoldings")) if is_ai() else as_dict(reply().get("holdings"))
	var known := not theirs.is_empty()
	if key == "gold":
		return int(mine["gold"]) if side == "give" else (SocialTerms.gold(theirs) if known else 100)
	if key == "coinPerHour":
		var spare := int(floor(float(as_dict(reply().get("pricing")).get("requesterSpareCoinPerHour" if side == "give" else "aiSpareCoinPerHour", 100)))) if is_ai() else 100
		return maxi(0, spare)
	return mini(SocialTerms.MAX_SLOTS, SocialTerms.supply_of(mine, key) if side == "give" else (SocialTerms.supply_of(theirs, key) if known else 10))


func _amount(side: String, key: String) -> int:
	var goods: Dictionary = terms[side]
	if key == "gold":
		return SocialTerms.gold(goods)
	if key == "coinPerHour":
		return SocialTerms.coin_per_hour(goods)
	return SocialTerms.supply_of(goods, key)


func _put(side: String, key: String, value: int) -> void:
	var goods: Dictionary = terms[side]
	value = maxi(0, value)
	if key == "gold" or key == "coinPerHour":
		goods[key] = value
	else:
		var resources: Dictionary = goods.get("resources", {})
		resources[key] = value
		goods["resources"] = resources
	host.refresh()


func _goods(box: Control, side: String) -> void:
	_good_row(box, side, "gold", "Coin", 1)
	if not is_ai() or treaty == "truce":
		_good_row(box, side, "coinPerHour", "Coin per day", 24)
	box.add_child(HudKit.mono("Resource supply slots · 7 days from acceptance", HudKit.MUTED, 10))
	for resource: String in GOODS:
		_good_row(box, side, resource, SocialTerms.SUPPLY_NAMES[resource], 1)
	SocialTownRows.section(self, box, side)


func _good_row(box: Control, side: String, key: String, label: String, scale: int) -> void:
	var limit := _limit(side, key)
	var amount := _amount(side, key)
	var row_key := side + "." + key
	var panel := card(func() -> void:
		_open_row = "" if _open_row == row_key else row_key
		host.refresh(), amount > 0)
	var column := HudKit.column(4)
	var line := HudKit.row(8)
	var names := HudKit.column(0)
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	names.mouse_filter = Control.MOUSE_FILTER_IGNORE
	names.add_child(name_label(label, HudKit.TEXT, 13))
	var stock := ("%s spare" % num(limit * scale)) if key in GOODS else ("%s %s" % ["You have" if side == "give" else "Has", num(limit * scale)])
	names.add_child(HudKit.mono(stock, HudKit.MUTED, 10))
	line.add_child(names)
	if amount > 0:
		line.add_child(figure(num(amount * scale), HudKit.GOLD))
	column.add_child(line)
	if _open_row == row_key:
		var edit := HudKit.row(6)
		var shown := figure(num(amount * scale), HudKit.GOLD, 12, 52)
		var slider := HSlider.new()
		slider.min_value = 0
		slider.max_value = maxi(limit, amount)
		slider.step = 1
		slider.value = amount
		slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		slider.custom_minimum_size = Vector2(60, 34)
		slider.focus_mode = Control.FOCUS_NONE
		slider.editable = limit > 0 or amount > 0
		slider.value_changed.connect(func(value: float) -> void:
			shown.text = num(value * scale)
			_put(side, key, int(value)))
		edit.add_child(small_button("−", false, _put.bind(side, key, amount - 1)))
		edit.add_child(slider)
		edit.add_child(small_button("+", false, _put.bind(side, key, mini(amount + 1, maxi(limit, amount)))))
		edit.add_child(shown)
		column.add_child(edit)
	panel.add_child(column)
	box.add_child(panel)


func _item(box: Control, text: String, drop: Callable) -> void:
	var line := HudKit.row(6)
	var label := wrapped(text, HudKit.TEXT, 13)
	line.add_child(label)
	line.add_child(small_button("✕", false, drop))
	box.add_child(line)


func _side_items(box: Control, side: String, heading: String) -> void:
	var goods: Dictionary = terms[side]
	if SocialTerms.goods_empty(goods):
		return
	box.add_child(HudKit.mono(heading.to_upper(), HudKit.MUTED, 9))
	if SocialTerms.gold(goods) > 0:
		_item(box, "%s Coin" % num(SocialTerms.gold(goods)), _put.bind(side, "gold", 0))
	if SocialTerms.coin_per_hour(goods) > 0:
		var term := SocialTerms.coin_hours(kind(), hours, terms)
		_item(box, "%s Coin per day · up to %s Coin over %dh" % [num(SocialTerms.coin_per_hour(goods) * 24), num(SocialTerms.coin_per_hour(goods) * term), int(term)], _put.bind(side, "coinPerHour", 0))
	for resource: String in GOODS:
		var count := SocialTerms.supply_of(goods, resource)
		if count > 0:
			_item(box, "%d %s supply %s" % [count, SocialTerms.SUPPLY_NAMES[resource], "slot" if count == 1 else "slots"], _put.bind(side, resource, 0))
	SocialTownRows.items(self, box, side)


func _table(box: Control) -> void:
	var deal := kind()
	if treaty != "":
		var label := ("Extend truce · %dh" if extension() else "Truce · %dh") % hours if treaty == "truce" else ("Swear fealty" if fealty == "SWEAR" else "Demand fealty")
		_item(box, label, _pick.bind(""))
	_side_items(box, "give", "Your gift" if deal == "gift" else "You give")
	_side_items(box, "ask", "%s gives" % named())
	if treaty == "" and SocialTerms.is_empty(terms):
		empty(box, "Nothing in the deal yet.")
	if SocialTerms.any_supply(terms):
		box.add_child(wrapped("Supply lasts 7 days from acceptance and is binding: only war between you ends it early. Upfront Coin is paid when accepted.", HudKit.MUTED, 12))
	var cooldown := 0.0
	for row: Variant in state.cooldowns:
		if row is Dictionary and String(row.get("targetPlayerId", "")) == id and String(row.get("kind", "")) == deal:
			cooldown = maxf(0.0, float(row.get("until", 0)) - session.now_ms())
	var verdict := SocialVerdict.judge({"name": named(), "reply": reply(), "kind": deal, "hours": hours, "extension": extension(), "fealty": fealty, "terms": terms,
		"own": own(), "cooldown_ms": cooldown, "agreements": state.agreements().size(), "now": session.now_ms(),
		"attacking": SocialTerms.towns(terms["ask"]).any(func(town: Dictionary) -> bool: return TileAttackEnRoute.under_way(session, game.orders, game.orders.state.index_of(town)))})
	var nothing := treaty == "" and SocialTerms.is_empty(terms)
	if nothing:
		verdict = {"tone": "neutral", "text": "Pick a truce, Swear fealty or Demand fealty, or add goods from either side.", "can_send": false, "label": "Send offer"}
	var waiting := session.now_ms() - _sent_at < 45000.0 and deal == "gift"
	if waiting and float(state.gift_result.get("at", 0)) < _sent_at:
		verdict = {"tone": "neutral", "text": "Offering %s your gift…" % named(), "can_send": false, "label": "Offer gift"}
	elif float(state.gift_result.get("at", 0)) >= _sent_at and _sent_at > 0.0 and nothing:
		verdict["text"] = String(state.gift_result.get("message", ""))
		verdict["tone"] = "good" if bool(state.gift_result.get("ok", false)) else "bad"
	elif float(state.last_error.get("at", 0)) >= _sent_at and _sent_at > 0.0 and session.now_ms() - float(state.last_error.get("at", 0)) < 20000.0:
		verdict["text"] = String(state.last_error.get("message", ""))
		verdict["tone"] = "bad"
	var tint: Color = {"good": GOOD, "bad": HudKit.ALERT}.get(String(verdict["tone"]), HudKit.MUTED)
	box.add_child(wrapped(String(verdict["text"]), tint, 13))
	if is_ai():
		box.add_child(small_button("Suggest gift" if deal == "gift" else "Suggest deal", false, func() -> void:
			var offer := SocialVerdict.suggest(reply(), deal, hours, extension(), fealty, own(), terms)
			if not offer.is_empty():
				terms = offer
			host.refresh()))
	var buttons := HudKit.row(6)
	var send := HudKit.button(String(verdict["label"]), true)
	send.disabled = not bool(verdict["can_send"])
	send.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	send.pressed.connect(_send)
	buttons.add_child(send)
	var cancel := HudKit.button("Cancel", false)
	cancel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cancel.pressed.connect(func() -> void: host.open("Diplomacy"))
	buttons.add_child(cancel)
	box.add_child(buttons)


func build_footer(footer: VBoxContainer) -> void:
	var row := SocialKit.note_row()
	_note = row.get_node("Edit")
	footer.add_child(row)


func _send() -> void:
	var deal := kind()
	var fields := {"targetPlayerName": named(), "targetPlayerId": id}
	var text := _note.text.strip_edges() if _note != null and _note.get_parent().visible else ""
	if text != "" and deal != "gift":
		fields["note"] = text
	_sent_at = session.now_ms()
	match deal:
		"gift":
			fields["gift"] = {"gold": SocialTerms.gold(terms["give"])}
			session.send("DIPLOMACY_GIFT", fields)
		"trade":
			fields["terms"] = SocialTerms.wire(terms)
			if counters_offer != "":
				fields["countersOfferId"] = counters_offer
			session.send("RESOURCE_TRADE_REQUEST", fields)
		_:
			if not SocialTerms.is_empty(terms):
				fields["terms"] = SocialTerms.wire(terms)
			if not counters.is_empty():
				fields["counters"] = counters
			if deal == "truce":
				fields["durationHours"] = hours
				session.send("TRUCE_REQUEST", fields)
			else:
				fields["fealtyStanding"] = fealty
				session.send("ALLIANCE_REQUEST", fields)
			# A treaty that answers a resource offer withdraws that offer.
			if counters_offer != "":
				session.send("RESOURCE_TRADE_REJECT", {"offerId": counters_offer})
	treaty = ""
	terms = SocialTerms.empty()
	counters = {}
	counters_offer = ""
	if _note != null:
		_note.text = ""
	state.request_stance(id)
	host.refresh()
