import { AI_MESSAGES, AiError, aiNetworkError, type AiErrorCode } from "./ai";
import type { AiProviderId, OwnKeySettings } from "./aiSource";
import {
  aiRequest,
  chatCompletionBody,
  extractJsonObject,
  GROQ_URL,
  MISTRAL_URL,
  type AiTask,
} from "./aiTasks";

/** Runs an AI task with the person's own key, straight from their browser to
 * their provider. The key never reaches this site's server. Failures name
 * what to fix: the key, the provider's limit, or the model. */

const OPENAI_STYLE_URLS: Record<Exclude<AiProviderId, "anthropic">, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  groq: GROQ_URL,
  mistral: MISTRAL_URL,
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

/** Claude models that take `output_config.effort` and server-side fallbacks. */
const CLAUDE_EFFORT = /^claude-(fable|mythos|opus-5|sonnet-5|haiku-5)/;
const CLAUDE_FALLBACKS = /^claude-(fable-5-1|mythos-5-1|opus-5|sonnet-5-5)/;

const failWith = (code: AiErrorCode) => new AiError(AI_MESSAGES[code], code, true);

export async function runOwnKeyTask<T>(task: AiTask<T>, settings: OwnKeySettings): Promise<T> {
  let content: string;
  try {
    content =
      settings.provider === "anthropic" ? await callAnthropic(task, settings) : await callOpenAiStyle(task, settings);
  } catch (err) {
    // A dropped connection to their provider is theirs too.
    if (err instanceof AiError && !err.ownKey) throw new AiError(err.message, err.code, true);
    throw err;
  }
  const parsed = task.parse(content);
  if (parsed === null) throw failWith("malformed");
  return parsed;
}

/** Checks and runs one rewrite request (the same body the free chain gets)
 * with the person's own key. */
export async function runOwnKeyRequest(body: unknown, settings: OwnKeySettings): Promise<unknown> {
  const request = aiRequest(body);
  if ("error" in request) throw new AiError(request.error, "invalid", true);
  return runOwnKeyTask(request.task, settings);
}

/** A tiny request that proves the key, the model, and the browser route all
 * work, before the person relies on them. */
export async function testOwnKey(settings: OwnKeySettings): Promise<void> {
  await runOwnKeyTask(
    {
      system: 'This is a connection check. Always reply with exactly this JSON and nothing else: {"ok": true}',
      user: 'Reply with {"ok": true}',
      maxTokens: 400,
      // Any JSON answer proves the key and model work; a small model may
      // word it differently, and that isn't the key's fault.
      parse: (content) => (extractJsonObject(content) ? true : null),
    },
    settings,
  );
}

/** Sorts a provider's refusal into what the person can do about it. */
export function classifyOwnKeyFailure(status: number, detail: string): AiErrorCode {
  const text = detail.toLowerCase();
  // OpenRouter answers 403 when its moderation flags the text; that's the
  // provider declining, not a bad key.
  if (text.includes("moderation") || text.includes("flagged")) return "refused";
  if (status === 401 || status === 403) return "key_invalid";
  if (status === 402 || text.includes("insufficient_quota") || text.includes("credit") || text.includes("billing")) {
    return "key_limit";
  }
  if (status === 429) return "key_limit";
  if (status === 404 || (text.includes("model") && /not (found|exist)|does not exist|invalid model|unknown model|not a valid model/.test(text))) {
    return "key_model";
  }
  if (status === 413 || text.includes("context_length") || text.includes("too long")) return "too_long";
  if (status >= 500) return "busy";
  return "unavailable";
}

async function callOpenAiStyle(task: AiTask<unknown>, { provider, model, key }: OwnKeySettings): Promise<string> {
  const body = chatCompletionBody(provider as Exclude<AiProviderId, "anthropic">, model, task);

  let res: Response;
  try {
    res = await fetch(OPENAI_STYLE_URLS[provider as Exclude<AiProviderId, "anthropic">], {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw aiNetworkError();
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw failWith(classifyOwnKeyFailure(res.status, detail));
  }
  const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[] } | null;
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw failWith("malformed");
  return content;
}

async function callAnthropic(task: AiTask<unknown>, { model, key }: OwnKeySettings): Promise<string> {
  // Loaded only for people who pick Anthropic.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 });

  const params = {
    model,
    max_tokens: 16000,
    system: task.system,
    messages: [{ role: "user" as const, content: task.user }],
    // A short rewrite doesn't need deep thinking.
    ...(CLAUDE_EFFORT.test(model) ? { output_config: { effort: "low" as const } } : {}),
    // If the model declines on safety grounds, the API retries on a fallback
    // model within the same request.
    ...(CLAUDE_FALLBACKS.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
  };

  let response: { content: { type: string; text?: string }[]; stop_reason: string | null };
  try {
    response = (await client.beta.messages.create(
      params as unknown as Parameters<typeof client.beta.messages.create>[0],
    )) as unknown as typeof response;
  } catch (err) {
    throw anthropicFailure(err, Anthropic);
  }

  if (response.stop_reason === "refusal") throw failWith("refused");
  if (response.stop_reason === "max_tokens") throw failWith("incomplete");
  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
  if (!text.trim()) throw failWith("malformed");
  return text;
}

function anthropicFailure(err: unknown, Anthropic: typeof import("@anthropic-ai/sdk").default): AiError {
  if (err instanceof Anthropic.APIConnectionError) return aiNetworkError();
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return failWith("key_invalid");
  }
  if (err instanceof Anthropic.RateLimitError) return failWith("key_limit");
  if (err instanceof Anthropic.NotFoundError) return failWith("key_model");
  if (err instanceof Anthropic.APIError) {
    // A used-up credit balance comes back as billing_error (402), or as a 400
    // that says so; there's no separate error class for it.
    const type = (err as { type?: string }).type ?? "";
    if (type === "billing_error") return failWith("key_limit");
    return failWith(classifyOwnKeyFailure(err.status ?? 0, `${type} ${err.message}`));
  }
  return failWith("unavailable");
}
