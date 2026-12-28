class_name SocialTruceOffers
extends RefCounted
## One clock for a truce offer on every surface (client-truce-offer-length.ts):
## the offer dock, the Diplomacy list, the notices and the Chronicle all read
## the time it has left here, on the server's clock. A new truce runs from its
## offer, so what is left is the truce accepting now would give.

const HOUR_MS := 3600000.0


static func ends_at(request: Dictionary) -> float:
	var answer_by := float(request["expiresAt"]) if request.get("expiresAt") is float or request.get("expiresAt") is int else INF
	if bool(request.get("extendsTruce", false)):
		return answer_by
	return minf(answer_by, float(request.get("createdAt", 0)) + float(request.get("durationHours", 12)) * HOUR_MS)


## -1 for an extension with no answer deadline.
static func remaining_ms(request: Dictionary, now: float) -> float:
	var ends := ends_at(request)
	return -1.0 if is_inf(ends) else maxf(0.0, ends - now)


## "3h 50m".
static func left(request: Dictionary, now: float) -> String:
	return SocialTerms.remaining(ends_at(request), now)


## "Accept 3h 50m truce"; plain "Accept" for an extension.
static func accept_label(request: Dictionary, now: float, verb := "Accept") -> String:
	return verb if bool(request.get("extendsTruce", false)) else "%s %s truce" % [verb, left(request, now)]


## attackEndsTruceOffer: any fight withdraws a pending offer, so the attack sheet says so.
static func attack_ends(session: LiveSession, targets: Array) -> String:
	var offers: Variant = session.social.get("truceRequests")
	for request: Variant in offers if offers is Array else []:
		if not request is Dictionary or float(request.get("expiresAt", INF)) <= session.now_ms():
			continue
		var from := String(request.get("fromPlayerId", ""))
		if targets.any(func(at: int) -> bool: return String(session.tile(at).get("ownerId", "")) == from):
			return "%s offers a truce. Attacking ends the offer." % session.name_of(from)
	return ""


## The 48h cap on a running truce and what follows it (truceCapNote).
static func cap_note(truce: Dictionary, now: float) -> String:
	var addable := 0
	while SocialTerms.extension_fits(truce, addable + 12, now):
		addable += 12
	var room := "%dh more can be added" % addable if addable > 0 else "can't be extended"
	return "Max %dh · %s · A new truce can be offered once this ends" % [int(SocialTerms.TRUCE_MAX_LIFETIME_MS / HOUR_MS), room]


## " · 3h 50m left" on a Chronicle row whose new-truce offer is still open, else "".
static func open_left(card: Dictionary, me: String, offers: Array, now: float) -> String:
	var other := String(card.get("counterpartyPlayerId", ""))
	for request: Variant in offers:
		if not (request is Dictionary) or bool(request.get("extendsTruce", false)):
			continue
		var pair := [String(request.get("fromPlayerId", "")), String(request.get("toPlayerId", ""))]
		if float(request.get("createdAt", 0)) == float(card.get("occurredAt", -1)) and (pair == [me, other] or pair == [other, me]):
			return " · %s left" % left(request, now) if remaining_ms(request, now) > 0.0 else ""
	return ""


## Truces in `before` that `after` no longer has, but those fealty replaced.
static func ended(before: Array, after: Array, allies: Array) -> Array:
	var kept := {}
	for truce: Variant in after:
		if truce is Dictionary:
			kept[String(truce.get("otherPlayerId", ""))] = true
	return before.filter(func(truce: Variant) -> bool:
		return truce is Dictionary and not kept.has(String(truce.get("otherPlayerId", ""))) and not (String(truce.get("otherPlayerId", "")) in allies))
