import { latinizeLookalikes } from "@/lib/homoglyphs";

/**
 * Text as react-pdf should lay it out.
 *
 * react-pdf's line breaker (@react-pdf/textkit) splits text into words at
 * ASCII spaces, then treats every place where two pieces of one word meet
 * as a hyphenation point: it may break the line there and draws a "-" at the
 * end of the line when it does. fonts.ts turns real hyphenation off, so the
 * only such places left are boundaries between text runs — and runs are
 * split wherever the Unicode script or text direction changes. A Cyrillic
 * or Greek look-alike inside a Latin word ("mаnagement" with Cyrillic "а",
 * reproduced: QA's "ma / nagement", "C / ommitlint", "T / ypeScript") or an
 * invisible format character made a break point in the middle of the word.
 * The same rule fires after a word followed by two spaces (the gap isn't a
 * single " " syllable), leaving a stray "-" at a line end.
 *
 * So, before layout:
 * - compose characters (NFC), so "e" + combining acute is the single "é"
 *   the fonts carry;
 * - drop format characters (\p{Cf}: zero-width space/joiners, word joiner,
 *   BOM, soft hyphen, bidi marks and isolates, invisible operators) and any
 *   combining mark left over (\p{M}: variation selectors, the grapheme
 *   joiner, marks with no precomposed form) — none of them draws anything
 *   the Latin-only PDF fonts can show;
 * - drop U+FFFC, the object-replacement placeholder;
 * - put Cyrillic/Greek look-alikes inside Latin words back to Latin
 *   (lib/homoglyphs.ts) — whole Cyrillic or Greek words are left alone;
 * - collapse runs of ASCII spaces to one, as the HTML preview does.
 */
const INVISIBLE = /[\p{Cf}\p{M}\uFFFC]/gu;
const SPACE_RUN = / {2,}/g;

export function pdfText(value: string): string {
  return latinizeLookalikes(value.normalize("NFC").replace(INVISIBLE, "").replace(SPACE_RUN, " "));
}

/** Keys whose values are not text to lay out. */
const NOT_TEXT = new Set(["photo", "templateId"]);

/** `value` with pdfText applied to every string inside it (objects and
 * arrays copied, everything else as is). */
export function withPdfText<T>(value: T): T {
  if (typeof value === "string") return pdfText(value) as T;
  if (Array.isArray(value)) return value.map(withPdfText) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = NOT_TEXT.has(key) ? item : withPdfText(item);
    return out as T;
  }
  return value;
}

/** Separator for a list set inline as one line of text ("React  ·  Expo").
 * Plain double spaces around the dot would be a hyphenation point to
 * react-pdf (see above); no-break spaces keep the same look, and the one
 * ASCII space after the dot is the only place the line may break, so a line
 * never starts with the dot. */
export const INLINE_LIST_SEPARATOR = "\u00A0\u00A0·\u00A0 ";
