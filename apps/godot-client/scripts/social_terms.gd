class_name SocialTerms
extends RefCounted
## Deal terms as the server takes them, the wording the web client uses for
## them, and the shared arithmetic an AI House prices an offer with
## (packages/shared diplomacy-terms.ts, diplomacy-gift.ts, truce-extension.ts
## and the web client's client-diplomacy-trade-view.ts), so the preview here
## says what the gateway will decide.

const SUPPLY := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE", "LUXURY_BIOTA"]
const SUPPLY_NAMES := {"FOOD": "Food", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite", "LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}
const SUPPLY_VALUE_PER_DAY := {"FOOD": 4, "TITANIUM": 4, "CRYSTAL": 6, "UMBRITE": 4, "LUXURY_BIOTA": 10, "PRECURSOR_SALVAGE": 0}
const SUPPLY_DAYS := 7
const MAX_AGREEMENTS := 16
const MAX_SLOTS := 10000
const LONG_TRUCE_MULTIPLIER := 1.5
const RECURRING_SHARE := 0.5
const TRUCE_MAX_LIFETIME_MS := 48.0 * 3600000.0
const ENDING_SOON_MS := 2.0 * 3600000.0
const PLEASED := 10
const FRIENDLY := 25
const ATTITUDES := {"FURIOUS": "Furious", "ANNOYED": "Annoyed", "CAUTIOUS": "Cautious", "PLEASED": "Pleased", "FRIENDLY": "Friendly"}
const FADE_NOTE := "Gifts count for up to +25 in all and lose half their effect each day."
const OBLIGATIONS := "A liege and its sworn House can't attack each other. Their land counts as one realm toward Diplomatic Dominance, won by its top liege. Breaking the oath takes 24 hours' notice."
const BASE_REASON := {"peace": "base", "attackedLately": "since you attacked them lately", "atWar": "at war", "aiWinning": "they're winning"}


static func empty() -> Dictionary:
	return {"give": {"gold": 0}, "ask": {"gold": 0}}


static func supply_of(goods: Variant, resource: String) -> int:
	if goods is Dictionary and goods.get("resources") is Dictionary:
		return int(goods["resources"].get(resource, 0))
	return 0


static func has_supply(goods: Variant) -> bool:
	for resource: String in SUPPLY:
		if supply_of(goods, resource) > 0:
			return true
	return false


static func coin_per_hour(goods: Variant) -> int:
	return int(goods.get("coinPerHour", 0)) if goods is Dictionary else 0


static func gold(goods: Variant) -> int:
	return int(goods.get("gold", 0)) if goods is Dictionary else 0


static func towns(goods: Variant) -> Array:
	return goods["towns"] if goods is Dictionary and goods.get("towns") is Array else []


static func goods_empty(goods: Variant) -> bool:
	return gold(goods) == 0 and coin_per_hour(goods) == 0 and not has_supply(goods) and towns(goods).is_empty()


static func is_empty(terms: Variant) -> bool:
	return not (terms is Dictionary) or (goods_empty(terms.get("give")) and goods_empty(terms.get("ask")))


static func has_recurring(terms: Dictionary) -> bool:
	return coin_per_hour(terms.get("give")) > 0 or coin_per_hour(terms.get("ask")) > 0


static func any_supply(terms: Dictionary) -> bool:
	return has_supply(terms.get("give")) or has_supply(terms.get("ask"))


## The terms with nothing but what was set, as the schemas expect.
static func wire(terms: Dictionary) -> Dictionary:
	var out := {}
	for side: String in ["give", "ask"]:
		var goods: Dictionary = terms.get(side, {})
		var clean := {"gold": gold(goods)}
		var resources := {}
		for resource: String in SUPPLY:
			if supply_of(goods, resource) > 0:
				resources[resource] = supply_of(goods, resource)
		if not resources.is_empty():
			clean["resources"] = resources
		if coin_per_hour(goods) > 0:
			clean["coinPerHour"] = coin_per_hour(goods)
		if not towns(goods).is_empty():
			clean["towns"] = towns(goods)
		out[side] = clean
	return out


static func swapped(terms: Dictionary) -> Dictionary:
	var copy := wire(terms)
	return {"give": copy["ask"], "ask": copy["give"]}


static func _goods_label(goods: Variant, lump: bool) -> String:
	var parts := PackedStringArray()
	if gold(goods) > 0:
		parts.append("%d coin%s" % [gold(goods), " lump sum" if lump else ""])
	if coin_per_hour(goods) > 0:
		parts.append("up to %d coin/hour from income" % coin_per_hour(goods))
	for resource: String in SUPPLY:
		var count := supply_of(goods, resource)
		if count > 0:
			parts.append("%d %s supply %s" % [count, "FOOD" if resource == "FOOD" else SUPPLY_NAMES[resource], "slot" if count == 1 else "slots"])
	var back := towns(goods).size()
	if back > 0:
		parts.append("%d town%s returned" % [back, "" if back == 1 else "s"])
	return " and ".join(parts)


## describeDiplomacyTermsForRecipient / ...ForProposer.
static func describe(terms: Variant, other_name: String, for_recipient: bool) -> String:
	if is_empty(terms):
		return ""
	var lump: bool = has_recurring(terms) or any_supply(terms)
	var give := _goods_label(terms.get("give"), lump)
	var ask := _goods_label(terms.get("ask"), lump)
	var parts := PackedStringArray()
	if for_recipient:
		if give != "":
			parts.append("%s pays %s" % [other_name, give])
		if ask != "":
			parts.append("you pay %s" % ask)
	else:
		if give != "":
			parts.append("you pay %s" % give)
		if ask != "":
			parts.append("%s pays %s" % [other_name, ask])
	var text := "; ".join(parts)
	return "%s. Supply lasts %d days from acceptance." % [text, SUPPLY_DAYS] if any_supply(terms) else text


## socialRemainingLabel: "40m", "5h", "5h 20m".
static func remaining(until_ms: float, now_ms: float) -> String:
	var minutes := maxi(1, int(ceil(maxf(0.0, until_ms - now_ms) / 60000.0)))
	if minutes < 60:
		return "%dm" % minutes
	return "%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60]


static func ending_soon(truce: Dictionary, now_ms: float) -> bool:
	var ends := float(truce.get("endsAt", 0))
	return ends > now_ms and ends - now_ms <= ENDING_SOON_MS


static func extension_fits(truce: Dictionary, hours: int, now_ms: float) -> bool:
	return maxf(float(truce.get("endsAt", 0)), now_ms) + hours * 3600000.0 <= float(truce.get("startedAt", 0)) + TRUCE_MAX_LIFETIME_MS


## "Accept 22h truce" for a 24h offer sent 2h ago; "Accept" for an extension.
static func accept_truce_label(request: Dictionary, now_ms: float) -> String:
	if bool(request.get("extendsTruce", false)):
		return "Accept"
	var left := float(request.get("createdAt", 0)) + float(request.get("durationHours", 12)) * 3600000.0 - now_ms
	var minutes := maxi(1, int(ceil(left / 60000.0)))
	return "Accept %s truce" % ("%dm" % minutes if minutes < 60 else "%dh" % int(round(left / 3600000.0)))


# ---- AI pricing ------------------------------------------------------------

static func supply_value(goods: Variant, hours: float) -> float:
	var sum := 0.0
	for resource: String in SUPPLY:
		sum += supply_of(goods, resource) * float(SUPPLY_VALUE_PER_DAY[resource])
	return sum * hours / 24.0


static func coin_hours(kind: String, hours: int, terms: Dictionary) -> float:
	if any_supply(terms):
		return SUPPLY_DAYS * 24.0
	return float(hours) if kind == "truce" else 0.0


## The pricing an offer is judged by: extensions never pay the player, and a
## demanded oath uses the AI's price for swearing.
static func pricing_for(pricing: Dictionary, kind: String, extension: bool, fealty: String) -> Dictionary:
	var out := pricing.duplicate(true)
	var required: Dictionary = out.get("required", {})
	if extension:
		for key: String in ["truce12", "truce24"]:
			if required.get(key) != null:
				required[key] = maxf(0.0, float(required[key]))
	elif kind == "alliance" and fealty == "DEMAND" and required.has("aiSworn"):
		required["alliance"] = required["aiSworn"]
	return out


## null when the AI takes no such offer at any price.
static func required_for(pricing: Dictionary, kind: String, hours: int) -> Variant:
	var required: Dictionary = pricing.get("required", {})
	if kind == "alliance":
		return null if required.get("alliance") == null else maxf(0.0, float(required["alliance"]))
	return required.get("truce24" if hours == 24 else "truce12")


static func value_to_ai(pricing: Dictionary, kind: String, hours: int, terms: Dictionary) -> float:
	var give: Dictionary = terms.get("give", {})
	var ask: Dictionary = terms.get("ask", {})
	var pledge := mini(coin_per_hour(give), maxi(0, int(floor(float(pricing.get("requesterSpareCoinPerHour", 0))))))
	return gold(give) - gold(ask) + supply_value(give, 24.0) - supply_value(ask, 24.0) + (pledge * RECURRING_SHARE - coin_per_hour(ask)) * coin_hours(kind, hours, terms)


## evaluateAiOffer: {accepts} or {accepts:false, reason, shortfall}.
static func evaluate(pricing: Dictionary, kind: String, hours: int, terms: Dictionary) -> Dictionary:
	var required: Variant = required_for(pricing, kind, hours)
	var town_terms := not towns(terms.get("give")).is_empty() or not towns(terms.get("ask")).is_empty()
	if required == null or (kind != "truce" and (has_recurring(terms) or town_terms)):
		return {"accepts": false, "reason": "refuses"}
	var ask: Dictionary = terms.get("ask", {})
	if kind == "alliance" and not goods_empty(ask):
		return {"accepts": false, "reason": "aiWontPay"}
	var holdings: Dictionary = pricing.get("aiHoldings", {})
	var cannot := gold(ask) > gold(holdings) or coin_per_hour(ask) > int(floor(float(pricing.get("aiSpareCoinPerHour", 0))))
	for resource: String in SUPPLY:
		cannot = cannot or supply_of(ask, resource) > supply_of(holdings, resource)
	if cannot:
		return {"accepts": false, "reason": "aiCannotPay", "pledge": coin_per_hour(ask) > int(floor(float(pricing.get("aiSpareCoinPerHour", 0))))}
	var shortfall := float(required) - value_to_ai(pricing, kind, hours, terms)
	return {"accepts": false, "reason": "shortfall", "shortfall": int(ceil(shortfall))} if shortfall > 0.0 else {"accepts": true}


## evaluateResourceTradeOffer: an independent trade has no treaty price.
static func evaluate_trade(terms: Dictionary, holdings: Dictionary) -> Dictionary:
	if has_recurring(terms):
		return {"accepts": false, "reason": "refuses"}
	return evaluate({"required": {"truce12": 0, "truce24": 0, "alliance": 0}, "aiHoldings": holdings}, "truce", 12, terms)


static func price_why(parts: Variant, hours: int, price: Variant) -> String:
	if not (parts is Dictionary) or price == null or float(price) <= 0.0:
		return ""
	var scale := LONG_TRUCE_MULTIPLIER if hours == 24 else 1.0
	var taken := int(round(float(parts.get("tilesTaken", 0))))
	var bought := int(round(float(parts.get("trucesBought", 0))))
	var extras := [
		[int(round(float(parts.get("reparations", 0)) * scale)), "for %s you took" % ("land" if taken < 1 else "%d tile%s" % [taken, "" if taken == 1 else "s"])],
		[int(round(float(parts.get("repeat", 0)) * scale)), "for %s" % ("earlier truces" if bought < 1 else "%d earlier truce%s" % [bought, "" if bought == 1 else "s"])],
		[int(round(float(parts.get("freshAttack", 0)) * scale)), "for a fresh attack"],
	]
	var shown: Array = extras.filter(func(entry: Array) -> bool: return int(entry[0]) > 0)
	var total := 0
	for entry: Array in shown:
		total += int(entry[0])
	if total > int(price) and not shown.is_empty():
		shown[-1][0] = maxi(0, int(shown[-1][0]) - (total - int(price)))
		total = mini(total, int(price))
	var base := maxi(0, int(price) - total)
	var mood := ""
	if float(parts.get("attitudeMultiplier", 1)) != 1.0:
		mood = " (%s ×%s)" % [ATTITUDES.get(String(parts.get("attitude", "")), ""), str(parts.get("attitudeMultiplier"))]
	var items := PackedStringArray()
	if base > 0:
		items.append("%d %s%s" % [base, BASE_REASON.get(String(parts.get("baseReason", "peace")), "base"), mood])
	for entry: Array in shown:
		items.append("+%d %s" % [int(entry[0]), entry[1]])
	return " Price: %s." % " · ".join(items)


# ---- gifts -----------------------------------------------------------------

static func attitude_for(score: float) -> String:
	if score <= -40:
		return "FURIOUS"
	if score <= -15:
		return "ANNOYED"
	return "CAUTIOUS" if score < PLEASED else ("PLEASED" if score < FRIENDLY else "FRIENDLY")


static func gift_gain(view: Dictionary, value: float) -> int:
	var per := float(view.get("coinPerPoint", 0))
	if per <= 0.0 or value <= 0.0:
		return 0
	var had := float(view.get("goodwillPoints", 0))
	return int(round(minf(float(view.get("maxPoints", 25)), had + value / per))) - int(round(had))


static func gift_to_cap(view: Dictionary) -> int:
	return maxi(0, int(ceil((float(view.get("maxPoints", 25)) - float(view.get("goodwillPoints", 0))) * float(view.get("coinPerPoint", 0)) - 1e-9)))


## Least coin lifting the opinion from `score` to `target`; -1 when gifts can't.
static func gift_to_reach(view: Dictionary, score: float, target: float) -> int:
	var needed := target - score
	if needed <= 0.0:
		return 0
	var per := float(view.get("coinPerPoint", 0))
	var points: float = round(float(view.get("goodwillPoints", 0))) + needed
	if per <= 0.0 or points > float(view.get("maxPoints", 25)):
		return -1
	var coin := maxi(1, int(ceil((points - 0.4 - float(view.get("goodwillPoints", 0))) * per - 1e-9)))
	return coin if gift_gain(view, coin) >= needed else coin + 1
