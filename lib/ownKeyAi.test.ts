import { AI_MESSAGES } from "./ai";
import type { OwnKeySettings } from "./aiSource";
import { summaryTask } from "./aiTasks";
import { classifyOwnKeyFailure, runOwnKeyTask, testOwnKey } from "./ownKeyAi";

// A stand-in for the Anthropic SDK: records what it was asked and answers
// with whatever the test sets.
const mockAnthropicCalls: { options: unknown; params: Record<string, unknown> }[] = [];
let mockAnthropicReply: () => Promise<unknown> = async () => ({ content: [], stop_reason: "end_turn" });
jest.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status?: number;
    type?: string;
    constructor(status?: number, message = "error", type?: string) {
      super(message);
      this.status = status;
      this.type = type;
    }
  }
  class AuthenticationError extends APIError {}
  class PermissionDeniedError extends APIError {}
  class RateLimitError extends APIError {}
  class NotFoundError extends APIError {}
  class APIConnectionError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = AuthenticationError;
    static PermissionDeniedError = PermissionDeniedError;
    static RateLimitError = RateLimitError;
    static NotFoundError = NotFoundError;
    static APIConnectionError = APIConnectionError;
    beta: { messages: { create: (params: Record<string, unknown>) => Promise<unknown> } };
    constructor(options: unknown) {
      this.beta = {
        messages: {
          create: (params) => {
            mockAnthropicCalls.push({ options, params });
            return mockAnthropicReply();
          },
        },
      };
    }
  }
  return { __esModule: true, default: Anthropic };
});
const Anthropic = jest.requireMock("@anthropic-ai/sdk").default;

const task = summaryTask({ summary: "I build backends." });
const settings = (provider: OwnKeySettings["provider"], model: string): OwnKeySettings => ({ provider, model, key: "user-key" });

let fetchMock: jest.Mock;
const reply = (content: string) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const refuse = (status: number, body = "") => ({ ok: false, status, text: async () => body, json: async () => ({}) });
const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body as string);

beforeEach(() => {
  fetchMock = jest.fn().mockResolvedValue(reply('{"summary":"Backend engineer."}'));
  global.fetch = fetchMock as unknown as typeof fetch;
  mockAnthropicCalls.length = 0;
});

describe("providers with an OpenAI-style API", () => {
  it.each([
    ["openai", "https://api.openai.com/v1/chat/completions"],
    ["groq", "https://api.groq.com/openai/v1/chat/completions"],
    ["mistral", "https://api.mistral.ai/v1/chat/completions"],
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions"],
  ] as const)("sends %s requests to its own API with the person's key", async (provider, url) => {
    await expect(runOwnKeyTask(task, settings(provider, "some-model"))).resolves.toBe("Backend engineer.");
    expect(fetchMock.mock.calls[0][0]).toBe(url);
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe("Bearer user-key");
    expect(sent()).toMatchObject({ model: "some-model", response_format: { type: "json_object" } });
    expect(sent().messages).toEqual([
      { role: "system", content: task.system },
      { role: "user", content: task.user },
    ]);
  });

  it("gives OpenAI's reasoning models room to think and no temperature", async () => {
    await runOwnKeyTask(task, settings("openai", "gpt-5-mini"));
    expect(sent()).toMatchObject({ reasoning_effort: "low" });
    expect(sent().max_completion_tokens).toBeGreaterThanOrEqual(4000);
    expect(sent()).not.toHaveProperty("temperature");
  });

  it("sends Mistral and OpenRouter max_tokens", async () => {
    await runOwnKeyTask(task, settings("mistral", "mistral-small-latest"));
    expect(sent()).toMatchObject({ max_tokens: 1500, temperature: 0.4 });
    expect(sent()).not.toHaveProperty("max_completion_tokens");
  });

  it("hides Qwen's thinking on Groq", async () => {
    await runOwnKeyTask(task, settings("groq", "qwen/qwen3.8-27b"));
    expect(sent()).toMatchObject({ reasoning_format: "hidden", max_completion_tokens: 1500 });
  });

  it("reports an unusable answer as malformed", async () => {
    fetchMock.mockResolvedValue(reply('{"wrong":"key"}'));
    await expect(runOwnKeyTask(task, settings("groq", "m"))).rejects.toMatchObject({ code: "malformed" });
  });

  it.each([
    [401, "", "key_invalid"],
    [403, "", "key_invalid"],
    [402, "", "key_limit"],
    [400, '{"error":{"code":"insufficient_quota"}}', "key_limit"],
    [403, '{"error":{"message":"Input was flagged by moderation"}}', "refused"],
    [400, '{"error":{"message":"openai/gpt-9 is not a valid model ID"}}', "key_model"],
    [404, "", "key_model"],
    [400, '{"error":{"message":"The model `gpt-9` does not exist"}}', "key_model"],
    [500, "", "busy"],
    [400, "", "unavailable"],
  ] as const)("turns a %s into %s", async (status, body, code) => {
    fetchMock.mockResolvedValue(refuse(status, body));
    await expect(runOwnKeyTask(task, settings("openai", "gpt-5-mini"))).rejects.toMatchObject({
      code,
      message: AI_MESSAGES[code],
    });
  });

  it("says the provider couldn't be reached when the request never lands", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(runOwnKeyTask(task, settings("mistral", "m"))).rejects.toMatchObject({ code: "unreachable" });
  });
});

describe("Anthropic", () => {
  const textReply = (text: string, stop_reason = "end_turn") => async () => ({
    content: [{ type: "text", text }],
    stop_reason,
  });

  it("calls Claude from the browser with the person's key", async () => {
    mockAnthropicReply = textReply('{"summary":"Backend engineer."}');
    await expect(runOwnKeyTask(task, settings("anthropic", "claude-opus-5-5"))).resolves.toBe("Backend engineer.");
    const [{ options, params }] = mockAnthropicCalls;
    expect(options).toMatchObject({ apiKey: "user-key", dangerouslyAllowBrowser: true });
    expect(params).toMatchObject({
      model: "claude-opus-5-5",
      system: task.system,
      messages: [{ role: "user", content: task.user }],
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    // Current Claude models reject sampling settings.
    expect(params).not.toHaveProperty("temperature");
  });

  it("leaves out settings an older model doesn't take", async () => {
    mockAnthropicReply = textReply('{"summary":"Backend engineer."}');
    await runOwnKeyTask(task, settings("anthropic", "claude-haiku-4-5"));
    expect(mockAnthropicCalls[0].params).not.toHaveProperty("output_config");
    expect(mockAnthropicCalls[0].params).not.toHaveProperty("fallbacks");
  });

  it("reports a declined request, and an answer cut off by the length limit", async () => {
    mockAnthropicReply = textReply("", "refusal");
    await expect(runOwnKeyTask(task, settings("anthropic", "claude-opus-5-5"))).rejects.toMatchObject({ code: "refused" });
    mockAnthropicReply = textReply('{"summ', "max_tokens");
    await expect(runOwnKeyTask(task, settings("anthropic", "claude-opus-5-5"))).rejects.toMatchObject({ code: "incomplete" });
  });

  it.each([
    [() => new Anthropic.AuthenticationError(401), "key_invalid"],
    [() => new Anthropic.RateLimitError(429), "key_limit"],
    [() => new Anthropic.NotFoundError(404), "key_model"],
    [() => new Anthropic.APIError(402, "billing", "billing_error"), "key_limit"],
    [() => new Anthropic.APIError(400, "Your credit balance is too low", "invalid_request_error"), "key_limit"],
    [() => new Anthropic.APIError(529, "Overloaded", "overloaded_error"), "busy"],
    [() => new Anthropic.APIConnectionError(undefined, "Connection error."), "unreachable"],
  ])("sorts SDK error %# into %s", async (makeError, code) => {
    mockAnthropicReply = async () => {
      throw makeError();
    };
    await expect(runOwnKeyTask(task, settings("anthropic", "claude-opus-5-5"))).rejects.toMatchObject({ code });
  });
});

describe("testOwnKey", () => {
  it("passes when the provider answers", async () => {
    fetchMock.mockResolvedValue(reply('{"ok": true}'));
    await expect(testOwnKey(settings("groq", "openai/gpt-oss-120b"))).resolves.toBeUndefined();
  });

  it("fails with the reason the person can act on", async () => {
    fetchMock.mockResolvedValue(refuse(401));
    await expect(testOwnKey(settings("groq", "openai/gpt-oss-120b"))).rejects.toThrow(AI_MESSAGES.key_invalid);
  });
});

describe("classifyOwnKeyFailure", () => {
  it("reads a used-up balance from the message when the status doesn't say", () => {
    expect(classifyOwnKeyFailure(400, "Your credit balance is too low")).toBe("key_limit");
    expect(classifyOwnKeyFailure(400, "maximum context_length exceeded")).toBe("too_long");
  });
});
