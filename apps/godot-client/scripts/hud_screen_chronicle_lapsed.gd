class_name HudScreenChronicleLapsed
extends RefCounted
## "While you were away" under the Chronicle's headline: truces that ended and
## truce offers that ran out between the last look and this visit
## (client-hud-v2-chronicle-away-diplomacy.ts, -session.ts).

const HEADING := "While you were away"
const MAX_LINES := 5
## A truce that gave way to fealty ends in the same call the bond is formed in.
const REPLACED_MS := 5000.0
## Minimised, or the app stopped (a phone in a pocket), this long is away.
const AWAY_AFTER_MS := 60000.0
## "This visit" on the goodbye card survives a break this long.
const VISIT_AWAY_AFTER_MS := 1800000.0

static var _started := 0.0
static var _sitting := 0.0
static var _present := 0.0


## Called while the game runs; a long gap or a return from minimised starts a new visit.
static func beat(now: float, visible := true) -> void:
	if not visible:
		return
	if _started == 0.0 or now - _present >= AWAY_AFTER_MS:
		_started = now
	if _sitting == 0.0 or now - _present >= VISIT_AWAY_AFTER_MS:
		_sitting = now
	_present = now


## When the player last came to the game: losses after it happened while playing.
static func visit_started() -> float:
	return _started


## When this visit began, for the goodbye card: a few minutes away don't start a new one.
static func sitting_started() -> float:
	return _sitting


static func reset_for_tests() -> void:
	_sitting = 0.0
	_started = 0.0
	_present = 0.0


static func _replaced(ended: Dictionary, cards: Array) -> bool:
	return cards.any(func(card: Variant) -> bool:
		return card is Dictionary and String(card.get("event", "")) == "ALLIANCE_FORMED" and card.get("counterpartyPlayerId") == ended.get("counterpartyPlayerId") \
			and absf(float(card.get("occurredAt", 0)) - float(ended.get("occurredAt", 0))) <= REPLACED_MS)


## One short line per lapse, newest first, each said once. `name_of`: id, fallback -> name.
static func lines(cards: Array, me: String, since: float, until: float, name_of: Callable) -> Array:
	var out: Array = []
	for card: Variant in cards:
		if not (card is Dictionary) or String(card.get("kind", "")) != "DIPLOMACY":
			continue
		var at := float(card.get("occurredAt", 0))
		if at <= since or at > until:
			continue
		var id := String(card.get("counterpartyPlayerId", ""))
		var other := String(name_of.call(id, String(card.get("counterpartyName", id))))
		var by_me := String(card.get("byPlayerId", "")) == me
		var line := ""
		match String(card.get("event", "")):
			"TRUCE_ENDED": line = "" if _replaced(card, cards) else "Truce with %s ended." % other
			"TRUCE_BROKEN": line = "" if by_me else "%s broke your truce." % other
			"TRUCE_OFFER_EXPIRED": line = "Your truce offer to %s expired." % other if by_me else "%s's truce offer expired." % other
		if line != "" and not out.has(line):
			out.append(line)
	if out.size() <= MAX_LINES:
		return out
	return out.slice(0, MAX_LINES - 1) + ["+%d more below." % (out.size() - (MAX_LINES - 1))]


## The block, or null when nothing lapsed.
static func block(s: HudScreenChronicle, timeline: Dictionary) -> Control:
	var said := lines(HudScreenBase.as_array(timeline.get("cards")), s.session.self_id, s.away_since, s.started_at, func(id: String, fallback: String) -> String:
		var named := s.player_name(id) if id != "" else ""
		return named if named != "" and named != id else fallback)
	if said.is_empty():
		return null
	var column := HudKit.column(4)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(s.text(HEADING, HudKit.title_font, 13, HudKit.TEXT, true, 1.3, 0.78))
	for line: String in said:
		column.add_child(s.text(line, HudKit.body_regular_font, 13, HudKit.TEXT, true, 1.35))
	return s.pad(s.pad(column, [12, 10, 12, 10], HudKit.CHIP, HudKit.EDGE, HudKit.RED_HI), [14, 10, 14, 8])
