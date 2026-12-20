import { AI_MESSAGES, type AiErrorCode } from "./ai";
import { freeProviders } from "./aiConfig";
import { aiRequest, chatCompletionBody, GROQ_URL, MISTRAL_URL, type AiTask } from "./aiTasks";

/** Shared AI rewrite used by the Next.js `next dev` route and the Cloudflare
 * Worker. The API keys never reach the browser.
 * Every provider here is a free tier: when one runs out it refuses with a 429,
 * and the next one in the chain answers instead. */

export const DEFAULT_MODEL = "openai/gpt-oss-120b";
/** Groq limits each model separately, so each one is its own free allowance. */
export const GROQ_FALLBACK_MODELS = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"] as const;
/** Standard models on purpose: Mistral's training opt-out doesn't cover Labs
 * or Preview models. The free plan allows the Ministral models (Small and
 * Medium answer 0 requests a minute there), each with its own limit. */
export const DEFAULT_MISTRAL_MODEL = "ministral-14b-latest";
export const MISTRAL_FALLBACK_MODELS = ["ministral-8b-latest"] as const;

export interface OptimizeEnv {
  /** Which free providers run, in order (see lib/aiConfig.ts). */
  AI_PROVIDERS?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  MISTRAL_API_KEY?: string;
  MISTRAL_MODEL?: string;
}

/** A failed rewrite: the HTTP status, a stable `code` the browser branches on,
 * and the user-facing `error` message shown in the toast. */
export interface AiFailure {
  status: number;
  code: AiErrorCode;
  error: string;
}

const fail = (status: number, code: AiErrorCode, error: string = AI_MESSAGES[code]): AiFailure => ({ status, code, error });

export function failureResponse(failure: AiFailure): Response {
  return jsonResponse({ error: failure.error, code: failure.code }, failure.status);
}

export function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export interface AiChatOptions<T> {
  temperature?: number;
  maxCompletionTokens?: number;
  /** Setup hint logged (never shown to users) when no AI key is set at all. */
  missingKeyError?: string;
  /** "groq" keeps a request on Groq's models only (bullet suggestions, which
   * have a built-in library to fall back on instead). */
  providers?: "all" | "groq";
  /** Off for resume import (a whole resume is too personal to keep around)
   * and for suggestions ("Get new points" has to ask again). */
  cache?: boolean;
  /** Reads the answer, or returns null when it can't be used. An unusable
   * answer is retried once, then the next provider is asked; it's never
   * cached. */
  read: (content: string) => T | null;
}

interface AiProvider {
  name: "groq" | "mistral";
  url: string;
  apiKey: string;
  model: string;
}

/** The free chain: every model of each provider `AI_PROVIDERS` names, in
 * that order (Groq, then Mistral, by default). A provider without its key
 * is left out. */
export function aiProviders(env: OptimizeEnv, scope: "all" | "groq" = "all"): AiProvider[] {
  const setups = {
    groq: { url: GROQ_URL, apiKey: env.GROQ_API_KEY, models: [env.GROQ_MODEL || DEFAULT_MODEL, DEFAULT_MODEL, ...GROQ_FALLBACK_MODELS] },
    mistral: {
      url: MISTRAL_URL,
      apiKey: env.MISTRAL_API_KEY,
      models: [env.MISTRAL_MODEL || DEFAULT_MISTRAL_MODEL, DEFAULT_MISTRAL_MODEL, ...MISTRAL_FALLBACK_MODELS],
    },
  };
  return freeProviders(env.AI_PROVIDERS)
    .filter((name) => scope === "all" || name === scope)
    .flatMap((name) => {
      const { url, apiKey, models } = setups[name];
      return apiKey ? [...new Set(models)].map((model) => ({ name, url, apiKey, model })) : [];
    });
}

/** Pulls the provider's own error code/message out of a failed response for
 * logging. Groq nests them under `error`; Mistral puts them at the top. */
async function providerErrorDetail(res: Response): Promise<{ code?: string; message?: string }> {
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string }; code?: unknown; message?: unknown };
    const code = body.error?.code ?? (typeof body.code === "string" ? body.code : undefined);
    const message = body.error?.message ?? (typeof body.message === "string" ? body.message : undefined);
    return { code, message };
  } catch {
    return {};
  }
}

const isPerMinuteLimit = (text: string) => text.includes("rate_limit") || text.includes("tokens per minute");

/** Sorts a provider's HTTP failure into something the user can act on. */
export function classifyGroqFailure(status: number, detail: { code?: string; message?: string }): AiFailure {
  if (status === 429) return fail(429, "quota");
  const text = `${detail.code ?? ""} ${detail.message ?? ""}`.toLowerCase();
  // Groq answers 413 when one request is bigger than a model's free
  // tokens-per-minute budget. Another model may take it, so it's a limit,
  // not text that's too long for everyone.
  if (isPerMinuteLimit(text)) return fail(429, "quota");
  if (text.includes("json_validate_failed") || text.includes("max completion tokens") || text.includes("max_tokens")) {
    return fail(502, "incomplete");
  }
  if (status === 413 || text.includes("context_length") || text.includes("too long")) return fail(413, "too_long");
  if (status === 401 || status === 403) return fail(503, "unavailable");
  if (status >= 500) return fail(503, "busy");
  return fail(502, "unavailable");
}

/** Groq's JSON mode occasionally rejects a generation that would pass on a
 * second try (`json_validate_failed`); one quiet retry turns most of those
 * into a result instead of an error toast. */
const RETRYABLE: ReadonlySet<AiFailure["code"]> = new Set(["incomplete", "malformed"]);

/** The next provider would refuse these too, so the chain stops on them. */
const FINAL: ReadonlySet<AiFailure["code"]> = new Set(["invalid", "too_long"]);

/** A 429 that clears within this long is a per-minute limit, not a used-up
 * day: the browser is told "busy", so it doesn't hide the button for hours. */
const SHORT_WAIT_MS = 2 * 60_000;
/** How long a refusing provider is skipped when it doesn't say. */
const DEFAULT_COOLDOWN_MS = 5 * 60_000;
const MAX_COOLDOWN_MS = 60 * 60_000;

/** Per warm isolate, like the throttle: it saves calling a provider that just
 * refused, but the chain works the same when an isolate starts empty. */
const cooling = new Map<string, { until: number; reason: "quota" | "unavailable"; short: boolean }>();
const providerKey = (provider: AiProvider) => `${provider.name}:${provider.model}`;

/** The same text sent twice (a double click, a second "Make ATS-friendly")
 * gets the first answer back instead of spending the free allowance again. */
const ANSWER_TTL_MS = 30 * 60_000;
const MAX_ANSWERS = 100;
const answers = new Map<string, { content: string; at: number }>();

function readAnswer(key: string, now: number): string | null {
  const hit = answers.get(key);
  if (!hit) return null;
  if (now - hit.at > ANSWER_TTL_MS) {
    answers.delete(key);
    return null;
  }
  return hit.content;
}

function writeAnswer(key: string, content: string, now: number): void {
  answers.delete(key);
  answers.set(key, { content, at: now });
  // Maps keep insertion order, so the first key is the oldest answer.
  if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value as string);
}

export function resetAiStateForTests(): void {
  cooling.clear();
  answers.clear();
}

type ProviderResult<T> = { content: string; value: T } | (AiFailure & { waitMs?: number });

/** Seconds from a `retry-after` header, when the provider sent one. */
function retryAfterMs(res: Response): number | undefined {
  const header = res.headers?.get?.("retry-after");
  if (!header) return undefined;
  const value = Number(header);
  return Number.isFinite(value) && value >= 0 ? value * 1000 : undefined;
}

/** Tries each free provider in turn until one answers. Running out of one is
 * normal and silent; the user only hears about it when every one is out. */
export async function callAiChat<T>(
  env: OptimizeEnv,
  system: string,
  user: string,
  options: AiChatOptions<T>,
): Promise<{ content: string; value: T } | AiFailure> {
  const scope = options.providers ?? "all";
  const providers = aiProviders(env, scope);
  if (providers.length === 0) {
    // The setup hint is for whoever runs the site, not for the person
    // writing a resume — it goes to the logs, the toast stays plain.
    console.error(
      freeProviders(env.AI_PROVIDERS).length === 0
        ? "Free AI is off: AI_PROVIDERS is empty."
        : (options.missingKeyError ??
            "AI optimization isn't configured. Add GROQ_API_KEY (and optionally MISTRAL_API_KEY) to .env.local (local) or as Cloudflare Worker secrets (production)."),
    );
    return fail(503, "not_configured");
  }

  const cacheKey =
    options.cache === false ? null : JSON.stringify([scope, system, user, options.temperature, options.maxCompletionTokens]);
  if (cacheKey) {
    const cached = readAnswer(cacheKey, Date.now());
    const value = cached === null ? null : options.read(cached);
    if (cached !== null && value !== null) return { content: cached, value };
  }

  let transient: AiFailure | null = null;
  let unavailable: AiFailure | null = null;
  let limited = false;
  let shortWait = false;
  for (const provider of providers) {
    const key = providerKey(provider);
    const cool = cooling.get(key);
    if (cool && Date.now() < cool.until) {
      // Skipped for the reason it last refused: a rejected key isn't the
      // free limit, so it mustn't make the browser hide AI for hours.
      if (cool.reason === "quota") {
        limited = true;
        shortWait ||= cool.short;
      } else {
        unavailable ??= fail(503, "unavailable");
      }
      continue;
    }

    const result = await callProviderWithRetry(provider, system, user, options);
    if ("content" in result) {
      cooling.delete(key);
      if (cacheKey) writeAnswer(cacheKey, result.content, Date.now());
      return result;
    }
    const { waitMs, ...failure } = result;
    if (FINAL.has(failure.code)) return failure;
    if (failure.code === "quota") {
      const short = waitMs !== undefined && waitMs <= SHORT_WAIT_MS;
      cooling.set(key, {
        until: Date.now() + Math.min(waitMs ?? DEFAULT_COOLDOWN_MS, MAX_COOLDOWN_MS),
        reason: "quota",
        short,
      });
      limited = true;
      shortWait ||= short;
    } else if (failure.code === "unavailable") {
      // A rejected key or a retired model won't fix itself on the next click.
      cooling.set(key, { until: Date.now() + DEFAULT_COOLDOWN_MS, reason: "unavailable", short: false });
      unavailable = failure;
    } else {
      transient = failure;
    }
  }

  // A busy or unreachable provider is worth another try soon; that beats
  // telling the user the free limit is used up.
  if (transient) return transient;
  if (limited) {
    if (shortWait) return fail(503, "busy");
    // Only part of the chain was asked, so the shared limit isn't used up:
    // the browser must keep the other AI buttons up.
    return scope === "all" ? fail(429, "quota") : fail(503, "unavailable");
  }
  return unavailable ?? fail(503, "unavailable");
}

async function callProviderWithRetry<T>(
  provider: AiProvider,
  system: string,
  user: string,
  options: AiChatOptions<T>,
): Promise<ProviderResult<T>> {
  const first = await callProvider(provider, system, user, options);
  if ("content" in first || !RETRYABLE.has(first.code)) return first;
  return callProvider(provider, system, user, options);
}

async function callProvider<T>(
  provider: AiProvider,
  system: string,
  user: string,
  options: AiChatOptions<T>,
): Promise<ProviderResult<T>> {
  const body = chatCompletionBody(provider.name, provider.model, {
    system,
    user,
    temperature: options.temperature,
    maxTokens: options.maxCompletionTokens,
  });

  let res: Response;
  try {
    res = await fetch(provider.url, {
      method: "POST",
      headers: { authorization: `Bearer ${provider.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`[${provider.name}] request failed`, provider.model, err);
    return fail(503, "unreachable");
  }

  if (!res.ok) {
    const detail = await providerErrorDetail(res);
    console.error(`[${provider.name}] error`, res.status, detail.code ?? "", detail.message ?? "");
    const failure = classifyGroqFailure(res.status, detail);
    const text = `${detail.code ?? ""} ${detail.message ?? ""}`.toLowerCase();
    // Mistral's free limits are per second and per minute and it sends no
    // retry-after; Groq's "too large for this minute" clears within a minute.
    const perMinute = failure.code === "quota" && (provider.name === "mistral" || isPerMinuteLimit(text));
    return { ...failure, waitMs: retryAfterMs(res) ?? (perMinute ? 60_000 : undefined) };
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  const value = content ? options.read(content) : null;
  if (!content || value === null) return fail(502, "malformed");
  return { content, value };
}

/** Runs one task through the free chain; the answer is read once. */
export async function runTask<T>(
  env: OptimizeEnv,
  task: AiTask<T>,
  missingKeyError?: string,
): Promise<{ value: T } | AiFailure> {
  const result = await callAiChat(env, task.system, task.user, {
    temperature: task.temperature,
    maxCompletionTokens: task.maxTokens,
    providers: task.providers,
    cache: task.cache,
    read: task.parse,
    missingKeyError,
  });
  return "error" in result ? result : { value: result.value };
}

export async function handleOptimizePost(request: Request, env: OptimizeEnv): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: AI_MESSAGES.invalid, code: "invalid" }, 400);
  }

  const parsed = aiRequest(body);
  if ("error" in parsed) return jsonResponse({ error: parsed.error, code: "invalid" }, 400);
  const result = await runTask(env, parsed.task);
  return "error" in result ? failureResponse(result) : jsonResponse({ [parsed.field]: result.value }, 200);
}
