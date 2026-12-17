class_name HudPanelEconomyTrade
extends RefCounted
## The Economy panel's "Trade commitments" (client-economy-commitments.ts):
## every live supply deal the player is in, what flows each way, when it ends
## and a Review trade button that opens that House's deal screen.

const UPKEEP := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]
const TRADABLE := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE", "LUXURY_BIOTA", "PRECURSOR_SALVAGE"]
const LABELS := {"FOOD": "FOOD", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite", "LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}


static func build(panel: HudPanelDock, column: VBoxContainer) -> void:
	var session := panel.session
	var me := session.self_id
	var now := session.now_ms()
	var deals: Variant = session.player.get("resourceTradeAgreements")
	if me == "" or not (deals is Array):
		return
	var live: Array = []
	for deal: Variant in deals:
		if not (deal is Dictionary) or not (String(deal.get("proposerId", "")) == me or String(deal.get("targetId", "")) == me):
			continue
		if deal.get("expiresAt") == null or float(deal["expiresAt"]) > now:
			live.append(deal)
	if live.is_empty():
		return
	var section := HudKit.column(12)
	var heading := HudKit.label("Trade commitments", HudKit.title_font, 19, HudKit.TEXT)
	section.add_child(heading)
	for deal: Dictionary in live:
		section.add_child(_deal(panel, deal, live, now))
	column.add_child(section)


static func _deal(panel: HudPanelDock, deal: Dictionary, live: Array, now: float) -> Control:
	var session := panel.session
	var me := session.self_id
	var proposer := String(deal.get("proposerId", "")) == me
	var partner := String(deal.get("targetId", "")) if proposer else String(deal.get("proposerId", ""))
	var imports := HudScreenBase.as_dict(deal.get("targetGives") if proposer else deal.get("proposerGives"))
	var exports := HudScreenBase.as_dict(deal.get("proposerGives") if proposer else deal.get("targetGives"))
	var expires: Variant = deal.get("expiresAt")
	var fulfilled := bool(deal.get("fulfilled", false))
	var box := HudKit.column(10)
	var pad := MarginContainer.new()
	for side: String in ["left", "right"]:
		pad.add_theme_constant_override("margin_" + side, 12)
	pad.add_theme_constant_override("margin_top", 10)
	pad.add_theme_constant_override("margin_bottom", 10)
	pad.add_child(box)
	var line := "[b]%s[/b] · %s%s" % [_escape(panel.player_name(partner)), _deadline(expires, now), "" if fulfilled else " · Paused"]
	box.add_child(panel.rich(line, HudKit.TEXT, 15))
	var items := PackedStringArray()
	for resource: String in TRADABLE:
		var received := int(imports.get(resource, 0))
		var supplied := int(exports.get(resource, 0))
		var unit := "slot" if resource in UPKEEP else "site"
		var flows := PackedStringArray()
		if received != 0:
			flows.append("+%d %s %s%s" % [received, LABELS[resource], unit, "" if received == 1 else "s"])
		if supplied != 0:
			flows.append("−%d %s %s%s" % [supplied, LABELS[resource], unit, "" if supplied == 1 else "s"])
		if flows.is_empty():
			continue
		var text := " · ".join(flows)
		if fulfilled and expires != null and received > supplied and resource in UPKEEP:
			var short := _shortfall(session, resource, live, me, float(expires))
			if short > 0:
				text += " [b]%d slot%s short when this deal ends[/b]" % [short, "" if short == 1 else "s"]
		items.append(text)
	var incoming := int(deal.get("targetCoinPerHour" if proposer else "proposerCoinPerHour", 0))
	var outgoing := int(deal.get("proposerCoinPerHour" if proposer else "targetCoinPerHour", 0))
	if incoming != 0:
		items.append("Up to +%d Coin/day" % (incoming * 24))
	if outgoing != 0:
		items.append("Up to −%d Coin/day" % (outgoing * 24))
	for item in items:
		var bullet := MarginContainer.new()
		bullet.add_theme_constant_override("margin_left", 24)
		bullet.add_child(panel.rich("•  " + item, HudKit.TEXT, 15))
		box.add_child(bullet)
	if expires != null:
		box.add_child(panel.text("Ends %s" % _local_time(float(expires)), HudKit.TEXT, 15))
	var review := HudPanelDock.panel_button("Review trade", _review.bind(panel, partner), panel.host.is_phone(), 13)
	review.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	box.add_child(review)
	return pad


## resourceDeadlineHtml: "6d 23h left", " · Ends soon" inside a day.
static func _deadline(expires: Variant, now: float) -> String:
	if expires == null:
		return "Until ended"
	var minutes := maxi(1, int(ceil((float(expires) - now) / 60000.0)))
	var hours := minutes / 60
	var days := hours / 24
	var left := "%dd %dh" % [days, hours % 24] if days > 0 else ("%dh %dm" % [hours, minutes % 60] if hours > 0 else "%dm" % minutes)
	return "%s left%s" % [left, " · Ends soon" if minutes <= 24 * 60 else ""]


## Date.toLocaleString in the player's zone: "24/12/2026, 08:58:02".
static func _local_time(ms: float) -> String:
	var bias := int(Time.get_time_zone_from_system().get("bias", 0))
	var at := Time.get_datetime_dict_from_unix_time(int(ms / 1000.0) + bias * 60)
	return "%02d/%02d/%04d, %02d:%02d:%02d" % [at["day"], at["month"], at["year"], at["hour"], at["minute"], at["second"]]


static func _shortfall(session: LiveSession, resource: String, deals: Array, me: String, at: float) -> int:
	var lost := 0
	for deal: Dictionary in deals:
		if not bool(deal.get("fulfilled", false)) or deal.get("expiresAt") == null or float(deal["expiresAt"]) > at:
			continue
		var net := int(HudScreenBase.as_dict(deal.get("proposerGives")).get(resource, 0)) - int(HudScreenBase.as_dict(deal.get("targetGives")).get(resource, 0))
		lost += net if String(deal.get("targetId", "")) == me else -net
	var totals := HudPanelEconomyData.slot_totals(session.player)
	return maxi(0, int(totals["demand"][resource]) - int(totals["supply"][resource]) + lost)


static func _review(panel: HudPanelDock, partner: String) -> void:
	var state := SocialState.of(panel.session)
	state.focus_id = partner
	state.draft = {"treaty": "", "hours": 12}
	panel.host.open("Deal")


static func _escape(value: String) -> String:
	return value.replace("[", "[lb]")
