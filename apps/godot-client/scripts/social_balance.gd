class_name SocialBalance
extends RefCounted
## "Suggest deal" as the web client works it out: for a truce or fealty the
## AI's own counter-offer from an empty deal (aiCounterOffer in
## shared/diplomacy-terms.ts: coin first, then supply slots, then Coin per
## hour for a truce, then one of its towns back), and for a resource trade
## the player's deal topped up until the AI takes it, then the AI's side
## filled with what the surplus buys (client-diplomacy-trade-balance.ts).

const MAX_TOWNS := 3


static func _unit(resource: String) -> float:
	return float(SocialTerms.SUPPLY_VALUE_PER_DAY[resource])


static func _needs_town(pricing: Dictionary, hours: int) -> bool:
	var key := "truce24" if hours == 24 else "truce12"
	var back: Variant = pricing.get("townReturn")
	var values: Variant = pricing.get("townValues")
	return pricing.get("required", {}).get(key) == null and back is Dictionary and back.get(key) != null and values is Array and not values.is_empty()


## townsToCover: the cheapest single town that covers the deficit, else the dearest and repeat.
static func _towns_to_cover(priced: Array, deficit: float, at_least_one: bool) -> Array:
	var pool := priced.filter(func(town: Variant) -> bool: return town is Dictionary)
	pool.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.get("value", 0)) < float(b.get("value", 0)))
	var picked: Array = []
	var left := deficit
	while not pool.is_empty() and picked.size() < MAX_TOWNS and (left > 0.0 or (at_least_one and picked.is_empty())):
		var at := pool.size() - 1
		for index: int in pool.size():
			if float(pool[index].get("value", 0)) >= left:
				at = index
				break
		var town: Dictionary = pool.pop_at(at)
		picked.append(town)
		left -= float(town.get("value", 0))
	return picked


static func _add_towns(terms: Dictionary, towns: Array) -> float:
	var worth := 0.0
	if towns.is_empty():
		return worth
	var list: Array = terms["give"].get("towns", [])
	for town: Dictionary in towns:
		list.append({"x": int(town.get("x", 0)), "y": int(town.get("y", 0))})
		worth += float(town.get("value", 0))
	terms["give"]["towns"] = list
	return worth


## A truce or fealty deal the AI would take, from nothing; {} when it refuses or we cannot pay.
static func treaty(pricing: Dictionary, kind: String, hours: int, own: Dictionary) -> Dictionary:
	var key := "truce24" if hours == 24 else "truce12"
	var needs_town := kind == "truce" and _needs_town(pricing, hours)
	var required: Variant = pricing["townReturn"].get(key) if needs_town else SocialTerms.required_for(pricing, kind, hours)
	if required == null:
		return {}
	if float(required) < 0.0:
		return {"give": {"gold": 0}, "ask": {"gold": mini(int(-float(required)), SocialTerms.gold(pricing.get("aiHoldings", {})))}}
	var next := SocialTerms.empty()
	var deficit := float(required)
	if needs_town:
		deficit -= _add_towns(next, _towns_to_cover(pricing.get("townValues", []), deficit, true))
	if deficit > 0.0:
		var coin := mini(SocialTerms.gold(own), int(ceil(deficit)))
		next["give"]["gold"] = coin
		deficit -= coin
	for resource: String in SocialTerms.SUPPLY:
		if deficit <= 0.0:
			break
		var add := mini(SocialTerms.supply_of(own, resource), int(ceil(deficit / _unit(resource)))) if _unit(resource) > 0.0 else 0
		if add > 0:
			var resources: Dictionary = next["give"].get("resources", {})
			resources[resource] = add
			next["give"]["resources"] = resources
			deficit -= add * _unit(resource)
	if deficit > 0.0 and kind == "truce":
		var per := SocialTerms.coin_hours(kind, hours, next) * SocialTerms.RECURRING_SHARE
		var spare := maxi(0, int(floor(float(pricing.get("requesterSpareCoinPerHour", 0)))))
		var pledge := mini(spare, int(ceil(deficit / per))) if per > 0.0 else 0
		if pledge > 0:
			next["give"]["coinPerHour"] = pledge
			deficit -= pledge * per
	if deficit > 0.0 and kind == "truce" and pricing.get("townValues") is Array and not needs_town:
		deficit -= _add_towns(next, _towns_to_cover(pricing["townValues"], deficit, false))
	return next if deficit <= 0.0 else {}


static func _net(terms: Dictionary) -> float:
	return SocialTerms.gold(terms["give"]) - SocialTerms.gold(terms["ask"]) + SocialTerms.supply_value(terms["give"], 24.0) - SocialTerms.supply_value(terms["ask"], 24.0)


static func _amount(terms: Dictionary, side: String, good: String) -> int:
	return SocialTerms.gold(terms[side]) if good == "gold" else SocialTerms.supply_of(terms[side], good)


static func _put(terms: Dictionary, side: String, good: String, amount: int) -> void:
	if good == "gold":
		terms[side]["gold"] = amount
	else:
		var resources: Dictionary = terms[side].get("resources", {})
		resources[good] = amount
		terms[side]["resources"] = resources


static func _order(terms: Dictionary, side: String, only_in_deal: bool) -> Array:
	var in_deal: Array = SocialTerms.SUPPLY.filter(func(resource: String) -> bool: return SocialTerms.supply_of(terms[side], resource) > 0)
	var rest: Array = [] if only_in_deal else SocialTerms.SUPPLY.filter(func(resource: String) -> bool: return not (resource in in_deal))
	return in_deal + ["gold"] + rest


## A resource trade an AI takes (it wants at least even value): our side topped up, then its side filled.
static func trade(terms: Dictionary, own: Dictionary, theirs: Dictionary) -> Dictionary:
	if SocialTerms.has_recurring(terms):
		return {}
	var next: Dictionary = terms.duplicate(true)
	for good: String in _order(next, "give", false):
		var surplus := _net(next)
		if surplus >= 0.0:
			break
		var unit := 1.0 if good == "gold" else _unit(good)
		if unit <= 0.0:
			continue
		var held := SocialTerms.gold(own) if good == "gold" else SocialTerms.supply_of(own, good)
		var wanted := _amount(next, "give", good) + int(ceil(-surplus / unit))
		_put(next, "give", good, mini(wanted, maxi(held, _amount(next, "give", good))))
	if _net(next) < 0.0:
		return {}
	for good: String in _order(next, "ask", true):
		var surplus := _net(next)
		var unit := 1.0 if good == "gold" else _unit(good)
		if unit <= 0.0 or surplus < unit:
			continue
		var held := SocialTerms.gold(theirs) if good == "gold" else SocialTerms.supply_of(theirs, good)
		_put(next, "ask", good, maxi(_amount(next, "ask", good), mini(_amount(next, "ask", good) + int(floor(surplus / unit)), held)))
	return next
