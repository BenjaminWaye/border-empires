import { traitOf } from "../rules/content.js";

type Face = { readonly leader: string; readonly skin: string; readonly hair: string; readonly style: "long" | "bun" | "crop" | "bald" | "hood" | "curls" | "cap" | "braid"; readonly brow: number; readonly beard?: boolean };

const FACES: Readonly<Record<string, Face>> = {
  verdant: { leader: "Ilex Sylvane", skin: "#c98f62", hair: "#3f5a2a", style: "long", brow: 1 },
  tidal: { leader: "Oda Merrow", skin: "#8a5a3c", hair: "#1b2a4a", style: "braid", brow: -2 },
  forge: { leader: "Brann Cindral", skin: "#e0a57e", hair: "#a33a1c", style: "crop", brow: -3, beard: true },
  builders: { leader: "Sera Aurelin", skin: "#f0c8a4", hair: "#c9952f", style: "bun", brow: 1 },
  engineers: { leader: "Tamsin Tessaly", skin: "#6f4630", hair: "#201530", style: "curls", brow: 0 },
  drovers: { leader: "Gant Orrick", skin: "#d99f7a", hair: "#4a2b20", style: "cap", brow: -3, beard: true },
  coastal: { leader: "Nerys Pelagor", skin: "#a8714a", hair: "#0f4f4a", style: "hood", brow: 0 },
  rangers: { leader: "Old Dunmar", skin: "#e8bd9a", hair: "#d8d2c4", style: "bald", brow: -1, beard: true }
};

const HAIR: Record<Face["style"], string> = {
  long: "M14 30C12 12 22 7 32 7s20 5 18 23l2 22H42V26c-6 0-14-2-18-7-2 5-4 6-4 8v25H12z",
  bun: "M16 28C15 14 23 10 32 10s17 4 16 18c-4-7-9-10-16-10s-12 3-16 10zM25 9a7 6 0 1 1 14 0a7 6 0 1 1-14 0z",
  crop: "M16 26c-1-13 7-18 16-18s18 5 16 18l-4-7-6 2-6-4-7 4-5-2z",
  bald: "M15 34c-3-4-2-9 0-12l3 3v9zM49 34c3-4 2-9 0-12l-3 3v9z",
  hood: "M10 60C8 20 18 5 32 5s24 15 22 55H45c4-14 4-24 2-31-3-8-8-12-15-12s-12 4-15 12c-2 7-2 17 2 31z",
  curls: "M12 28a7 7 0 0 1 5-12a8 8 0 0 1 11-7a9 9 0 0 1 13 1a8 8 0 0 1 8 9a7 7 0 0 1 3 10a5 5 0 0 1-5 6c0-9-5-14-15-14s-15 5-15 14a5 5 0 0 1-5-7z",
  cap: "M14 24C14 12 22 7 32 7s18 5 18 17l6 3H14z",
  braid: "M15 30C13 13 22 8 32 8s19 5 17 22c-3-8-9-11-17-12-8 1-14 4-17 12zM47 28l6 6-3 6 3 6-5 8-3-22z"
};

/** A small portrait of the House's leader. `mood` lifts or drops the mouth. */
export const portrait = (traitId: string, mood: "glad" | "calm" | "cross" = "calm", size = 44): HTMLElement => {
  const face = FACES[traitId] ?? FACES["builders"];
  const holder = document.createElement("span");
  holder.className = "face";
  holder.style.setProperty("--size", `${size}px`);
  if (!face) return holder;
  const { color } = traitOf(traitId);
  const brow = face.brow + (mood === "cross" ? -2 : mood === "glad" ? 2 : 0);
  const mouth = mood === "glad" ? "M25 45q7 7 14 0" : mood === "cross" ? "M26 47q6-4 12 0" : "M26 46q6 2 12 0";
  const beard = face.beard ? `<path d="M18 38c1 14 7 19 14 19s13-5 14-19c-4 4-8 5-14 5s-10-1-14-5z" fill="${face.hair}"/>` : "";
  // Every value here is one of this file's own constants, never text from play.
  holder.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="${color}"/><path d="M8 64c2-10 12-13 24-13s22 3 24 13z" fill="#2b1611"/><path d="M26 44h12v11q-6 5-12 0z" fill="${face.skin}"/><ellipse cx="32" cy="33" rx="15" ry="18" fill="${face.skin}"/>${beard}<path d="M22 ${28 + Math.max(0, brow) * -0.6}l8 ${-brow * 0.7}M42 ${28 + Math.max(0, brow) * -0.6}l-8 ${-brow * 0.7}" stroke="#2b1611" stroke-width="2.4" stroke-linecap="round"/><circle cx="26" cy="33" r="2.3" fill="#1c0f0b"/><circle cx="38" cy="33" r="2.3" fill="#1c0f0b"/><path d="${mouth}" stroke="#5a2418" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="${HAIR[face.style]}" fill="${face.hair}" fill-rule="evenodd"/></svg>`;
  return holder;
};

export const leaderOf = (traitId: string): string => FACES[traitId]?.leader ?? "";

export type Taunt = "flooded" | "outbid" | "bought" | "burned" | "struck" | "leader" | "leading" | "milestone" | "hurt" | "beaten" | "foiled";
const LINES: Record<Taunt, readonly string[]> = {
  flooded: ["Lovely view you have now. Very blue.", "I did say it was a basin.", "The sea wanted it more than you did.", "Think of it as a garden for fish."],
  outbid: ["You nearly had it. Nearly.", "Coins talk. Yours mumbled.", "I would have paid double.", "Next time, bid like you mean it."],
  bought: ["You left it empty. I took that as an invitation.", "A flag is not a plan.", "Fair price. Thank you kindly.", "I have better ideas for that ground."],
  struck: ["Nothing personal.", "Let us see you do it on half rations.", "Oh, was that yours?", "Business is business."],
  leader: ["Heavy is the head that leads.", "Nothing personal. You were winning.", "Someone had to slow you down.", "The view from the top looked too nice."],
  burned: ["It had such lovely trees, too.", "All that growing, for nothing.", "You can always start over.", "Pity. I liked that one."],
  leading: ["Do try to keep up.", "They are already drafting my statue.", "I hardly noticed the rest of you.", "This planet suits me.", "Is anyone else playing?", "Save your coins. Buy me a gift."],
  milestone: ["First. Write it down.", "History remembers who got there first.", "You were close, I am told.", "That one was always mine."],
  beaten: ["I was one day away. One day.", "Enjoy your little medal.", "I had the speech written already.", "That was meant to be mine."],
  foiled: ["You were awake. How tiresome.", "Tell your watchman I said a rude word.", "I was only looking. With a torch.", "Fine. Keep your trees."],
  hurt: ["I will remember that.", "Enjoy it while it lasts.", "Oh, we are doing this, are we?", "I hope you can swim."]
};
/** What only this House would say. Every other time it speaks, it uses these, so seven rivals don't sound like one. */
const OWN: Readonly<Record<string, Partial<Record<Taunt, string>>>> = {
  verdant: { flooded: "Even drowned roots feed something.", leading: "Listen. You can hear it growing for me.", milestone: "Slow roots, first fruit.", beaten: "I plant slowly. I do not forget.", hurt: "Trees have long memories. So have I.", outbid: "I had already chosen the seeds for it." },
  tidal: { flooded: "High tide. You were warned.", leading: "The current is with me.", milestone: "The tide got there first.", beaten: "The tide turns, you know.", hurt: "Water always comes back.", outbid: "Swept from under you." },
  forge: { flooded: "Hah! Steam everywhere!", leading: "Hot work. Good work.", milestone: "Struck while it was glowing.", beaten: "Hah! You are quick. I am hot.", hurt: "Now you have lit something.", outbid: "I burn coins for warmth." },
  builders: { flooded: "It will make a charming canal.", leading: "My towers can see your towers. Just.", milestone: "I have cut the ribbon already.", beaten: "But I had ordered the ribbon.", hurt: "I will be sending you the bill.", outbid: "My architects thank you." },
  engineers: { flooded: "Within expected tolerances.", leading: "The numbers were never in doubt.", milestone: "Ahead of schedule.", beaten: "A rounding error. It will not recur.", hurt: "Noted. Filed. Scheduled.", outbid: "I calculated your bid, plus one." },
  drovers: { flooded: "My lot dug that channel by hand.", leading: "Hard work. You should try it.", milestone: "Up before you were, that's all.", beaten: "Fair play. Won't happen twice.", hurt: "Right. Boots on, everyone.", outbid: "We needed the yard space." },
  coastal: { flooded: "A new harbour. How thoughtful.", leading: "Fair winds, and all of them mine.", milestone: "My ship came in.", beaten: "You sailed right past me. Rude.", hurt: "There are storms in your forecast.", outbid: "Everything has a price at my docks." },
  rangers: { flooded: "Saw that coming from the ridge.", leading: "Walked further than you, is all.", milestone: "My flag was there at sunrise.", beaten: "Stopped to look at the view. My mistake.", hurt: "I know where you camp.", outbid: "Best keep walking." }
};
/** The rival who landed nearest: what they say on arrival, and at the end if you beat them or they beat you. */
const NEIGHBOUR: Readonly<Record<string, readonly [string, string, string]>> = {
  verdant: ["Mind where you step. I have already planted there.", "Your trees grew truer than mine. This once.", "You planted. I grew. There is a difference."],
  tidal: ["I like you. I will flood you last.", "Well. I shall have to raise the sea.", "You should have built further uphill."],
  forge: ["Neighbour! Too cold for you? Give me a week.", "Hah! Beaten by the house next door!", "Come and warm your hands on my trophies."],
  builders: ["I do hope you won't spoil my view.", "Your skyline is better. I said it. Once.", "I will name a small street after you."],
  engineers: ["Hello. I have forecast your score. It is adequate.", "You were not in the model. You are now.", "Forecast confirmed. Good effort, neighbour."],
  drovers: ["That your lander? Bit close to my yard.", "You put a shift in. Credit where it's due.", "Told you. Bit close to my yard."],
  coastal: ["There will be sea between us soon enough.", "You had the wind today. Enjoy it.", "I'll send a boat when you're ready to concede."],
  rangers: ["Saw you land. Nice smoke. Everyone saw it.", "Didn't see you coming. That's rare.", "You were easy to follow, friend."]
};
export const neighbourSays = (traitId: string, when: "arrives" | "beaten" | "wins"): string => NEIGHBOUR[traitId]?.[when === "arrives" ? 0 : when === "beaten" ? 1 : 2] ?? "";
/** The leader speaks most mornings, so each has several things to say. */
const BOASTS: Readonly<Record<string, readonly string[]>> = {
  verdant: ["Listen. You can hear it growing for me.", "Another morning, another mile of green.", "Even my weeds are ahead of you.", "Sit down a while. My shade is free."],
  tidal: ["The current is with me.", "I rose in the night. Did you notice?", "All rivers end at my door.", "Can you swim? You may want to learn."],
  forge: ["Hot work. Good work.", "Smell that? That is progress. And sulphur.", "I slept two hours. It was too many.", "Come closer. It is warm at the top."],
  builders: ["My towers can see your towers. Just.", "I have run out of plinths.", "Do wave. I am on the ninth floor.", "I named a fountain after myself today."],
  engineers: ["The numbers were never in doubt.", "I checked your figures. I am sorry.", "Everything is on schedule. Especially me.", "I have begun drafting the victory report."],
  drovers: ["Hard work. You should try it.", "My herd has a better view than you.", "We were done by breakfast.", "Mind the mud. It is all mine."],
  coastal: ["Fair winds, and all of them mine.", "Business is good. Business is very good.", "I could lend you something. At a rate.", "Three ships in, none of them yours."],
  rangers: ["Walked further than you, is all.", "From up here you look quite small.", "I left tracks. You could follow them.", "Quiet night. Good hunting."]
};
export const tauntOf = (kind: Taunt, day: number, traitId: string, house: number): string => {
  const boasts = kind === "leading" ? BOASTS[traitId] : undefined;
  if (boasts) return boasts[(day + house) % boasts.length] ?? "";
  const own = OWN[traitId]?.[kind];
  return own && (day + house) % 2 === 0 ? own : LINES[kind][day % LINES[kind].length] ?? "";
};

/** What a gentle neighbour says at the door. */
const GIFTS: Readonly<Record<string, string>> = {
  verdant: "Cuttings from my own garden. Talk to them. They pretend not to listen.",
  tidal: "Take these. The sea always gives something back, so I thought I would too.",
  forge: "I was told neighbours bring something. I don't bake.",
  builders: "A little housewarming present. Your lander has such brave curtains.",
  engineers: "I calculated the ideal gift. This is it, within four percent.",
  drovers: "Fell off a wagon. Our wagon. Don't ask.",
  coastal: "Trade you these for a wave next time you pass the harbour.",
  rangers: "Saw you were new. Nobody should start a planet on an empty stomach."
};
export const giftWords = (traitId: string): string => GIFTS[traitId] ?? "Welcome, neighbour.";
