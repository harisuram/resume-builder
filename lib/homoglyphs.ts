/**
 * Cyrillic and Greek letters that look exactly like Latin ones. Some PDF
 * exports (and text copied out of them) put them inside otherwise Latin
 * words: "Jаvа" with Cyrillic "а", "RВАС", "TуpeScript". They read the same,
 * but they aren't the same text: "Jаvа" never matched the skill "Java", and
 * react-pdf starts a new text run wherever the script changes inside a word,
 * which it may break a line at — "ma / nagement", "C / ommitlint", only in
 * the narrower columns where such breaks get used.
 */
const LOOKALIKES: Record<string, string> = {
  // Cyrillic capitals
  "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T", "Х": "X",
  "У": "Y", "І": "I", "Ј": "J", "Ѕ": "S", "Ԛ": "Q", "Ԝ": "W", "Ү": "Y", "Ӏ": "I",
  // Cyrillic small
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ј": "j", "ѕ": "s",
  "ԁ": "d", "һ": "h", "ԛ": "q", "ԝ": "w", "ӏ": "l", "ѵ": "v", "ү": "y",
  // Greek capitals
  "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O", "Ρ": "P",
  "Τ": "T", "Υ": "Y", "Χ": "X",
  // Greek small
  "ο": "o", "ν": "v", "ι": "i", "ρ": "p", "κ": "k", "υ": "u",
};

const LETTER_RUN = /[\p{L}\p{M}]+/gu;
const LATIN = /\p{Script=Latin}/u;
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKALIKES).join("")}]`, "gu");

/** Latin look-alikes put back to Latin inside words that are otherwise
 * Latin. A word written wholly in Cyrillic or Greek ("Москва", "Αθήνα") is
 * left alone: only a word mixing Latin letters with look-alikes changes. */
export function latinizeLookalikes(text: string): string {
  if (!/[\u0370-\u03ff\u0400-\u052f]/.test(text)) return text;
  return text.replace(LETTER_RUN, (word) =>
    LATIN.test(word) ? word.replace(LOOKALIKE, (ch) => LOOKALIKES[ch] ?? ch) : word,
  );
}
