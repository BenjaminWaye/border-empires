class_name SocialNotices
extends RefCounted
## The lines the web client puts in its feed for diplomacy, trade, gift and
## return messages (client-diplomacy-notifications/*, client-fealty.ts,
## client-truce-ending.ts, client-welcome-back.ts), written to the chronicle
## in the same words. The server's own `announcement` text is shown as sent.


static func attach(state: SocialState) -> void:
	var told := {}
	state.session.raw.connect(func(type: String, body: Dictionary) -> void:
		var line := text_for(state, type, body)
		if line != "":
			state.session._note(line, "combat" if type == "ATTACK_ALERT" else "alliance", _tile(state, type, body))
		if type == "TRUCE_UPDATE" or type == "INIT":
			# The session applies a message after announcing it, so its list is still the old one here.
			# A break has its own line; a truce fealty replaced is no ending.
			if type == "TRUCE_UPDATE" and body.get("activeTruces") is Array and not line.contains(" broke the truce with "):
				for ended: Dictionary in SocialTruceOffers.ended(HudScreenBase.as_array(state.session.social.get("activeTruces")), body["activeTruces"], state.allies()):
					state.session._note("Truce with %s ended." % _name(state, ended.get("otherPlayerId"), ended.get("otherPlayerName")), "alliance", -1)
			_endings(state, told))


static func _tile(state: SocialState, type: String, body: Dictionary) -> int:
	if type == "ATTACK_ALERT" and state.session.world != null and body.has("x") and body.has("y"):
		return state.session.world.index_of(int(body["x"]), int(body["y"]))
	return -1


static func _name(state: SocialState, id: Variant, fallback: Variant) -> String:
	var named := state.session.name_of(String(id)) if id != null else ""
	return named if named != "" and named != String(id) else (String(fallback) if fallback != null else "Empire")


static func text_for(state: SocialState, type: String, body: Dictionary) -> String:
	var me := state.session.self_id
	var request: Dictionary = body.get("request", {}) if body.get("request") is Dictionary else {}
	match type:
		"TRUCE_REQUESTED":
			if state.envoy_accepted("truce", request):
				return "Truce answer sent to %s." % String(body.get("targetName", "Empire"))
			return "Truce offered to %s." % String(body.get("targetName", "Empire"))
		"TRUCE_REQUEST_INCOMING":
			var from := _name(state, request.get("fromPlayerId"), body.get("fromName"))
			var terms := SocialTerms.describe(request.get("terms"), from, true)
			if bool(request.get("extendsTruce", false)):
				return "%s offered to extend your truce by %dh%s." % [from, int(request.get("durationHours", 12)), " · " + terms if terms != "" else ""]
			return "%s offered a truce · %s left%s." % [from, SocialTruceOffers.left(request, state.session.now_ms()), " · " + terms if terms != "" else ""]
		"ALLIANCE_REQUESTED":
			var target := String(body.get("targetName", ""))
			if state.envoy_accepted("fealty", request):
				return "Oath sent to %s." % (target if target != "" else "them")
			var standing := SocialFealty.standing(request.get("fealty"), me, String(request.get("toPlayerId", "")))
			var said := SocialFealty.sent_label(standing)
			return "%s." % said if target == "" else "%s %s %s." % [said, "of" if standing == "DEMAND" else "to", target]
		"ALLIANCE_REQUEST_INCOMING":
			var from := _name(state, request.get("fromPlayerId"), body.get("fromName"))
			var terms := SocialTerms.describe(request.get("terms"), from, true)
			var what := SocialFealty.incoming_headline(SocialFealty.standing(request.get("fealty"), me, String(request.get("fromPlayerId", ""))))
			return "%s %s%s." % [from, what, " · " + terms if terms != "" else ""]
		"ALLIANCE_BREAK_INCOMING":
			return "%s started a 24h notice to break your oath of fealty." % String(body.get("fromName", "Empire"))
		"ALLIANCE_UPDATE", "TRUCE_UPDATE":
			return String(body["announcement"]) if body.get("announcement") is String else ""
		"DIPLOMACY_GIFT_RESULT":
			return String(body.get("message", ""))
		"RESOURCE_TRADE_ACCEPTED":
			if String(body.get("fromPlayerId", "")) == me:
				return "%s accepted your trade" % String(body.get("toPlayerName", "Empire"))
			return "Trade with %s agreed" % String(body.get("fromPlayerName", "Empire"))
		"ATTACK_ALERT":
			if not body.has("x"):
				return "Under attack: %s is striking." % String(body.get("attackerName", "An enemy"))
			return "Under attack: %s is striking (%d, %d) from (%d, %d)." % [String(body.get("attackerName", "An enemy")), int(body["x"]), int(body["y"]), int(body.get("fromX", 0)), int(body.get("fromY", 0))]
		"WELCOME_BACK":
			var hours := float(body.get("elapsedMs", 0)) / 3600000.0
			var away := "%dh" % int(round(hours)) if hours >= 1.0 else "%dm" % maxi(1, int(round(hours * 60.0)))
			var parts := PackedStringArray()
			if float(body.get("goldEarned", 0)) > 0.0:
				parts.append("+%s coin" % HudScreenBase.num(float(body["goldEarned"])))
			if float(body.get("manpowerRefilled", 0)) > 0.0:
				parts.append("+%s manpower" % HudScreenBase.num(float(body["manpowerRefilled"])))
			if float(body.get("flagsDrawn", 0)) > 0.0:
				parts.append("%s manpower to flags" % HudScreenBase.num(float(body["flagsDrawn"])))
			if parts.is_empty():
				return ""
			return "Away %s: %s.%s" % [away, " · ".join(parts), " Coin stopped after 24h away." if bool(body.get("incomeCapped", false)) else ""]
	return ""


## "Truce with X ends in 1h 40m.", once per truce, in its last two hours.
static func _endings(state: SocialState, told: Dictionary) -> void:
	var now := state.session.now_ms()
	for truce: Variant in state.session.social.get("activeTruces", []):
		if not (truce is Dictionary) or not SocialTerms.ending_soon(truce, now):
			continue
		var key := "%s:%s" % [truce.get("otherPlayerId", ""), truce.get("endsAt", 0)]
		if told.has(key):
			continue
		told[key] = true
		var line := "Truce with %s ends in %s." % [_name(state, truce.get("otherPlayerId"), truce.get("otherPlayerName")), SocialTerms.remaining(float(truce.get("endsAt", 0)), now)]
		state.session._note(line if SocialTerms.extension_fits(truce, 12, now) else line + " It can't be extended further.", "alliance", -1)
