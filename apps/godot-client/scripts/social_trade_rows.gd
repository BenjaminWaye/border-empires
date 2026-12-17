class_name SocialTradeRows
extends RefCounted
## The foot of a deal: how many supply agreements are in use, the resource
## trade offers between the two Houses and the agreements running between
## them (the web client's client-supply-agreement-limit.ts,
## client-resource-offer-cards.ts and client-active-resource-deals.ts).

const NEAR_LIMIT := 14

var screen: HudScreenDeal
var _armed := ""
var _armed_at := 0.0


func build(body: Control) -> void:
	var state := screen.state
	var session := screen.session
	var count := state.agreements().size()
	var full := count >= SocialTerms.MAX_AGREEMENTS
	var usage := "Supply agreements in use: %d/%d" % [count, SocialTerms.MAX_AGREEMENTS]
	if full:
		usage += " · Full: end one to make a new deal"
	elif count >= NEAR_LIMIT:
		usage += " · Nearly full"
	body.add_child(HudKit.mono(usage, HudKit.ALERT if full else (SocialKit.AMBER if count >= NEAR_LIMIT else HudKit.MUTED), 11))

	var offers: Array = state.offers.filter(func(row: Variant) -> bool:
		return row is Dictionary and (String(row.get("fromPlayerId", "")) == screen.id or String(row.get("toPlayerId", "")) == screen.id))
	if not offers.is_empty():
		screen.section(body, "Resource trade offers")
	for row: Dictionary in offers:
		var incoming := String(row.get("toPlayerId", "")) == session.self_id
		var settling := String(row.get("status", "")) == "settling"
		var offer_id := String(row.get("id", ""))
		var panel := screen.card()
		var column := HudKit.column(4)
		column.add_child(screen.name_label(("Offer received" if incoming else "Offer sent") + (" · settling payment" if settling else ""), HudKit.TEXT, 14))
		column.add_child(screen.wrapped(SocialTerms.describe(row.get("terms"), String(row.get("fromPlayerName" if incoming else "toPlayerName", "")), incoming), HudKit.MUTED, 12))
		if String(row.get("note", "")) != "":
			column.add_child(screen.wrapped("“%s”" % String(row["note"]), HudKit.TEXT, 12))
		var blocked := incoming and not settling and full
		if blocked:
			column.add_child(screen.wrapped("Can't accept: You already have %d/%d active supply agreements. End one to make room." % [SocialTerms.MAX_AGREEMENTS, SocialTerms.MAX_AGREEMENTS], HudKit.ALERT, 12))
		var buttons := SocialKit.flow()
		if incoming or settling:
			var accept := screen.small_button("Finish trade" if settling else "Accept trade", true, func() -> void: session.send("RESOURCE_TRADE_ACCEPT", {"offerId": offer_id}))
			accept.disabled = blocked
			buttons.add_child(accept)
		if incoming and not settling:
			var counter := screen.small_button("Counter", false, func() -> void:
				screen.terms = SocialTerms.swapped(row.get("terms", SocialTerms.empty()))
				screen.counters_offer = offer_id
				screen.host.refresh())
			counter.disabled = blocked
			buttons.add_child(counter)
		if not settling:
			buttons.add_child(screen.small_button("Decline" if incoming else "Withdraw", false, func() -> void: session.send("RESOURCE_TRADE_REJECT", {"offerId": offer_id})))
		column.add_child(buttons)
		panel.add_child(column)
		body.add_child(panel)

	var now := session.now_ms()
	var deals: Array = state.agreements().filter(func(row: Variant) -> bool:
		return row is Dictionary and (String(row.get("proposerId", "")) == screen.id or String(row.get("targetId", "")) == screen.id) and (row.get("expiresAt") == null or float(row["expiresAt"]) > now))
	if not deals.is_empty():
		screen.section(body, "Active agreements")
	for row: Dictionary in deals:
		var ours := String(row.get("proposerId", "")) == session.self_id
		var give: Dictionary = {"resources": row.get("proposerGives" if ours else "targetGives", {})}
		var take: Dictionary = {"resources": row.get("targetGives" if ours else "proposerGives", {})}
		var slots := SocialTerms.has_supply(give) or SocialTerms.has_supply(take)
		var head := ("Delivering" if slots else "Paying") if bool(row.get("fulfilled", true)) else "Paused — supply unavailable"
		var panel := screen.card()
		var column := HudKit.column(3)
		column.add_child(screen.name_label("%s · %s" % [head, deadline(row.get("expiresAt"), now)], HudKit.TEXT, 14))
		if slots:
			column.add_child(HudKit.mono("You supply: %s" % quantities(give), HudKit.MUTED, 11))
			column.add_child(HudKit.mono("You receive: %s" % quantities(take), HudKit.MUTED, 11))
		var pay := int(row.get("proposerCoinPerHour" if ours else "targetCoinPerHour", 0))
		var get_coin := int(row.get("targetCoinPerHour" if ours else "proposerCoinPerHour", 0))
		if pay > 0:
			column.add_child(HudKit.mono("You pay up to %d Coin/day" % (pay * 24), HudKit.MUTED, 11))
		if get_coin > 0:
			column.add_child(HudKit.mono("You receive up to %d Coin/day" % (get_coin * 24), HudKit.MUTED, 11))
		if row.get("expiresAt") == null:
			var agreement_id := String(row.get("id", ""))
			var armed := _armed == agreement_id and Time.get_ticks_msec() - _armed_at < 4000.0
			column.add_child(screen.small_button("Confirm end supply" if armed else "End supply", armed, func() -> void:
				if _armed == agreement_id and Time.get_ticks_msec() - _armed_at > 600.0 and Time.get_ticks_msec() - _armed_at < 4000.0:
					session.send("RESOURCE_TRADE_END", {"agreementId": agreement_id})
					_armed = ""
				else:
					_armed = agreement_id
					_armed_at = Time.get_ticks_msec()
				screen.host.refresh()))
		else:
			column.add_child(HudKit.mono("Binding: only war between you ends it early.", HudKit.MUTED, 10))
		panel.add_child(column)
		body.add_child(panel)


static func quantities(goods: Dictionary) -> String:
	var parts := PackedStringArray()
	for resource: String in SocialTerms.SUPPLY:
		var count := SocialTerms.supply_of(goods, resource)
		if count > 0:
			parts.append("%d %s" % [count, "FOOD" if resource == "FOOD" else SocialTerms.SUPPLY_NAMES[resource]])
	return ", ".join(parts) if not parts.is_empty() else "none"


## "3d 4h left · Ends soon" (resourceDeadlineHtml).
static func deadline(expires: Variant, now: float) -> String:
	if expires == null:
		return "Until ended"
	var minutes := maxi(1, int(ceil((float(expires) - now) / 60000.0)))
	var all_hours := minutes / 60
	var days := all_hours / 24
	var left := "%dd %dh" % [days, all_hours % 24] if days > 0 else ("%dh %dm" % [all_hours, minutes % 60] if all_hours > 0 else "%dm" % minutes)
	return "%s left%s" % [left, " · Ends soon" if minutes <= 24 * 60 else ""]
