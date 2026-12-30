class_name SocialVerdict
extends RefCounted
## What the deal screen says about the deal on the table and whether it can be
## sent: a port of tradeVerdict and giftVerdict (the web client's
## client-diplomacy-trade-view.ts and client-diplomacy-gift-view.ts), same
## order of checks and same words.


static func _out(tone: String, text: String, can_send: bool, label: String) -> Dictionary:
	return {"tone": tone, "text": text, "can_send": can_send, "label": label}


static func offer_label(kind: String, hours: int, extension: bool, fealty: String) -> String:
	if kind == "trade":
		return "a resource trade"
	if kind == "alliance":
		return "your fealty" if fealty == "SWEAR" else "your demand for fealty"
	return "a %dh truce%s" % [hours, " extension" if extension else ""]


static func own_shortfall(give: Dictionary, own: Dictionary) -> String:
	if SocialTerms.gold(give) > SocialTerms.gold(own):
		return "You only have %d coin." % SocialTerms.gold(own)
	for resource: String in SocialTerms.SUPPLY:
		if SocialTerms.supply_of(give, resource) > SocialTerms.supply_of(own, resource):
			return "You only have %d spare %s slots." % [SocialTerms.supply_of(own, resource), "FOOD" if resource == "FOOD" else SocialTerms.SUPPLY_NAMES[resource]]
	return ""


## input: name, reply (DIPLOMACY_STANCE or {}), kind ("truce"/"alliance"/
## "trade"/"gift"), hours, extension, fealty, terms, own {gold, resources},
## cooldown_ms, agreements (own count), now.
static func judge(input: Dictionary) -> Dictionary:
	var named := String(input["name"])
	var reply: Dictionary = input["reply"]
	var kind := String(input["kind"])
	var hours := int(input["hours"])
	var extension := bool(input["extension"])
	var fealty := String(input["fealty"])
	var terms: Dictionary = input["terms"]
	var own: Dictionary = input["own"]
	if kind == "gift":
		return gift(named, reply, terms, own)
	var binds := " " + SocialTerms.OBLIGATIONS if kind == "alliance" else ""
	var label := "Offer resource trade"
	if kind == "alliance":
		label = "Swear fealty" if fealty == "SWEAR" else "Demand fealty"
	elif kind == "truce":
		label = "Offer %dh extension" % hours if extension else "Offer %dh truce" % hours
	var lockout: Variant = reply.get("truceLockout")
	if kind == "truce" and lockout is Dictionary and float(lockout.get("until", 0)) > float(input["now"]):
		return _out("bad", String(lockout.get("reason", "")), false, label)
	if float(input["cooldown_ms"]) > 0.0:
		return _out("bad", "You recently made %s this kind of offer." % named, false, "Can offer again in %dm" % maxi(1, int(ceil(float(input["cooldown_ms"]) / 60000.0))))
	var has_supply := SocialTerms.any_supply(terms)
	if has_supply and int(input["agreements"]) >= SocialTerms.MAX_AGREEMENTS:
		return _out("bad", "You already have %d/%d active supply agreements. End one to make room." % [SocialTerms.MAX_AGREEMENTS, SocialTerms.MAX_AGREEMENTS], false, label)
	var short := own_shortfall(terms["give"], own)
	if short != "":
		return _out("bad", short, false, label)
	var found := bool(reply.get("found", false))
	var ai := found and bool(reply.get("ai", false))
	if has_supply and bool(reply.get("supplyAgreementsFull", false)):
		var frees := float(reply.get("supplyAgreementFreesAt", 0))
		var when := " Their next one ends in %s." % SocialTerms.remaining(frees, float(input["now"])) if frees > float(input["now"]) else " The offer will be refused unless one of theirs ends first."
		return _out("bad", "%s already has %d/%d active supply agreements and can't take on another.%s" % [named, SocialTerms.MAX_AGREEMENTS, SocialTerms.MAX_AGREEMENTS, when], true, label)
	if SocialTerms.has_recurring(terms):
		if ai and kind != "truce":
			return _out("bad", "AI Houses trade Coin per day only for a truce.", false, label)
		if kind != "truce" and not has_supply:
			return _out("neutral", "Add a resource slot to pledge Coin per day outside a truce.", false, label)
	var missing := not reply.is_empty() and not found
	var pricing: Variant = reply.get("pricing")
	if kind == "trade":
		if not has_supply:
			return _out("neutral", "Add a resource supply slot to make an independent trade offer.", false, label)
		if missing:
			return _out("bad", "No empire named %s." % named, false, label)
		if ai and pricing is Dictionary:
			var answer := SocialTerms.evaluate_trade(terms, pricing.get("aiHoldings", {}))
			if bool(answer["accepts"]):
				return _out("good", "%s would accept this resource trade." % named, true, label)
			var why := "won't take these resource terms."
			if answer["reason"] == "shortfall":
				why = "wants about %d more coin's worth. Press a good on your side to add just enough." % int(answer["shortfall"])
			elif answer["reason"] == "aiCannotPay":
				why = "doesn't have that much spare to give."
			return _out("bad", "%s would decline: %s" % [named, why], true, label)
		return _out("neutral", "Supply lasts %d days from acceptance and is binding: only war between you ends it early. %s will decide on the offer." % [SocialTerms.SUPPLY_DAYS, named], true, label)
	if missing:
		return _out("bad", "No empire named %s." % named, false, label)
	if reply.is_empty():
		return _out("neutral", "Reading %s's mood…" % named, true, label)
	if not ai:
		return _out("neutral", "%s will decide for themselves.%s" % [named, binds], true, label)
	if not (pricing is Dictionary):
		return _out("neutral", "%s can't be read right now. You can still send the offer." % named, true, label)
	var priced := SocialTerms.pricing_for(pricing, kind, extension, fealty)
	var verdict := SocialTerms.evaluate(priced, kind, hours, terms)
	var pledged := SocialTerms.coin_per_hour(terms["give"])
	var spare := int(pricing.get("requesterSpareCoinPerHour", 0))
	var tribute := _tribute(reply, priced, kind, hours)
	if pledged > spare:
		tribute += " It counts Coin per day only up to your spare income (%d/day)." % (spare * 24)
	var what := offer_label(kind, hours, extension, fealty)
	if bool(verdict["accepts"]) and bool(input.get("attacking", false)):  # the server hands over no town that is being fought over
		return _out("bad", "%s would accept, but your attack on the town has to end first." % named, true, label)
	if bool(verdict["accepts"]):
		return _out("good", "%s would accept %s on these terms.%s%s" % [named, what, tribute, binds], true, label)
	match String(verdict["reason"]):
		"refuses":
			var refusal: Variant = reply.get("truceRefusal") if kind == "truce" else reply.get("aiSwornRefusal" if fealty == "DEMAND" else "allianceRefusal")
			return _out("bad", String(refusal) if refusal != null and String(refusal) != "" else "%s won't agree to %s at any price right now." % [named, what], true, label)
		"aiWontPay":
			return _out("bad", "%s won't give anything to enter a bond of fealty." % named, true, label)
		"aiCannotPay":
			var cannot := "can pledge at most %d Coin per day." % (maxi(0, int(floor(float(pricing.get("aiSpareCoinPerHour", 0))))) * 24) if bool(verdict.get("pledge", false)) else "doesn't have that much to give."
			return _out("bad", "%s %s" % [named, cannot], true, label)
	var required_raw: Variant = SocialTerms.required_for(priced, kind, hours)
	var required := float(required_raw) if required_raw != null else 0.0
	if extension and required == 0.0:
		return _out("bad", "%s won't pay anything to extend a truce." % named, true, label)
	var affordable := maxi(0, SocialTerms.gold(own) - SocialTerms.gold(terms["give"])) >= int(verdict["shortfall"])
	var offered := SocialTerms.value_to_ai(priced, kind, hours, terms)
	var why := SocialTerms.price_why(priced.get("truceParts"), hours, priced.get("required", {}).get("truce24" if hours == 24 else "truce12")) if kind == "truce" else ""
	var text := "%s would refuse: wants about %d more coin." % [named, int(verdict["shortfall"])] if affordable else "%s wants about %d coin for this, more than you can offer." % [named, maxi(0, int(ceil(required - offered)))]
	return _out("bad", text + why + tribute, true, label)


static func _tribute(reply: Dictionary, priced: Dictionary, kind: String, hours: int) -> String:
	var attitude: Variant = reply.get("attitude")
	var view: Variant = reply.get("gift")
	if kind != "alliance" or not (attitude is Dictionary) or not (view is Dictionary):
		return ""
	var required: Variant = SocialTerms.required_for(priced, "alliance", hours)
	if required == null or float(attitude.get("score", 0)) >= SocialTerms.PLEASED:
		return ""
	var win := SocialTerms.gift_to_reach(view, float(attitude.get("score", 0)), SocialTerms.PLEASED)
	if win < 0:
		return ""
	var rest := maxi(0, int(required) - win)
	return " Its price is tribute: about %d coin to win it over%s." % [win, ", plus %d for the oath" % rest if rest > 0 else ""]


static func _next_target(score: float) -> int:
	return SocialTerms.PLEASED if score < SocialTerms.PLEASED else (SocialTerms.FRIENDLY if score < SocialTerms.FRIENDLY else -1)


## What a gift does for the AI's own oath to the player, when it won't be their liege; "" when it won't swear either.
## `more` is the coin still short of Pleased, -1 when this gift reaches it. swornOathHint in client-diplomacy-gift-view.ts.
static func _sworn_oath_hint(reply: Dictionary, view: Dictionary, score: float, more: int) -> String:
	var pricing: Variant = reply.get("pricing")
	var required: Variant = pricing.get("required") if pricing is Dictionary else null
	var price: Variant = required.get("aiSworn") if required is Dictionary else null
	if price == null:
		return ""
	# Losing a war to the player it kneels for nothing, whatever its opinion: a gift buys no oath.
	if int(price) <= 0:
		return " They would swear fealty to you already, without a gift."
	# A bigger AI asks more than its goodwill: that part is still due once it is Pleased.
	var win := SocialTerms.gift_to_reach(view, score, SocialTerms.PLEASED)
	var rest := maxi(0, int(price) - win) if win >= 0 else 0
	var oath := "enough for them to swear fealty to you%s." % (" for %d more coin" % rest if rest > 0 else "")
	return " Pleased is %s" % oath if more < 0 else " About %d more coin would make them Pleased, %s" % [more, oath]


static func gift(named: String, reply: Dictionary, terms: Dictionary, own: Dictionary) -> Dictionary:
	var label := "Offer gift"
	var fade := SocialTerms.FADE_NOTE
	var value := SocialTerms.gold(terms["give"])
	if value > SocialTerms.gold(own):
		return _out("bad", "You only have %d coin." % SocialTerms.gold(own), false, label)
	if not reply.is_empty() and not bool(reply.get("found", false)):
		return _out("bad", "No empire named %s." % named, false, label)
	if bool(reply.get("found", false)) and not bool(reply.get("ai", false)):
		return _out("bad", "Only AI empires take gifts.", false, label)
	if value <= 0:
		return _out("neutral", "Set what you give. A gift raises %s's opinion of you. %s" % [named, fade], false, label)
	var view: Variant = reply.get("gift")
	var attitude: Variant = reply.get("attitude")
	if not (view is Dictionary) or not (attitude is Dictionary):
		return _out("neutral", "%s would welcome the gift. %s" % [named, fade], not reply.is_empty(), label)
	var gain := SocialTerms.gift_gain(view, value)
	if gain <= 0:
		if int(round(float(view.get("goodwillPoints", 0)))) >= int(view.get("maxPoints", 25)):
			return _out("bad", "%s's opinion can't be raised further with gifts right now. %s" % [named, fade], false, label)
		return _out("bad", "Too small to change %s's opinion: +1 costs about %d coin." % [named, int(ceil(float(view.get("coinPerPoint", 0))))], false, label)
	var useful := SocialTerms.gift_to_cap(view)
	if value > useful:
		return _out("bad", "Only about %d coin of this would count: gifts add up to +%d opinion in all. Give %d coin or less." % [useful, int(view.get("maxPoints", 25)), useful], false, label)
	var score := float(attitude.get("score", 0))
	var after := score + gain
	var from := String(SocialTerms.ATTITUDES.get(String(attitude.get("level", "")), ""))
	var to := String(SocialTerms.ATTITUDES[SocialTerms.attitude_for(after)])
	var change := "still %s" % to if from == to else "%s → %s" % [from, to]
	var hint := ""
	var target := _next_target(after)
	var more := -1
	if score < SocialTerms.PLEASED and after >= SocialTerms.PLEASED:
		hint = " Pleased is enough for an oath of fealty."
	elif target == SocialTerms.PLEASED:
		var grown: Dictionary = view.duplicate()
		grown["goodwillPoints"] = minf(float(view.get("maxPoints", 25)), float(view.get("goodwillPoints", 0)) + value / float(view.get("coinPerPoint", 1)))
		more = SocialTerms.gift_to_reach(grown, after, target)
		if more >= 0:
			hint = " About %d more coin would make them Pleased, enough for an oath of fealty." % more
	if hint != "" and String(reply.get("allianceRefusal", "")) != "":
		# An AI that refuses only as liege may still swear to the player: say that side.
		hint = _sworn_oath_hint(reply, view, score, more)
		if hint == "":
			hint = " Gifts won't win their oath right now: %s" % String(reply["allianceRefusal"])
	return _out("good", "%s's opinion of you: +%d (%s).%s %s" % [named, gain, change, hint, fade], true, label)


## The cheapest deal the AI would take, for "Suggest deal" / "Suggest gift":
## the price in Coin (or what it would pay), or the gift to the next attitude.
static func suggest(reply: Dictionary, kind: String, hours: int, extension: bool, fealty: String, own: Dictionary, terms := {}) -> Dictionary:
	var pricing: Variant = reply.get("pricing")
	if kind == "gift":
		var attitude: Variant = reply.get("attitude")
		var view: Variant = reply.get("gift")
		if not (attitude is Dictionary) or not (view is Dictionary):
			return {}
		var target := _next_target(float(attitude.get("score", 0)))
		var coin := SocialTerms.gift_to_reach(view, float(attitude.get("score", 0)), target) if target >= 0 else -1
		return {"give": {"gold": coin}, "ask": {"gold": 0}} if coin > 0 and coin <= SocialTerms.gold(own) else {}
	if not (pricing is Dictionary):
		return {}
	if kind == "trade":
		return SocialBalance.trade(terms, own, pricing.get("aiHoldings", {}))
	return SocialBalance.treaty(SocialTerms.pricing_for(pricing, kind, extension, fealty), kind, hours, own)
