class_name TileAttackEnRoute
extends RefCounted
## gateAttackEnRouteActions (client-attack-en-route-gate.ts): while one of our
## own attacks is heading for a tile (or fighting over it), its enabled Launch
## Attack row becomes a greyed "Attack En Route" with the reason, which keeps
## the gold slot (TileBarRoles). Counts the server's accepted attack, our
## capture in flight, a company marching from its flag, and an attack parked
## until its flag fills.

const LABEL := "Attack En Route"
const REASON := "Your troops are already on the way"
## Still held here until its flag has the manpower: nobody has left yet.
const WAITING_LABEL := "Attack Waiting"
const WAITING_REASON := "Goes when its flag has the manpower"


## hasOwnAttackEnRoute.
static func en_route(session: LiveSession, orders: Orders, index: int) -> bool:
	return under_way(session, orders, index) or waiting(orders, index)


## ownAttackUnderWay: it has left, or is being fought there.
static func under_way(session: LiveSession, orders: Orders, index: int) -> bool:
	var now := session.now_ms()
	for id: String in session.actions:
		var action: Dictionary = session.actions[id]
		if int(action.get("target", -1)) == index and String(action.get("type", "")) == "ATTACK" and float(action.get("resolvesAt", INF)) > now:
			return true
	if orders == null:
		return false
	for id: Variant in orders.state.captures:
		var capture: Dictionary = orders.state.captures[id]
		if int(capture.get("target", -1)) == index and String(capture.get("type", "")) != "EXPAND" and float(capture.get("resolvesAt", INF)) > now:
			return true
	var gate: OrdersAttackGate = orders.launch.gate if orders.launch != null else null
	if gate == null:
		return false
	for transit: Dictionary in gate.transits:
		if int(transit.get("target", -1)) == index:
			return true
	return false


static func waiting(orders: Orders, index: int) -> bool:
	var gate: OrdersAttackGate = orders.launch.gate if orders != null and orders.launch != null else null
	return gate != null and gate.pending.any(func(parked: Dictionary) -> bool: return int(parked.get("target", -1)) == index)


static func gate(session: LiveSession, orders: Orders, index: int, rows: Array) -> void:
	for row: Dictionary in rows:
		if String(row["id"]) != "attack" or bool(row.get("disabled", false)):
			continue
		if not en_route(session, orders, index):
			return
		var held := waiting(orders, index)
		row.clear()
		row.merge({"id": "attack", "label": WAITING_LABEL if held else LABEL, "detail": "", "group": "act", "disabled": true, "reason": WAITING_REASON if held else REASON, "en_route": true})
		return
