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


## hasOwnAttackEnRoute.
static func en_route(session: LiveSession, orders: Orders, index: int) -> bool:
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
	for parked: Dictionary in gate.pending:
		if int(parked.get("target", -1)) == index:
			return true
	return false


static func gate(session: LiveSession, orders: Orders, index: int, rows: Array) -> void:
	for row: Dictionary in rows:
		if String(row["id"]) != "attack" or bool(row.get("disabled", false)):
			continue
		if not en_route(session, orders, index):
			return
		row.clear()
		row.merge({"id": "attack", "label": LABEL, "detail": "", "group": "act", "disabled": true, "reason": REASON, "en_route": true})
		return
