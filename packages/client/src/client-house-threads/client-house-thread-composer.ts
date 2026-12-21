import { HOUSE_MESSAGE_MAX_LENGTH } from "@border-empires/shared";

// The thread composer's length counter and paste note. The textarea's maxlength stops typing at the limit and
// quietly drops the rest of a paste; Run 7 (diplomat) lost the end of a long letter that way with no sign of it.

/** "n/280" over Send. */
export const houseMessageCountText = (length: number): string => `${length}/${HOUSE_MESSAGE_MAX_LENGTH}`;

/** Shown under the composer when a paste didn't fit. */
export const HOUSE_MESSAGE_CLIPPED_NOTE = `Paste cut to ${HOUSE_MESSAGE_MAX_LENGTH} characters.`;

/** True when pasting `pastedLength` characters over the selection leaves some out (maxlength drops them). */
export const houseMessagePasteClips = (input: { valueLength: number; selectionLength: number; pastedLength: number }): boolean =>
  input.valueLength - input.selectionLength + input.pastedLength > HOUSE_MESSAGE_MAX_LENGTH;

/** Redraws the count from the box's text; the note stays only while the box is full. Call after setting `value`. */
export const syncHouseMessageCount = (input: HTMLTextAreaElement): void => {
  const form = input.closest("form")?.parentElement ?? document;
  const count = form.querySelector<HTMLElement>("[data-v2-thread-count]");
  const length = input.value.length;
  if (count) {
    count.textContent = houseMessageCountText(length);
    count.classList.toggle("v2h-count-full", length >= HOUSE_MESSAGE_MAX_LENGTH);
  }
  const clip = form.querySelector<HTMLElement>("[data-v2-thread-clip]");
  if (clip && length < HOUSE_MESSAGE_MAX_LENGTH) clip.hidden = true;
};

/** Keeps the count current and flags a paste that was cut. Bind once per textarea. */
export const bindHouseMessageCount = (input: HTMLTextAreaElement): void => {
  input.addEventListener("input", () => syncHouseMessageCount(input));
  input.addEventListener("paste", (event) => {
    const pasted = event.clipboardData?.getData("text") ?? "";
    const selectionLength = Math.abs((input.selectionEnd ?? 0) - (input.selectionStart ?? 0));
    if (!houseMessagePasteClips({ valueLength: input.value.length, selectionLength, pastedLength: pasted.length })) return;
    const clip = (input.closest("form")?.parentElement ?? document).querySelector<HTMLElement>("[data-v2-thread-clip]");
    if (clip) clip.hidden = false;
  });
  syncHouseMessageCount(input);
};
