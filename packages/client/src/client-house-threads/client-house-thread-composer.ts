import { HOUSE_MESSAGE_MAX_LENGTH } from "@border-empires/shared";

// The thread composer's length counter and too-long note. The textarea has no maxlength: that quietly dropped the end
// of a long paste, and a phone keyboard's clipboard chip or dictation fires no paste event to warn on. Run 7
// (diplomat) lost the end of a long letter that way. Now nothing is cut: the note says how much to trim, and Send
// waits until it fits.

/** "n/280" over Send. */
export const houseMessageCountText = (length: number): string => `${length}/${HOUSE_MESSAGE_MAX_LENGTH}`;

/** Why a message is too long to send, or undefined when it fits. */
export const houseMessageTooLong = (length: number): string | undefined =>
  length > HOUSE_MESSAGE_MAX_LENGTH ? `Too long to send: cut ${length - HOUSE_MESSAGE_MAX_LENGTH}.` : undefined;

/** Redraws the count, the note and Send from the box's text. Call after setting `value`. */
export const syncHouseMessageCount = (input: HTMLTextAreaElement): void => {
  const form = input.closest("form");
  if (!form) return;
  const length = input.value.length;
  const tooLong = houseMessageTooLong(length);
  const count = form.querySelector<HTMLElement>("[data-v2-thread-count]");
  if (count) {
    count.textContent = houseMessageCountText(length);
    count.classList.toggle("v2h-count-full", length >= HOUSE_MESSAGE_MAX_LENGTH);
  }
  const note = form.querySelector<HTMLElement>("[data-v2-thread-too-long]");
  if (note) {
    note.hidden = !tooLong;
    note.textContent = tooLong ?? "";
  }
  const send = form.querySelector<HTMLButtonElement>("[data-v2-thread-send]");
  if (send) send.disabled = tooLong !== undefined;
};

/** Keeps the count, note and Send current. Bind once per textarea. */
export const bindHouseMessageCount = (input: HTMLTextAreaElement): void => {
  input.addEventListener("input", () => syncHouseMessageCount(input));
  syncHouseMessageCount(input);
};
