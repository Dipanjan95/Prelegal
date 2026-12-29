/** Styles shared by different screens. */

export const LABEL_STYLE = "mb-1 block font-semibold";

export const INPUT_STYLE =
  "w-full rounded-sm border border-line bg-white px-3 py-2 text-base aria-invalid:border-2 aria-invalid:border-alert disabled:bg-desk disabled:text-muted";

const BUTTON = "rounded-sm px-5 font-semibold disabled:opacity-70";

export const SUBMIT_BUTTON_STYLE = `${BUTTON} bg-secondary py-3 text-white hover:bg-[#5f2e76]`;

export const SECONDARY_BUTTON_STYLE = `${BUTTON} border border-line bg-white py-2 hover:border-ink`;

export const DELETE_BUTTON_STYLE = `${BUTTON} bg-alert py-2 text-white hover:bg-[#8a1c15]`;

export const LINK_STYLE = "font-semibold underline underline-offset-2 hover:decoration-2";
