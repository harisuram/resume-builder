/** Which AI the site offers, switched with two settings instead of code:
 *
 * - `AI_PROVIDERS` (server, read on every request): the free providers the
 *   free chain tries, in order. Default `groq,mistral`. `mistral,groq` swaps
 *   the order, `groq` uses Groq alone, and an empty value turns free AI off.
 *   A provider without its API key is skipped either way.
 * - `NEXT_PUBLIC_AI_OPTIONS` (browser, fixed at `next build`): what people
 *   can pick. Default `free,own`. `free` hides the own-key option, `own`
 *   offers only an own key, and an empty value removes the AI buttons
 *   (built-in suggested points and the offline import reader still work).
 *
 * An unknown word is ignored, so a typo can't switch everything off. */

export type FreeProvider = "groq" | "mistral";
export type AiOption = "free" | "own";

const DEFAULT_PROVIDERS: FreeProvider[] = ["groq", "mistral"];
const DEFAULT_OPTIONS: AiOption[] = ["free", "own"];

/** A comma list of known words, in order, without repeats. Unset means the
 * default; an empty value means none. */
function parseList<T extends string>(value: string | undefined, known: readonly T[], fallback: T[]): T[] {
  if (value === undefined) return fallback;
  const words = value
    .split(",")
    .map((word) => word.trim().toLowerCase())
    .filter((word): word is T => (known as readonly string[]).includes(word));
  return [...new Set(words)];
}

/** The free chain's providers, in the order they're tried. */
export function freeProviders(value: string | undefined): FreeProvider[] {
  return parseList(value, ["groq", "mistral"], DEFAULT_PROVIDERS);
}

/** What the browser offers. Written as one literal `process.env` read: that's
 * the only form Next.js copies into the browser bundle at build time. */
export function aiOptions(): AiOption[] {
  return parseList(process.env.NEXT_PUBLIC_AI_OPTIONS, ["free", "own"], DEFAULT_OPTIONS);
}
