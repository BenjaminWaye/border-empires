class_name ChargeText
extends RefCounted
## The words and small rules of House Charges (client-house-charges-labels.ts,
## -status.ts, shared/house-charges.ts): kind and rarity names, the
## objective, progress and held status lines, pips, the Domain a held charge
## banks, and the House-name styling. Charges are the server's HOUSE_CHARGES
## dictionaries (ChargeState).

const KIND_LABEL := {
	"CHARTER": "Charter of Passage", "SEAT": "Founding of a Seat", "SURVEY": "Survey Claim",
	"DESERT": "Garrison the Desert", "TUNDRA": "Garrison the Tundra", "RELIC": "Reawakening",
	"CORRECTION": "Writ of Correction", "METROPOLIS": "Founding of the Three Seats",
}
const RARITY_LABEL := {"COMMON": "Common", "RARE": "Rare", "MYTHIC": "Mythic"}
const LEGACY_DOMAIN := {"COMMON": 1, "RARE": 2, "MYTHIC": 4}
const TIER_LABEL := {"SETTLEMENT": "Settlement", "TOWN": "Town", "CITY": "City", "GREAT_CITY": "Great City", "METROPOLIS": "Monumental City"}
const TIER_BY_SIZE := ["", "Settlement", "Town", "City", "Great City", "Monumental City"]
const GARRISON_SHARE := 0.75
const METROPOLIS_COUNT := 3
const KEPT := 2
const WEEKDAYS := ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]


## "Varn" becomes "House Varn"; a name already styled "House ..." is kept.
static func styled(named: String) -> String:
	var lower := named.to_lower()
	if lower.length() > 5 and lower.begins_with("house") and lower.substr(5, 1).strip_edges() == "":
		return named
	return "House " + named


static func pips(charge: Dictionary) -> int:
	return clampi(int(roundf(float(charge.get("renown", 1)))), 1, 4)


## The Domain score a held charge banks: one per pip when difficulty-scored, else by rarity.
static func domain(charge: Dictionary) -> int:
	if charge.get("difficultyScored") == true:
		return pips(charge)
	return int(LEGACY_DOMAIN.get(String(charge.get("rarity", "")), 0))


static func target_name(charge: Dictionary, index: int, fallback: String) -> String:
	var targets: Array = charge.get("targets", [])
	return String(targets[index].get("name", fallback)) if targets.size() > index else fallback


static func title_for(kind: String, targets: Array) -> String:
	var first := String(targets[0].get("name", "Unknown")) if targets.size() > 0 else "Unknown"
	var second := String(targets[1].get("name", "Unknown")) if targets.size() > 1 else "Unknown"
	match kind:
		"CHARTER": return "Road of %s and %s" % [first, second]
		"SEAT": return "Seat of %s" % first
		"CORRECTION": return "The Correction of %s" % styled(first)
		"METROPOLIS": return "Three Monumental Cities of %s" % first
		"RELIC": return "A Concordance installation"
	return first


## What the House must do, in one sentence.
static func objective(charge: Dictionary) -> String:
	var first := target_name(charge, 0, "")
	var second := target_name(charge, 1, "")
	match String(charge.get("kind", "")):
		"CHARTER":
			return "Join %s and %s with an unbroken road of garrisoned land (diagonal steps count), both towns at Town tier or above.%s" % [
				first if first != "" else "the first town", second if second != "" else "the second town",
				" They are on different landmasses: the road crosses the sea through a dock you garrison on each side." if charge.get("crossWater") == true else ""]
		"SEAT": return "Hold %s and grow it to a City." % (first if first != "" else "the town")
		"SURVEY": return "Garrison all of %s and keep your House's name in the charts." % (first if first != "" else "the landmass")
		"DESERT", "TUNDRA": return "Garrison %d%% of %s." % [int(roundf(GARRISON_SHARE * 100.0)), first if first != "" else "the region"]
		"RELIC": return "Garrison the Concordance installation." if first != "" else "Find the Concordance installation's beacon in the marked area, then garrison it."
		"CORRECTION": return "Capture and garrison an AFC founded by %s, and hold it to the end of the contest." % styled(first if first != "" else "the rival")
		"METROPOLIS": return "Hold %d towns on %s and grow each one to a Monumental City." % [METROPOLIS_COUNT, first if first != "" else "the landmass"]
	return ""


## Current progress, or "" when there is nothing to count yet.
static func progress(charge: Dictionary) -> String:
	if charge.get("kept") != true:
		return ""
	var size := int(charge.get("size", 0))
	var held: bool = charge.get("held") == true
	match String(charge.get("kind", "")):
		"CHARTER":
			return "Road complete: %d tiles" % size if held else "No unbroken road yet"
		"SEAT":
			if size <= 0:
				return "Not held"
			var tier: String = TIER_BY_SIZE[size] if size < TIER_BY_SIZE.size() else "town"
			return "Now a %s (started as a %s)" % [tier, TIER_LABEL.get(String(charge.get("startTier", "")), "town")]
		"SURVEY":
			var area: Variant = charge.get("areaTiles")
			return "%d of %s land tiles garrisoned" % [size, str(int(area)) if area != null else "?"]
		"DESERT", "TUNDRA":
			var tiles := int(charge.get("areaTiles", 0))
			if tiles <= 0:
				return "%d tiles garrisoned" % size
			return "%d of %d tiles garrisoned · %d needed" % [size, tiles, int(ceil(tiles * GARRISON_SHARE))]
		"RELIC":
			if held:
				return "Garrisoned"
			return "Beacon found" if (charge.get("targets", []) as Array).size() > 0 else "Beacon not found yet"
		"CORRECTION":
			var house := styled(target_name(charge, 0, "the rival"))
			if held:
				return "%s's AFC garrisoned" % house
			return "%s's AFC lost" % house if charge.get("lostAt") != null else "%s's AFC: not garrisoned" % house
		"METROPOLIS":
			return "%d of %d Monumental Cities held" % [size, METROPOLIS_COUNT]
	return ""


## One how-to line on a kept, unfinished charge that needs many tiles garrisoned.
static func garrison_tip(charge: Dictionary) -> String:
	if charge.get("kept") == true and charge.get("held") != true and String(charge.get("kind", "")) in ["DESERT", "TUNDRA", "SURVEY"]:
		return "Garrison Many works inside your reach; Relay Beacons extend it."
	return ""


## "Wed 21:29" (toLocaleString weekday short, hour and minute).
static func when(epoch_ms: float) -> String:
	var bias := int(Time.get_time_zone_from_system().get("bias", 0)) * 60
	var at := Time.get_datetime_dict_from_unix_time(int(epoch_ms / 1000.0) + bias)
	return "%s %02d:%02d" % [WEEKDAYS[int(at["weekday"])], int(at["hour"]), int(at["minute"])]


## {kind: "held" | "lost" | "none", text}: "Held since Wed 21:29", "Broken Wed 21:40", "Not held".
static func held_status(charge: Dictionary) -> Dictionary:
	if charge.get("held") == true:
		var since: Variant = charge.get("completeSince")
		return {"kind": "held", "text": "Held" + (" since " + when(float(since)) if since != null else "")}
	if charge.get("lostAt") != null:
		return {"kind": "lost", "text": "Broken " + when(float(charge["lostAt"]))}
	return {"kind": "none", "text": "Not held"}
