class_name GalaxyFormat
extends RefCounted
## Wording for the galaxy layer, word for word from the web client:
## client-duke-format.ts, client-space-view-system-info.ts,
## client-space-view-state.ts and galaxy-sector-label.ts.

const MINUTE := 60000.0
const HOUR := 3600000.0

const BODY_NAMES := {"GAS_GIANT": "Gas giant", "ASTEROID_BELT": "Asteroid belt", "ICE_MOON": "Ice moon"}
const SPECIALIZATION := {"INDUSTRIAL": "Industrial", "TRADE": "Trade", "EXTRACTION": "Extraction", "LOGISTICS": "Logistics", "CAPITAL": "Capital"}
const STATE_TEXT := {
	"unknown": "Uncharted. You have not surveyed this system, so you cannot see who holds it.",
	"other": "Held by another Duke.",
	"frontier": "An outpost on the frontier of the galaxy.",
	"contested": "Contested: its Stability has broken and a Defense Campaign is under way.",
	"owned": "Yours.",
}
const ERRORS := {
	"NOT_A_DUKE": "You need to hold a Planet to use this.",
	"INVALID": "That isn't a valid choice.",
	"NO_SUCH_SYSTEM": "You don't hold that system.",
	"SLOT_BUSY": "This system is already building something. Wait for it to finish, or cancel it.",
	"FIGHTER_CAP": "A system can't hold more than 3 Fighters.",
	"PROBE_STOCK_CAP": "This system already holds 3 Probes. Launch one first.",
	"NOTHING_TO_REPAIR": "None of the Fighters here is damaged.",
	"NO_SUCH_BODY": "There is no such body in this system.",
	"BODY_ALREADY_DEVELOPED": "That body already has a development.",
	"NO_PROBE": "There is no Probe in this system. Build one first.",
	"NO_FIGHTER": "There is no Fighter in this system. Build one first.",
	"TOO_MANY_FLIGHTS": "Too many orders are already in flight. Wait for one to arrive.",
	"OWN_SECTOR": "That's your own system.",
	"NOT_SURVEYED": "Send a Probe there first: you can only raid systems you have surveyed.",
	"COURT_HAS_FALLEN": "The Court has already fallen.",
	"INSUFFICIENT_INFLUENCE": "You don't have that much Influence.",
	"NO_PENDING_OFFER": "There is no Court offer waiting for you.",
	"NOTHING_TO_CANCEL": "There is nothing to cancel.",
	"GRIEVANCE_ALREADY_OPEN": "You already have a grievance open. Press it or let it run out first.",
	"NOT_A_RIVAL": "That system isn't held by a rival Duke.",
	"NO_PENDING_WRIT": "There is no Writ waiting for you.",
	"NO_ROOM": "Every one of your systems already has 3 Fighters, counting those away on raids or lent to the Court.",
	"TOO_MANY_LENT": "You already have a Fighter serving the Court.",
	"COURT_AT_FULL_STRENGTH": "The Court is already at full strength and has nothing to gain from a Writ.",
	"NO_BASE": "Establish a base on that body first.",
	"BASE_ALREADY_THERE": "There is already a base on that body.",
	"ALREADY_STABLE": "Stability is already full here.",
	"NOT_NEEDED_BY_COURT": "The Court only takes Fighters from a Duke whose lead it is watching.",
}
const HTTP_FALLBACK := {401: "Sign in to use Duke actions.", 403: "You need to hold a Planet to use this.", 503: "The galactic layer is unavailable right now."}
const COURT_STRENGTH_HELP := "Court Strength is the Court's grip on the galaxy. Every Sector a Duke captures and every Influence wagered against the Court weakens it. When it reaches 0 the Court falls and the Duke with the highest Domain Weight becomes Emperor."
const DOMAIN_WEIGHT_HELP := "Domain Weight is your score for the throne: your Planets and Outposts (worth more with higher Influence output), your Stability, and Influence you've wagered against the Court. The highest Domain Weight when the Court falls wins."
const GRIEVANCE_HELP := "A grievance is a public claim against one rival for 14 days. Each of your raids that gets through on them earns 3 Renown and takes up to 3 of their Influence. Renown counts toward Domain Weight. A grievance that never lands a hit costs you 2 Renown."
const BLIND_EYE_HELP := "If your Domain Weight stays at least 1.5 times second place for a Cycle, the Court turns a blind eye to you: your weakest Sector loses 4 Stability each Cycle, the Court's protection stops covering you, and rivals can declare grievances against you for free, earning double Renown. Lending a Fighter to the Court for 7 days wins its Favor back."
const WARDEN_HELP := "Wardens are ancient machines that attack Planets. They are worst when the galaxy is young: the same few attacks are shared between every Planet, so each new Planet eases everyone's share."


static func duration(ms: float) -> String:
	if ms <= 0.0:
		return "any moment now"
	var total_minutes := maxi(1, int(round(ms / MINUTE)))
	if total_minutes < 60:
		return "%dm" % total_minutes
	if total_minutes < 1440:
		var minutes := total_minutes % 60
		return "%dh" % (total_minutes / 60) if minutes == 0 else "%dh %dm" % [total_minutes / 60, minutes]
	var total_hours := int(round(ms / HOUR))
	var hours := total_hours % 24
	return "%dd" % (total_hours / 24) if hours == 0 else "%dd %dh" % [total_hours / 24, hours]


static func age(at: float, now: float) -> String:
	var ms := maxf(0.0, now - at)
	return "just now" if ms < HOUR else "%s ago" % duration(ms)


static func plural(count: int, word: String) -> String:
	return "%d %s%s" % [count, word, "" if count == 1 else "s"]


## A number as JavaScript prints it: no trailing ".0".
static func n(value: Variant) -> String:
	var number := float(value)
	return str(int(number)) if is_equal_approx(number, roundf(number)) else str(snappedf(number, 0.1))


static func attention(item: Dictionary, now: float) -> String:
	var label := String(item.get("label", ""))
	var at: float = float(item["at"]) if item.get("at") != null else now
	match String(item.get("kind", "")):
		"INCURSION_UNDEFENDED":
			return "Craft arriving at %s in %s. No Fighter there." % [label, duration(at - now)]
		"INCURSION_DEFENDED":
			return "Craft arriving at %s in %s. Your Fighter will meet it." % [label, duration(at - now)]
		"LOW_STABILITY":
			return "%s is one or two hits from being contested." % label
		"ORDER_READY":
			return "%s has an order ready." % label
		"FIGHTER_DAMAGED":
			return "A Fighter at %s is badly damaged." % label
		"COURT_OFFER":
			return "The Court has an offer for you."
		"DECREE_READY":
			return "Your decree for the day is ready."
		"GRIEVANCE_AGAINST_YOU":
			return "A rival Duke has declared a grievance against you. Station Fighters at home."
		"FAVOR_REVOKED":
			return "The Court has turned a blind eye to you. Lend it a Fighter to win back its Favor."
		"WRIT_PENDING":
			return "A Court envoy is waiting for your answer."
	return ""


## What to tell the player when an action comes back refused.
static func failure(status: int, body: Variant, now: float, move_locked_until: Variant = null) -> String:
	if status == 0:
		return "Could not reach the server. Try again."
	var code := String(body.get("code", "")) if body is Dictionary else ""
	if code == "ORDER_NOT_READY" or code == "DECREE_NOT_READY":
		var what := "This system's order" if code == "ORDER_NOT_READY" else "Your decree"
		if body.get("availableAt") == null:
			return "%s for today is used." % what
		return "%s for today is used. Next in %s." % [what, duration(float(body["availableAt"]) - now)]
	if code == "LOCKED_BY_COURT_OFFER":
		if move_locked_until != null:
			return "You accepted the Court's protection, so you can't Move Against the Court for another %s." % duration(float(move_locked_until) - now)
		return "You accepted the Court's protection, so you can't Move Against the Court yet."
	if code != "":
		return String(ERRORS.get(code, "That could not be done right now."))
	return String(HTTP_FALLBACK.get(status, "That could not be done right now."))


## [text, valid] for a wager of `raw` Influence.
static func wager_preview(raw: float, influence: float, min_wager: float, court_current: float) -> Array:
	var wager := floorf(raw)
	if wager < min_wager:
		return ["Wager at least %s Influence." % n(min_wager), false]
	if wager > influence:
		return ["You only have %s Influence." % n(influence), false]
	var gain := roundf(wager / 5.0 * 10.0) / 10.0
	var low := floorf(wager / 5.0)
	if low >= court_current:
		return ["Domain Weight +%s · the Court falls" % n(gain), true]
	var high := minf(court_current, low if int(wager) % 5 == 0 else low + 1.0)
	return ["Domain Weight +%s · Court Strength −%s%s" % [n(gain), n(low), (" or −%s" % n(high)) if high > low else ""], true]


static func sector_or_season(record: Dictionary) -> String:
	if record.get("sectorNumber") != null:
		return "Sector #%03d" % int(record["sectorNumber"])
	return "Season %d" % int(record.get("seasonSequence", 0))


static func house_styled(name: String) -> String:
	return name if name.to_lower().begins_with("house ") else "House %s" % name


## A public Planet or Outpost's name on the map (publicPlanetLabel).
static func planet_label(planet: Dictionary) -> String:
	if planet.get("planetName") != null:
		return String(planet["planetName"])
	if String(planet.get("aiHouse", "")) != "":
		return house_styled(String(planet["aiHouse"]))
	return String(planet.get("seasonId", ""))


static func date(ms: float) -> String:
	var parts := Time.get_datetime_dict_from_unix_time(int(ms / 1000.0))
	var months := ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
	return "%s %d, %d" % [months[int(parts["month"]) - 1], int(parts["day"]), int(parts["year"])]
