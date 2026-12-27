class_name HudScreenChronicleCharges
extends RefCounted
## "Your charges" on the Chronicle's Ahead tab (client-hud-v2-chronicle-charges.ts):
## each kept House Charge with its progress, a tap from the Charges screen. The
## goal and how far along it is only, never how to do it (owner rule), so
## ChargeText.garrison_tip stays on the cards.


## Agenda-row dictionaries (title, sub, open, held); empty until charges are dealt.
static func rows(state: ChargeState) -> Array:
	var all := state.charges()
	if all.is_empty():
		return []
	var out: Array = []
	for charge: Dictionary in all:
		if charge["kept"] != true:
			continue
		var held: bool = charge["held"] == true
		var progress := ChargeText.progress(charge)
		if held:
			progress = "Held · %s" % progress if progress != "" else "Held"
		out.append({"kind": "charge", "title": String(charge["title"]), "sub": progress, "open": "Charges", "held": held})
	if out.is_empty():
		out.append({"kind": "charge", "title": "None kept yet", "sub": choice(state), "open": "Charges", "held": false})
	return out


## "Keep 2 of 7 · until Wed 21:29" while the choice is open, else "".
static func choice(state: ChargeState) -> String:
	if not state.choosing():
		return ""
	return "Keep %d of %d · until %s" % [state.wanted(), state.charges().size(), ChargeText.when(float(state.payload["choiceClosesAt"]))]
