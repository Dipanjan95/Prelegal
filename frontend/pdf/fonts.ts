import { Font } from "@react-pdf/renderer";

export const PDF_FONT = "Noto Sans";

/** Longer words are broken to fit narrow columns, such as notice addresses. */
const LONGEST_UNBROKEN_WORD = 24;

/**
 * Splits a long word after punctuation, or anywhere if that is not enough. No
 * hyphens are added, because one in an email address would change its meaning.
 */
function splitLongWord(word: string) {
  if (word.length <= LONGEST_UNBROKEN_WORD) return [word];
  const parts = (word.match(/[^/.@_-]*[/.@_-]+|[^/.@_-]+/g) ?? [word]).flatMap(
    (part) => (part.length <= LONGEST_UNBROKEN_WORD ? [part] : [...part]),
  );
  // The last part stays a plain string. Otherwise react-pdf would also break
  // the line between this word and any punctuation that follows it.
  const lastPart = parts.pop()!;
  return [...parts.map((string) => ({ string, hyphen: null })), lastPart];
}

/** Registers the PDF fonts from a URL path, or a directory when testing. */
export function registerFonts(location: string) {
  Font.register({
    family: PDF_FONT,
    fonts: [
      { src: `${location}/NotoSans-Regular.ttf`, fontWeight: "normal" },
      { src: `${location}/NotoSans-Bold.ttf`, fontWeight: "bold" },
    ],
  });

  Font.registerHyphenationCallback(splitLongWord);
}
