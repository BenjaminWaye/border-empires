class_name SocialFealty
extends RefCounted
## Who is whose liege, as the gateway recorded it (client-fealty-recorded.ts,
## client-second-liege.ts), never as sizes stand now: a bond or offer keeps the
## side it was sent with. "SWEAR": they are (or would be) our liege. "DEMAND":
## we are theirs. "": no record yet, which reads as an oath without sides.

const CONFIRM_MS := 10000.0
const PENDING_MS := 15000.0
const SWORN_ELSEWHERE := "Already sworn to a liege, so this starts on Demand."

## Fealty offers we accepted that the server hasn't answered: id -> until.
var _sent := {}
var _armed_id := ""
var _armed_until := 0.0


static func standing(record: Variant, me: String, other: String) -> String:
	if not (record is Dictionary) or me == "" or record.get("liegePlayerId") == null:
		return ""
	var liege := String(record["liegePlayerId"])
	if liege == me:
		return "DEMAND"
	return "SWEAR" if liege == other and liege != "" else ""


static func _rows(social: Dictionary, key: String) -> Array:
	var rows: Variant = social.get(key)
	return rows.filter(func(row: Variant) -> bool: return row is Dictionary) if rows is Array else []


static func _bond(social: Dictionary, other: String) -> Variant:
	var bonds: Variant = social.get("allianceFealty")
	return bonds.get(other) if bonds is Dictionary else null


## Our recorded side with a House: the bond's, else the pending offer's.
static func recorded(social: Dictionary, allies: Array, me: String, other: String) -> String:
	if other == "" or me == "" or other == me:
		return ""
	if other in allies:
		return standing(_bond(social, other), me, other)
	for request: Dictionary in _rows(social, "allianceRequests"):
		if String(request.get("fromPlayerId", "")) == other:
			return standing(request.get("fealty"), me, other)
	for request: Dictionary in _rows(social, "outgoingAllianceRequests"):
		if String(request.get("toPlayerId", "")) == other:
			return standing(request.get("fealty"), me, other)
	return ""


## Houses we are sworn to, but `except`.
static func lieges(social: Dictionary, allies: Array, me: String, except := "") -> Array:
	return allies.filter(func(id: String) -> bool: return id != except and standing(_bond(social, id), me, id) == "SWEAR")


## The deal screen's first side: the record's, else `by_size`; a new offer or a
## counter from a House already sworn elsewhere starts on Demand.
static func starting_side(social: Dictionary, allies: Array, me: String, other: String, by_size: String) -> String:
	var side := recorded(social, allies, me, other)
	if side == "":
		side = by_size
	if side == "SWEAR" and not (other in allies) and not lieges(social, allies, me, other).is_empty():
		return "DEMAND"
	return side


static func ally_label(side: String) -> String:
	return {"SWEAR": "Your liege", "DEMAND": "Sworn to you"}.get(side, "Bound by oath")


static func incoming_headline(side: String) -> String:
	return {"SWEAR": "demands your fealty", "DEMAND": "swears fealty"}.get(side, "offers an oath of fealty")


static func incoming_label(side: String) -> String:
	return {"SWEAR": "Demands fealty", "DEMAND": "Swears fealty"}.get(side, "Oath offered")


static func sent_label(side: String) -> String:
	return {"SWEAR": "Fealty offered", "DEMAND": "Fealty demanded"}.get(side, "Oath offered")


# ---- a second liege ----

## The warning on an offer that would make its sender another liege of ours, or
## "". An accepted demand still on its way counts as a liege too.
func second_liege_note(social: Dictionary, allies: Array, me: String, request: Dictionary, name_of: Callable, now: float) -> String:
	var from := String(request.get("fromPlayerId", ""))
	if standing(request.get("fealty"), me, from) != "SWEAR":
		return ""
	var served := lieges(social, allies, me, from)
	var coming: Array = []
	for other: Dictionary in _rows(social, "allianceRequests"):
		var id := String(other.get("fromPlayerId", ""))
		if id != from and is_sent(String(other.get("id", "")), now) and standing(other.get("fealty"), me, id) == "SWEAR":
			coming.append(id)
	if served.is_empty() and coming.is_empty():
		return ""
	var names := PackedStringArray()
	for id: String in served + coming:
		var named := String(name_of.call(id)).strip_edges()
		names.append(named if named != "" and named != id else "another House")
	return "Already %s to %s. Accepting adds another liege." % ["swearing" if served.is_empty() else "sworn", " and ".join(names)]


func is_sent(request_id: String, now: float) -> bool:
	return now <= float(_sent.get(request_id, -1.0))


func accept_sent(request_id: String, now: float) -> void:
	for id: String in _sent.keys():
		if now > float(_sent[id]):
			_sent.erase(id)
	_sent[request_id] = now + PENDING_MS


## The Diplomacy list's Accept on a fealty offer.
func accept_text(request_id: String, now: float) -> String:
	if is_sent(request_id, now):
		return "Sending…"
	return "Confirm" if _armed_id == request_id and now <= _armed_until else "Accept"


## A tap on that Accept: true when it only armed it, false to send the accept.
func tap_arms(request_id: String, note: String, now: float) -> bool:
	var was_armed := accept_text(request_id, now) == "Confirm"
	_armed_id = ""
	if was_armed or note == "":
		return false
	_armed_id = request_id
	_armed_until = now + CONFIRM_MS
	return true
