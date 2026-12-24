import { numberToWords } from "./numberWords";

/** Holds an AI rewrite to what the person wrote. The prompts already say
 * "rephrase only", but models still slip in a "by 40%", a "team of 5" or a
 * "Kubernetes" the person never mentioned. Those read as the person's own
 * claims on a resume, so each one is checked against the original text
 * before the rewrite is applied:
 *
 * - Numbers (digits, "5k", "2 million", "forty", "thirty-one"): each value
 *   in the rewrite must appear somewhere in the original. "40%" and
 *   "40 percent" are the same value; "5,000" and "5k" too.
 * - Names and tech terms: a capitalised word that isn't starting a sentence
 *   ("Kubernetes", "Google"), or anything that looks like a term wherever it
 *   is ("AWS", "GraphQL", "Node.js", "C++", "EC2"), must appear in the
 *   original, ignoring case, punctuation and a plural "s". A word that only
 *   changed case, or an ordinary word starting a sentence, passes. */

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, thousand: 1e3, million: 1e6, billion: 1e9 };

/** "two" → 2 … "ninety-nine" → 99. "one" stays out of what a rewrite can be
 * caught adding: "one of the", "one-page" aren't counts. */
const NUMBER_WORDS = new Map<string, number>();
for (let n = 1; n < 100; n++) NUMBER_WORDS.set(numberToWords(n), n);

const DIGITS =
  /(?<![\p{L}\p{N}.])[$€£₹]?(\d+(?:[.,]\d+)*)(?:(k|m|b)(?![\p{L}\p{N}])|\s+(thousand|million|billion)\b)?(?:\s?%|\s+percent\b)?/giu;
const WORD_NUMBERS = /\b([a-z]+(?:-[a-z]+)?)\b(?:\s+(thousand|million|billion)\b)?(?:\s+percent\b)?/gi;

interface NumberClaim {
  text: string;
  value: number;
}

function numbersIn(text: string, includeOne: boolean): NumberClaim[] {
  const found: NumberClaim[] = [];
  for (const match of text.matchAll(DIGITS)) {
    const raw = match[1];
    // "1,200" is a thousands separator; "1,5" (a European decimal) is rare
    // enough on an English resume to read the same way.
    const base = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, "") : raw.replace(/,/g, "."));
    if (!Number.isFinite(base)) continue;
    const scale = SCALE[(match[2] ?? match[3] ?? "").toLowerCase()] ?? 1;
    found.push({ text: match[0].trim(), value: base * scale });
  }
  for (const match of text.matchAll(WORD_NUMBERS)) {
    // "thirty-one" is one number; "two-week" is two, then a word.
    const word = match[1].toLowerCase();
    const n = NUMBER_WORDS.get(word) ?? NUMBER_WORDS.get(word.split("-")[0]);
    if (n === undefined || (n === 1 && !includeOne)) continue;
    const scale = SCALE[(match[2] ?? "").toLowerCase()] ?? 1;
    found.push({ text: match[0].trim(), value: n * scale });
  }
  return found;
}

/** How a term is compared: lower case, letters and digits (plus the + and #
 * of C++ and C#), and no plural "s". */
function termKey(token: string): string {
  const key = token
    .toLowerCase()
    .replace(/['’]s$/, "")
    .replace(/[^\p{L}\p{N}+#]/gu, "");
  return key.length > 3 && key.endsWith("s") ? key.slice(0, -1) : key;
}

/** Each word as written, with the punctuation around it trimmed (".NET",
 * "C++" and "C#" keep theirs) and whether it starts a sentence. */
function tokens(text: string): { word: string; sentenceStart: boolean }[] {
  const out: { word: string; sentenceStart: boolean }[] = [];
  let sentenceStart = true;
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    const word = raw
      .replace(/^[^\p{L}\p{N}.#+]+/u, "")
      .replace(/^\.(?!\p{L})/u, "")
      .replace(/[^\p{L}\p{N}+#]+$/u, "")
      .replace(/['’]s$/, "");
    if (word) out.push({ word, sentenceStart });
    // A bullet-like line break, a full stop, or a colon starts the next one.
    sentenceStart = /[.!?:;•]["'’”)]*$/.test(raw) || /^[-–—•*]$/.test(raw) || (!word && sentenceStart);
  }
  return out;
}

/** Whether a word names something (a tool, a company, a title) rather than
 * being an ordinary word. */
function isTerm(part: string, sentenceStart: boolean): boolean {
  if (!/\p{L}/u.test(part)) return false;
  if (/\p{N}/u.test(part)) return true; // EC2, S3, Python3
  if (/^(\p{Ll}\.)+\p{Ll}?$/u.test(part)) return false; // e.g, i.e
  if (/[.+#]/.test(part)) return true; // Node.js, C++, C#, .NET
  if (/^.+\p{Lu}/u.test(part)) return true; // AWS, GraphQL, iOS
  if (sentenceStart) return false;
  return /^\p{Lu}/u.test(part) && part !== "I";
}

/** Every form a word of the original can be matched by: the whole word, its
 * pieces ("React.js" → react, js) and each pair of neighbours ("Node JS"). */
function sourceKeys(sources: string[]): Set<string> {
  const keys = new Set<string>();
  for (const source of sources) {
    const words = tokens(source).map((t) => t.word);
    words.forEach((word, i) => {
      keys.add(termKey(word));
      for (const piece of word.split(/[-/.–—]/)) keys.add(termKey(piece));
      if (i > 0) keys.add(termKey(words[i - 1] + word));
    });
  }
  keys.delete("");
  return keys;
}

/** What the rewrite claims that none of `sources` (the person's own text
 * and the context they gave, such as the role or the project's tools)
 * says: each new number and each new name or term, as written in the
 * rewrite. Empty when the rewrite only rephrases. */
export function findUngroundedClaims(rewrite: string, sources: string[]): string[] {
  const claims: string[] = [];
  const add = (claim: string) => {
    if (!claims.includes(claim)) claims.push(claim);
  };

  const known = new Set(sources.flatMap((source) => numbersIn(source, true).map((n) => n.value)));
  for (const n of numbersIn(rewrite, false)) if (!known.has(n.value)) add(n.text);

  const keys = sourceKeys(sources);
  for (const { word, sentenceStart } of tokens(rewrite)) {
    if (keys.has(termKey(word))) continue;
    const parts = word.split(/[-/–—]/).filter(Boolean);
    const unknown = parts.filter((part, i) => isTerm(part, sentenceStart && i === 0) && !keys.has(termKey(part)));
    // Numbers were checked above; "5k", "10x" or "3rd" isn't also a term.
    if (unknown.some((part) => !/^\d+(?:[.,]\d+)*\p{L}{1,2}$/u.test(part))) add(word);
  }
  return claims;
}

const quoteList = (claims: string[]) => {
  const shown = claims.slice(0, 3).map((c) => `“${c}”`);
  return shown.join(", ") + (claims.length > 3 ? "…" : "");
};

/** The toast when a whole rewrite is turned down. */
export function rejectedRewriteMessage(claims: string[]): string {
  return `The AI rewrite added details that aren't in your text (${quoteList(claims)}), so your text wasn't changed. If they're true, add them yourself.`;
}

/** The toast when some rewritten points were swapped back. */
export function partialRewriteMessage(claims: string[], kept: number): string {
  const points = kept === 1 ? "that point was" : `those ${kept} points were`;
  return `The AI added details that aren't in your text (${quoteList(claims)}), so ${points} kept as you wrote ${kept === 1 ? "it" : "them"}.`;
}

/** A rewritten summary, description or paragraph: used only when everything
 * it says is in the original; otherwise `text` is null and the original
 * stays. One sentence can't be dropped safely, since it may be the only
 * place a real point of the person's survived the rewrite. */
export function groundTextRewrite(
  original: string,
  rewrite: string,
  context: string[] = [],
): { text: string | null; claims: string[] } {
  const claims = findUngroundedClaims(rewrite, [original, ...context]);
  return { text: claims.length > 0 ? null : rewrite, claims };
}

/** Rewritten bullets. When the rewrite kept one bullet per original, each
 * bullet that adds something goes back to the person's own wording and the
 * rest stay rewritten. When the count changed there's no telling which
 * point became which, so any added claim turns the whole rewrite down.
 * `bullets` is null when nothing of the rewrite is left to apply. */
export function groundBulletsRewrite(
  original: string[],
  rewrite: string[],
  context: string[] = [],
): { bullets: string[] | null; claims: string[]; kept: number } {
  const sources = [...original, ...context];
  const perBullet = rewrite.map((bullet) => findUngroundedClaims(bullet, sources));
  const claims = [...new Set(perBullet.flat())];
  if (claims.length === 0) return { bullets: rewrite, claims, kept: 0 };
  if (rewrite.length !== original.length) return { bullets: null, claims, kept: original.length };
  const kept = perBullet.filter((c) => c.length > 0).length;
  if (kept === rewrite.length) return { bullets: null, claims, kept };
  return { bullets: rewrite.map((bullet, i) => (perBullet[i].length > 0 ? original[i] : bullet)), claims, kept };
}
