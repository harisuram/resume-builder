import {
  AI_MESSAGES,
  AiError,
  AiLimitError,
  enhanceCoverLetterParagraph,
  optimizeExperienceBullets,
  optimizeProjectDescription,
  optimizeSummary,
  suggestExperienceBullets,
} from "./ai";
import { resetAiSourceForTests, saveAiChoice } from "./aiSource";

afterEach(() => resetAiSourceForTests({ mode: "free", loaded: true }));

function mockFetch(response: Partial<Response> & { json: () => Promise<unknown> }) {
  global.fetch = jest.fn().mockResolvedValue(response) as unknown as typeof fetch;
}

describe("optimizeExperienceBullets", () => {
  const input = { role: "Engineer", company: "Acme", bullets: ["Did a thing"] };

  it("returns the rewritten bullets on success", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ bullets: ["Shipped a thing"] }) });
    await expect(optimizeExperienceBullets(input)).resolves.toEqual(["Shipped a thing"]);
  });

  it("throws AiLimitError on 429 without needing a response body", async () => {
    mockFetch({ ok: false, status: 429, json: async () => ({}) });
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({
      name: "AiLimitError",
      code: "quota",
      message: expect.stringMatching(/free AI rewrite limit is used up/i),
    });
    await expect(optimizeExperienceBullets(input)).rejects.toBeInstanceOf(AiLimitError);
  });

  it("throws with the server's error message on other failures", async () => {
    mockFetch({ ok: false, status: 502, json: async () => ({ error: "AI optimization failed. Try again later." }) });
    await expect(optimizeExperienceBullets(input)).rejects.toThrow("AI optimization failed. Try again later.");
  });

  it("says the rewrite came back unusable when the response body is malformed", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ bullets: "not an array" }) });
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({ code: "malformed", message: AI_MESSAGES.malformed });
  });

  it("treats the per-minute throttle as a short pause, not the used-up quota", async () => {
    mockFetch({ ok: false, status: 429, json: async () => ({ error: AI_MESSAGES.throttled, code: "throttled" }) });
    const err = await optimizeExperienceBullets(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err).not.toBeInstanceOf(AiLimitError);
    expect(err).toMatchObject({ code: "throttled", message: AI_MESSAGES.throttled });
  });

  it("passes the server's reason code through", async () => {
    mockFetch({ ok: false, status: 502, json: async () => ({ error: AI_MESSAGES.incomplete, code: "incomplete" }) });
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({ code: "incomplete", message: AI_MESSAGES.incomplete });
  });

  it("says the user is offline when the request never leaves the browser", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;
    const online = jest.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({ code: "offline", message: AI_MESSAGES.offline });
    online.mockReturnValue(true);
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({ code: "unreachable", message: AI_MESSAGES.unreachable });
    online.mockRestore();
  });

  it("falls back to a clear message when the error body is empty", async () => {
    mockFetch({ ok: false, status: 500, json: async () => { throw new Error("no body"); } });
    await expect(optimizeExperienceBullets(input)).rejects.toMatchObject({ code: "unavailable", message: AI_MESSAGES.unavailable });
  });
});

describe("optimizeSummary", () => {
  it("returns the rewritten summary on success", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ summary: "Staff backend engineer." }) });
    await expect(optimizeSummary("I work on backends.")).resolves.toBe("Staff backend engineer.");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/optimize",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ kind: "summary", summary: "I work on backends." }),
      }),
    );
  });

  it("throws AiLimitError on 429", async () => {
    mockFetch({ ok: false, status: 429, json: async () => ({}) });
    await expect(optimizeSummary("A summary.")).rejects.toBeInstanceOf(AiLimitError);
  });
});

describe("optimizeProjectDescription", () => {
  const input = {
    name: "Resume Builder",
    description: "I made a resume site.",
    technologies: ["React"],
  };

  it("returns the rewritten description on success", async () => {
    mockFetch({
      ok: true,
      status: 200,
      json: async () => ({ description: "Built a browser resume editor with live preview." }),
    });
    await expect(optimizeProjectDescription(input)).resolves.toBe(
      "Built a browser resume editor with live preview.",
    );
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/optimize",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ kind: "project", ...input }),
      }),
    );
  });

  it("throws AiLimitError on 429", async () => {
    mockFetch({ ok: false, status: 429, json: async () => ({}) });
    await expect(optimizeProjectDescription(input)).rejects.toBeInstanceOf(AiLimitError);
  });
});

describe("enhanceCoverLetterParagraph", () => {
  const input = {
    section: "Why you're interested",
    text: "I want to work at Acme.",
    position: "Backend Engineer",
    company: "Acme",
  };

  it("returns the rewritten paragraph on success", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ text: "I would love to bring my backend work to Acme." }) });
    await expect(enhanceCoverLetterParagraph(input)).resolves.toBe("I would love to bring my backend work to Acme.");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/optimize",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ kind: "coverLetter", ...input }),
      }),
    );
  });

  it("says the rewrite came back unusable when text is missing or empty", async () => {
    mockFetch({ ok: true, status: 200, json: async () => ({ summary: "wrong key" }) });
    await expect(enhanceCoverLetterParagraph(input)).rejects.toMatchObject({ code: "malformed", message: AI_MESSAGES.malformed });
    mockFetch({ ok: true, status: 200, json: async () => ({ text: "   " }) });
    await expect(enhanceCoverLetterParagraph(input)).rejects.toMatchObject({ code: "malformed", message: AI_MESSAGES.malformed });
  });

  it("throws AiLimitError on 429", async () => {
    mockFetch({ ok: false, status: 429, json: async () => ({}) });
    await expect(enhanceCoverLetterParagraph(input)).rejects.toBeInstanceOf(AiLimitError);
  });
});

describe("with AI switched off for the site", () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_AI_OPTIONS;
  });

  it("refuses without calling anything", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "";
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(optimizeSummary("I build backends.")).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("with the person's own key", () => {
  const providerReply = (content: string) => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
  });
  let fetchMock: jest.Mock;

  beforeEach(() => {
    saveAiChoice({ mode: "own", provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_user", remember: false });
    fetchMock = jest.fn().mockResolvedValue(providerReply('{"summary":"Backend engineer."}'));
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("asks the person's provider directly and never this site's server", async () => {
    await expect(optimizeSummary("I build backends.")).resolves.toBe("Backend engineer.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(fetchMock.mock.calls.some((call) => String(call[0]).startsWith("/api/"))).toBe(false);
  });

  it("sends the key only in the provider's auth header", async () => {
    await optimizeSummary("I build backends.");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.authorization).toBe("Bearer gsk_user");
    expect(init.body).not.toContain("gsk_user");
  });

  it("uses the same prompts as the free chain", async () => {
    fetchMock.mockResolvedValue(providerReply('{"bullets":["Shipped the billing service"]}'));
    await optimizeExperienceBullets({ role: "Engineer", company: "Acme", bullets: ["did billing"] });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.messages[1].content).toBe("Role: Engineer\nCompany: Acme\nBullets:\n1. did billing");
  });

  it("asks for the key when this visit doesn't have it", async () => {
    saveAiChoice({ mode: "own", provider: "groq", model: "m", key: "", remember: false });
    await expect(optimizeSummary("I build backends.")).rejects.toMatchObject({ code: "key_missing" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a rejected key as a key problem, not the free limit", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => "", json: async () => ({}) });
    const failure = optimizeSummary("I build backends.");
    await expect(failure).rejects.toMatchObject({ code: "key_invalid" });
    await expect(failure).rejects.not.toBeInstanceOf(AiLimitError);
  });

  it("reports a used-up provider limit without falling back to free AI", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, text: async () => "", json: async () => ({}) });
    await expect(optimizeSummary("I build backends.")).rejects.toMatchObject({ code: "key_limit" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("checks the input before spending the person's credit", async () => {
    await expect(optimizeSummary("   ")).rejects.toMatchObject({ code: "invalid" });
    await expect(
      enhanceCoverLetterParagraph({ section: "Opening", text: "x".repeat(1201) }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("covers suggestions and projects too", async () => {
    fetchMock.mockResolvedValueOnce(providerReply('{"bullets":["Dispensed prescriptions"]}'));
    await expect(suggestExperienceBullets({ role: "Pharmacist" })).resolves.toEqual(["Dispensed prescriptions"]);
    fetchMock.mockResolvedValueOnce(providerReply('{"description":"Built a resume editor."}'));
    await expect(optimizeProjectDescription({ name: "Builder", description: "made a site" })).resolves.toBe(
      "Built a resume editor.",
    );
  });
});
