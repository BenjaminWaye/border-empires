import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const COURT_WAGER_FIELD_ENTRY: ClientChangelogEntry = {
  createdAt: 1797112959432,
  introducedIn: "2026.12.12",
  title: "Court wager slider",
  why: "The Influence field in Move Against the Court was a bright white box that ignored the panel's style and stayed editable after the decree was used.",
  changes: [
    "Choose a wager now opens a brass slider from the minimum up to all the Influence you have, so phones no longer need the keyboard.",
    "The amount, the confirm button and a line showing the Domain Weight gained and Court Strength lowered all update as you drag. Cancel closes it without spending anything.",
    "When you can't wager, such as after today's decree, the card shows only the reason, with nothing to edit.",
    "Duke panel fields no longer turn into bright white boxes, and the side panels are fully opaque so the cards behind them no longer show through."
  ]
};
