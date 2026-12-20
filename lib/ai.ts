import { aiOptions } from "./aiConfig";
import { currentOwnKey, type OwnKeySettings } from "./aiSource";
import type { CoverLetterInput } from "./aiTasks";

/** Why a rewrite failed. The server sends one of these as `code`; the
 * browser adds `offline` and `throttled` from what it sees itself. */
export type AiErrorCode =
  | "invalid"
  | "not_configured"
  | "unreachable"
  | "offline"
  | "busy"
  | "unavailable"
  | "incomplete"
  | "too_long"
  | "malformed"
  | "throttled"
  | "quota"
  | "key_missing"
  | "key_invalid"
  | "key_limit"
  | "key_model"
  | "refused";

/** What the toast says for each failure: what happened and what to do next.
 * Every one that leaves the text alone says so, since the rewrite replaces
 * the field in place. */
export const AI_MESSAGES: Record<AiErrorCode, string> = {
  invalid: "There's nothing to rewrite yet. Add some text first, then try the AI rewrite.",
  not_configured: "AI rewrite isn't available right now. Your text wasn't changed, so keep editing it yourself.",
  unreachable: "Couldn't reach the AI service. Check your connection and try again. Your text wasn't changed.",
  offline: "You're offline. Reconnect to the internet, then try the AI rewrite again. Your text wasn't changed.",
  busy: "The AI service is busy right now. Try again in a minute. Your text wasn't changed.",
  unavailable: "The AI rewrite didn't work this time. Try again in a moment. Your text wasn't changed.",
  incomplete: "The AI couldn't finish this rewrite. Try again, or shorten the text a little. Your text wasn't changed.",
  too_long: "This is too long for the AI to rewrite in one go. Shorten it a little and try again.",
  malformed: "The AI sent back a rewrite it couldn't use. Try again. Your text wasn't changed.",
  throttled: "You're rewriting quickly. Wait a minute, then try again. Your text wasn't changed.",
  quota: "The free AI rewrite limit is used up. Try another writing tool, or polish this section yourself.",
  key_missing: "Add your AI key in AI settings first. Your text wasn't changed.",
  key_invalid: "Your AI key wasn't accepted. Check it in AI settings. Your text wasn't changed.",
  key_limit:
    "Your AI provider's limit or credit ran out. Check your account with them, or switch to free AI in AI settings. Your text wasn't changed.",
  key_model: "Your AI provider doesn't offer that model on your account. Pick another in AI settings. Your text wasn't changed.",
  refused: "Your AI provider declined to rewrite this. Your text wasn't changed.",
};

/** A rewrite that failed, with the reason callers can branch on. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly code: AiErrorCode,
    /** True when it came from the person's own key, so it's theirs to fix
     * and must never fall back to the free chain's handling. */
    readonly ownKey = false,
  ) {
    super(message);
    this.name = "AiError";
  }
}

/** Thrown when the shared free AI quota is exhausted — callers use this to
 * hide the feature instead of surfacing it as a one-off failure. */
export class AiLimitError extends AiError {
  constructor(message: string = AI_MESSAGES.quota) {
    super(message, "quota");
    this.name = "AiLimitError";
  }
}

export { AI_BACKOFF_MS, AI_LIMITED_UNTIL_KEY } from "./aiSource";

/** Shown when Groq's shared free quota refuses another rewrite. */
export const AI_LIMIT_MESSAGE = AI_MESSAGES.quota;

export interface OptimizeBulletsInput {
  role: string;
  company: string;
  bullets: string[];
}

export interface OptimizeProjectInput {
  name: string;
  description: string;
  technologies?: string[];
}

export type EnhanceLetterInput = CoverLetterInput;

const isAiErrorCode = (value: unknown): value is AiErrorCode =>
  typeof value === "string" && Object.hasOwn(AI_MESSAGES, value);

/** Turns a failed /api/* response into an AiError. A 429 is only the shared
 * quota when the server says so — our own per-minute throttle also answers
 * 429, and treating that as "limit used up" hid the button for hours after a
 * few quick clicks. */
export async function aiErrorFromResponse(res: Response): Promise<AiError> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
  const code: AiErrorCode = isAiErrorCode(body?.code) ? body.code : res.status === 429 ? "quota" : "unavailable";
  const message = typeof body?.error === "string" && body.error ? body.error : AI_MESSAGES[code];
  return code === "quota" ? new AiLimitError(message) : new AiError(message, code);
}

/** A fetch that never reached the server: offline, or the network dropped. */
export function aiNetworkError(): AiError {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return new AiError(AI_MESSAGES[offline ? "offline" : "unreachable"], offline ? "offline" : "unreachable");
}

/** The person's own key for this request, or null when the free chain
 * answers. A chosen key that this visit doesn't have can't run anything. */
export function ownKeyForRequest(): OwnKeySettings | null {
  const own = currentOwnKey();
  if (!own) return null;
  if (!own.ready) throw new AiError(AI_MESSAGES.key_missing, "key_missing", true);
  return own;
}

async function postOptimize(body: unknown): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw aiNetworkError();
  }
  if (!res.ok) throw await aiErrorFromResponse(res);
  return (await res.json()) as Record<string, unknown>;
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isBullets = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every((b) => typeof b === "string");

/** Sends one rewrite request: to the person's own provider when they chose a
 * key (checked and prompted in the browser, loaded only then), otherwise to
 * the free chain at /api/optimize. Both get the same body and rules. */
async function runAi<T>(body: { kind?: string } & Record<string, unknown>, field: string, isValid: (value: unknown) => value is T): Promise<T> {
  if (aiOptions().length === 0) throw new AiError(AI_MESSAGES.not_configured, "not_configured");
  const own = ownKeyForRequest();
  const answer = own
    ? await (await import("./ownKeyAi")).runOwnKeyRequest(body, own)
    : (await postOptimize(body))[field];
  if (!isValid(answer)) throw new AiError(AI_MESSAGES.malformed, "malformed", Boolean(own));
  return answer;
}

/** Rewrites one experience entry's bullets for ATS-friendliness. */
export function optimizeExperienceBullets({ role, company, bullets }: OptimizeBulletsInput): Promise<string[]> {
  return runAi({ role, company, bullets }, "bullets", isBullets);
}

/** Asks the AI for up to 20 bullet ideas for a role. Nothing the user wrote is
 * sent or changed; they pick which ones to add. */
export function suggestExperienceBullets({ role, company }: { role: string; company?: string }): Promise<string[]> {
  return runAi({ kind: "suggest", role, company }, "bullets", isBullets);
}

/** Rewrites the professional summary the same way as experience bullets. */
export function optimizeSummary(summary: string): Promise<string> {
  return runAi({ kind: "summary", summary }, "summary", isText);
}

/** Rewrites one project's description the same way as the summary. */
export function optimizeProjectDescription({ name, description, technologies = [] }: OptimizeProjectInput): Promise<string> {
  return runAi({ kind: "project", name, description, technologies }, "description", isText);
}

/** Rewrites one cover letter paragraph the same way as the summary, keeping
 * the first-person voice a letter needs. `section` says what the paragraph is
 * for; `position` and `company` give the AI context without inventing any. */
export function enhanceCoverLetterParagraph(input: EnhanceLetterInput): Promise<string> {
  return runAi({ kind: "coverLetter", ...input }, "text", isText);
}
