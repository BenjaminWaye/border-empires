class_name ChargeLetters
extends RefCounted
## The House's reason behind each charge, the quote on a card
## (client-house-charges-letters.ts). Each kind has several letters, picked by
## the charge id, so a charge always reads the same. {a} and {b} are the
## charge's places, {house} and {offence} a Writ's rival and grievance.

const CORRECTION_OFFENCES := [
	"sold our landing charts before the last Proclamation's feast was cleared",
	"turned our envoys away at the gate and named it caution",
	"struck our House's name from a chart we paid to survey",
	"took a convoy under our seal and called it salvage",
]

const LETTERS := {
	"CHARTER": [
		"Our trading families have goods waiting in {a} and buyers in {b}. They trust you to give them a road no one can cut.",
		"The merchant families will pay for every milestone between {a} and {b}, but only for a road the House still holds when the campaign is decided.",
		"Caravans from {a} have been turned back twice on the way to {b}. The trading families ask for a road garrisoned end to end.",
		"{a} sends grain and {b} sends tools, and today both pay tolls to strangers. The trading families want that road under our banner.",
		"Our factors in {b} write that the way to {a} is no safer than it was. Make the road ours and they will trade again.",
	],
	"SEAT": [
		"The elders want {a} raised into a city fit to seat a cadet line. You are on the ground, so the House looks to you.",
		"A cadet line has waited three generations for a seat. The elders have chosen {a}. Make it a city worthy of them.",
		"{a} appears in our oldest landing reports as a market worth watching. The elders want it walled, fed and grown into a city.",
		"The elders promised a younger branch of the House a city of its own. They have chosen {a}: grow it for them.",
		"Our heralds already write {a} in the House's rolls. The elders want the town to deserve it: raise it into a city and keep it.",
	],
	"SURVEY": [
		"Our surveyors have staked their name on {a}. Garrison every acre so the Court's charts carry the House's name.",
		"The Court's cartographers will chart {a} under whoever holds all of it. The surveyors want that name to be ours.",
		"Our surveyors have pored over the Court's charts of {a} for years. Garrison it whole, so the charts carry our name.",
		"Whoever holds all of {a} will name it in the Court's charts. Our surveyors ask you to make sure that name is ours.",
		"The surveyors say {a} is small enough to hold and large enough to matter. They want every tile of it garrisoned.",
	],
	"DESERT": [
		"Our surveyors want {a} entered in the charts under the House's name. No one else will hold that sand for us. You can.",
		"Salvage crews say {a} eats their tracks by noon. The surveyors want garrisons there anyway, and the charts to say whose they are.",
		"Nothing grows in {a}, but the Court's charts do not care. The surveyors want the waste held and named for the House.",
		"The elders laughed when the surveyors asked for {a}. Hold it, and let the charts answer them.",
		"Every House that landed near {a} has skirted it. The surveyors ask you to be the one that stays.",
	],
	"TUNDRA": [
		"Our surveyors want {a} entered in the charts under the House's name. It is a hard posting, and the elders chose you for it.",
		"The frost in {a} takes banners and keeps the ground. The surveyors want our garrisons to keep it instead.",
		"Nobody fights over {a} until somebody holds it. The surveyors want that somebody to be the House.",
		"The surveyors marked {a} in the first landing reports and have asked after it ever since. Garrison the ice and they will stop asking.",
		"Ice remembers who stood on it. The surveyors want {a} to remember us.",
	],
	"METROPOLIS": [
		"The elders want three cadet lines seated on {a}, each in a city great enough to carry the House's name. Take the towns early, feed them, and keep the fighting away from their walls.",
		"Three cadet lines are waiting for seats, and the elders want all three on {a}. Grow 3 of its towns into Monumental Cities and hold them.",
		"The elders do not want a city on {a}. They want a province: three Monumental Cities, held together, carrying the House's name.",
	],
}

const RELIC_UNFOUND := [
	"Our scholars believe a Concordance installation sleeps near your landing. They ask you to find its beacon and keep it in House hands.",
	"The scholars caught a maintenance beacon in the landing reports, faint but steady. Find the installation it belongs to and garrison it.",
	"Our scholars have spent a fortune on Concordance machinery that never woke. They believe this one will. Find it and hold it.",
	"A Concordance installation lies somewhere near your landing. The scholars ask that our garrison be standing beside it when the Core comes to look.",
]
const RELIC_FOUND := [
	"Our scholars have heard of the beacon you found. They ask you to garrison the installation and keep it in House hands.",
	"The machinery was ready long before anyone came to wake it. The scholars want the House to be the one that does.",
	"Our scholars have spent a fortune on Concordance machinery that never woke. They believe this one will. Garrison it and hold it.",
	"The installation is found. The scholars ask that our garrison be standing beside it when the Core comes to look.",
]

const CORRECTION_LETTERS := [
	"{house} {offence}. The elders have lodged the grievance with the Court's heralds. It is yours to press: take an AFC they founded and hold it until the campaign is decided, so the Core sees the wrong answered.",
	"{house} {offence}. The Court's heralds have the grievance on record. Take an AFC {house} founded and hold it until the campaign is decided.",
	"The elders have not forgotten that {house} {offence}. Take an AFC they founded and keep it to the end, so the Core sees the wrong answered.",
]

const FALLBACK := {
	"CHARTER": "one market town", "SEAT": "this town", "SURVEY": "this landmass",
	"DESERT": "this waste", "TUNDRA": "this ice field", "METROPOLIS": "the landmass",
}


## FNV-1a with Math.imul, 32-bit (the web's `hash`).
static func hash_of(text: String) -> int:
	var value := 2166136261
	for i in text.length():
		value = ((value ^ text.unicode_at(i)) * 16777619) & 0xFFFFFFFF
	return value


static func _pick(list: Array, seed: String) -> String:
	return String(list[hash_of(seed) % list.size()])


## Why the House entrusted this charge to its leader, in the House's voice.
static func letter(charge: Dictionary) -> String:
	var targets: Array = charge.get("targets", [])
	var first: Variant = targets[0] if targets.size() > 0 else null
	var second: Variant = targets[1] if targets.size() > 1 else null
	var id := String(charge.get("id", ""))
	var kind := String(charge.get("kind", ""))
	if kind == "CORRECTION":
		var house := ChargeText.styled(String(first["name"]) if first != null else "the rival")
		return _pick(CORRECTION_LETTERS, id + ":letter").replace("{house}", house).replace("{offence}", _pick(CORRECTION_OFFENCES, id))
	if kind == "RELIC":
		return _pick(RELIC_FOUND if first != null else RELIC_UNFOUND, id + ":letter")
	if not LETTERS.has(kind):
		return ""
	var a := String(first["name"]) if first != null else String(FALLBACK[kind])
	var b := String(second["name"]) if second != null else "the other town"
	return _pick(LETTERS[kind], id + ":letter").replace("{a}", a).replace("{b}", b)
