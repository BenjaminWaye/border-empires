class_name FlowLore
extends RefCounted
## The lore line under the "Securing session" card and the reconnect banner
## (client-login-lore-quotes/client-login-lore-quotes.ts and its style): one
## quote per launch, picked by the clock.

const SABLE := "Duke Alvra Sable, The Sable Recollections"
const QUOTES := [
	["To hold nothing is to owe everything.", "The Writ of Sectors"],
	["The Court had decided it was time for another game.", SABLE],
	["Everything you hold starts, from the moment you hold it, to attract attention you did not ask for.", SABLE],
	["A Duke's debts are never called paid. Only refinanced.", SABLE],
	["I did not seek a coalition. My accountant built one for me.", SABLE],
	["Other Dukes stopped congratulating me and started asking careful questions about my intentions.", SABLE],
	["The Bleed does not hate you. It does not know you exist.", SABLE],
	["The Court forgot us for generations. Now it wants us back.", "A town elder beyond the Core"],
	["Burn fuel. Aether is what brings the Wardens.", "A mechanic beyond the Core"],
	["The Houses came to win a world. We were already living on it.", "A farmer beyond the Core"],
	["They call it opening a Sector. We called it home.", "A harbour master beyond the Core"],
	["We were ordered to disband. We refused.", "A soldier in an Insurgent camp"],
	["Crystal is aether asleep in the rock. Refining wakes it.", "House refinery manual"],
	["The World Engine crossed the stars in seconds. We lost it fighting over who should own it.", "Court histories"],
	["The Wardens were built to hunt the Bleed. Then they turned on everything built with aether.", "Court histories"],
]

static var _picked := -1


static func quote() -> Array:
	if _picked < 0:
		_picked = int(absf(Time.get_unix_time_from_system() * 1000.0)) % QUOTES.size()
	return QUOTES[_picked]


## The figure: a hairline, the quote in italics, the source at the right.
static func figure(rule: Color, ink: Color, caption: Color, top_gap := 4) -> Control:
	var entry := quote()
	var column := FlowKit.column(3)
	var line := ColorRect.new()
	line.color = rule
	line.custom_minimum_size.y = 1
	column.add_child(FlowKit.pad(line, 0, top_gap, 0, 5))
	var words := FlowKit.wrap(FlowKit.text("“%s”" % entry[0], FlowKit.spectral_italic, 12, ink))
	words.add_theme_constant_override("line_spacing", 2)
	column.add_child(words)
	var source := FlowKit.wrap(FlowKit.text("— %s" % entry[1], FlowKit.spectral, 11, caption))
	source.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	column.add_child(source)
	return column
