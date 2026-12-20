/**
 * @jest-environment node
 */
import { AI_MESSAGES } from "./ai";
import {
  bulletsTask,
  coverLetterTask,
  parseBullets,
  parseCoverLetterBody,
  parseCoverLetterText,
  parseExperienceBody,
  parseProjectBody,
  parseProjectDescription,
  parseSummary,
  parseSummaryBody,
  summaryTask,
  type AiTask,
  type CoverLetterInput,
} from "./aiTasks";
import { classifyGroqFailure, handleOptimizePost, resetAiStateForTests, runTask, type OptimizeEnv } from "./optimizeServer";

/** Runs a task through the chain and names its answer like the route does. */
async function run<T, K extends string>(env: OptimizeEnv, task: AiTask<T>, field: K) {
  const result = await runTask(env, task);
  return "error" in result ? result : ({ [field]: result.value } as Record<K, T>);
}
const rewriteSummaryWithGroq = (env: OptimizeEnv, input: { summary: string }) => run(env, summaryTask(input), "summary");
const rewriteBulletsWithGroq = (env: OptimizeEnv, input: { role: string; company: string; bullets: string[] }) =>
  run(env, bulletsTask(input), "bullets");
const rewriteCoverLetterWithGroq = (env: OptimizeEnv, input: CoverLetterInput) => run(env, coverLetterTask(input), "text");

// Cooldowns and cached answers live for the warm isolate; each test starts cold.
beforeEach(() => resetAiStateForTests());

describe("parseBullets", () => {
  it("reads a raw JSON object", () => {
    expect(parseBullets('{"bullets":["Shipped a thing"]}')).toEqual(["Shipped a thing"]);
  });

  it("reads JSON wrapped in a markdown fence", () => {
    expect(parseBullets('```json\n{"bullets":["Led a team"]}\n```')).toEqual(["Led a team"]);
  });

  it("returns null for missing or empty bullets", () => {
    expect(parseBullets(undefined)).toBeNull();
    expect(parseBullets('{"bullets":[]}')).toBeNull();
    expect(parseBullets("not json")).toBeNull();
  });
});

describe("parseSummary", () => {
  it("reads a raw JSON object", () => {
    expect(parseSummary('{"summary":"Staff backend engineer."}')).toBe("Staff backend engineer.");
  });

  it("returns null for missing summary", () => {
    expect(parseSummary('{"bullets":["x"]}')).toBeNull();
    expect(parseSummary(undefined)).toBeNull();
  });
});

describe("parseSummaryBody", () => {
  it("accepts a non-empty summary", () => {
    expect(parseSummaryBody({ kind: "summary", summary: "  Backend engineer. " })).toEqual({
      summary: "Backend engineer.",
    });
  });

  it("rejects an empty summary", () => {
    expect(parseSummaryBody({ kind: "summary", summary: "  " })).toEqual({ error: "Write your summary first (up to 800 characters), then try the AI rewrite." });
  });
});

describe("parseProjectDescription", () => {
  it("reads a raw JSON object", () => {
    expect(parseProjectDescription('{"description":"Built a resume editor."}')).toBe("Built a resume editor.");
  });

  it("returns null for missing description", () => {
    expect(parseProjectDescription('{"summary":"x"}')).toBeNull();
    expect(parseProjectDescription(undefined)).toBeNull();
  });
});

describe("parseProjectBody", () => {
  it("accepts a name, description, and optional technologies", () => {
    expect(
      parseProjectBody({
        kind: "project",
        name: " Resume Builder ",
        description: "  Built a thing. ",
        technologies: [" React ", "", 1],
      }),
    ).toEqual({
      name: "Resume Builder",
      description: "Built a thing.",
      technologies: ["React"],
    });
  });

  it("rejects an empty description", () => {
    expect(parseProjectBody({ kind: "project", name: "P", description: "  " })).toEqual({
      error: "Add a project description (up to 600 characters), then try the AI rewrite.",
    });
  });
});

describe("parseCoverLetterText", () => {
  it("reads a raw JSON object", () => {
    expect(parseCoverLetterText('{"text":"I build reliable backends."}')).toBe("I build reliable backends.");
  });

  it("reads JSON wrapped in a markdown fence and trims it", () => {
    expect(parseCoverLetterText('```json\n{"text":"  I lead teams.  "}\n```')).toBe("I lead teams.");
  });

  it("caps an overlong answer at the paragraph limit", () => {
    expect(parseCoverLetterText(JSON.stringify({ text: "a".repeat(1500) }))).toHaveLength(1200);
  });

  it("returns null for missing or empty text", () => {
    expect(parseCoverLetterText('{"summary":"x"}')).toBeNull();
    expect(parseCoverLetterText('{"text":"  "}')).toBeNull();
    expect(parseCoverLetterText(undefined)).toBeNull();
  });
});

describe("parseCoverLetterBody", () => {
  const error = "Write this paragraph first (up to 1200 characters), then try the AI rewrite.";

  it("accepts a section and text, with optional position and company", () => {
    expect(
      parseCoverLetterBody({
        kind: "coverLetter",
        section: " Why you're interested ",
        text: "  I love your product. ",
        position: " Backend Engineer ",
        company: " Acme ",
      }),
    ).toEqual({
      section: "Why you're interested",
      text: "I love your product.",
      position: "Backend Engineer",
      company: "Acme",
    });
  });

  it("drops blank or non-string position and company", () => {
    expect(
      parseCoverLetterBody({ kind: "coverLetter", section: "Opening", text: "Hello.", position: "  ", company: 3 }),
    ).toEqual({ section: "Opening", text: "Hello." });
  });

  it("rejects empty, oversized, or missing input", () => {
    expect(parseCoverLetterBody({ kind: "coverLetter", section: "Opening", text: "  " })).toEqual({ error });
    expect(parseCoverLetterBody({ kind: "coverLetter", section: "Opening", text: "a".repeat(1201) })).toEqual({ error });
    expect(parseCoverLetterBody({ kind: "coverLetter", text: "Hello." })).toEqual({ error });
    expect(parseCoverLetterBody(null)).toEqual({ error });
  });
});

describe("parseExperienceBody", () => {
  it("accepts a role, company, and at least one bullet", () => {
    expect(parseExperienceBody({ role: "Eng", company: "Acme", bullets: [" Did a thing "] })).toEqual({
      role: "Eng",
      company: "Acme",
      bullets: ["Did a thing"],
    });
  });

  it("rejects empty or oversized input", () => {
    expect(parseExperienceBody({ role: "Eng", company: "Acme", bullets: [] })).toEqual({ error: "Add at least one bullet to this role (up to 20, each under 400 characters), then try the AI rewrite." });
    expect(parseExperienceBody({ role: 1, company: "Acme", bullets: ["x"] })).toEqual({ error: "Add at least one bullet to this role (up to 20, each under 400 characters), then try the AI rewrite." });
  });

  it("accepts a full set of suggested points, including ones longer than 300 characters", () => {
    const bullets = Array.from({ length: 20 }, (_, i) => `Point ${i} ${"a".repeat(320)}`);
    const parsed = parseExperienceBody({ role: "Eng", company: "Acme", bullets });
    expect(parsed).toMatchObject({ role: "Eng", company: "Acme" });
    expect("bullets" in parsed && parsed.bullets).toHaveLength(20);
  });

  it("rejects more than 20 bullets with its own message", () => {
    const bullets = Array.from({ length: 21 }, () => "Did a thing");
    expect(parseExperienceBody({ role: "Eng", company: "Acme", bullets })).toEqual({
      error: "ATS rewrite handles up to 20 bullets for one role. Remove a few, then try again.",
    });
  });
});

describe("rewriteBulletsWithGroq", () => {
  const input = { role: "Eng", company: "Acme", bullets: ["Did a thing"] };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns 503 when no API key is configured", async () => {
    await expect(rewriteBulletsWithGroq({}, input)).resolves.toMatchObject({ status: 503 });
  });

  it("returns rewritten bullets from Groq", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"bullets":["Shipped a thing"]}' } }] }),
    }) as unknown as typeof fetch;

    await expect(rewriteBulletsWithGroq({ GROQ_API_KEY: "gsk_test" }, input)).resolves.toEqual({
      bullets: ["Shipped a thing"],
    });
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.groq.com/openai/v1/chat/completions",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("rewriteCoverLetterWithGroq", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("sends the paragraph's purpose, the job, and the text", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"text":"I am excited to join Acme."}' } }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      rewriteCoverLetterWithGroq(
        { GROQ_API_KEY: "gsk_test" },
        { section: "Why you're interested", text: "I like Acme.", position: "Engineer", company: "Acme" },
      ),
    ).resolves.toEqual({ text: "I am excited to join Acme." });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.messages[1].content).toBe(
      "Paragraph purpose: Why you're interested\nPosition: Engineer\nCompany: Acme\nParagraph:\nI like Acme.",
    );
  });

  it("leaves out position and company lines when they aren't given", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"text":"Thank you."}' } }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await rewriteCoverLetterWithGroq({ GROQ_API_KEY: "gsk_test" }, { section: "Closing", text: "Thanks." });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.messages[1].content).toBe("Paragraph purpose: Closing\nParagraph:\nThanks.");
  });

  it("reports an unusable answer as malformed", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"summary":"wrong key"}' } }] }),
    }) as unknown as typeof fetch;

    await expect(
      rewriteCoverLetterWithGroq({ GROQ_API_KEY: "gsk_test" }, { section: "Opening", text: "Hi." }),
    ).resolves.toMatchObject({ status: 502, code: "malformed" });
  });
});

describe("handleOptimizePost", () => {
  it("rejects invalid JSON", async () => {
    const res = await handleOptimizePost(new Request("http://localhost/api/optimize", { method: "POST", body: "nope" }), {
      GROQ_API_KEY: "gsk_test",
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: AI_MESSAGES.invalid, code: "invalid" });
  });

  it("routes kind=suggest to 20 deduplicated bullet ideas for the role", async () => {
    const ideas = Array.from({ length: 22 }, (_, i) => `Did thing ${i % 21}`);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ bullets: ideas }) } }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "suggest", role: " Pharmacist ", company: "" }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { bullets: string[] };
    expect(body.bullets).toHaveLength(20);
    expect(new Set(body.bullets).size).toBe(20);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sent.messages[1].content).toBe("Role: Pharmacist");
  });

  it("rejects kind=suggest without a role", async () => {
    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "suggest", role: "  " }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ code: "invalid" });
  });

  it("routes kind=summary to a summary rewrite", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"summary":"Staff backend engineer."}' } }] }),
    }) as unknown as typeof fetch;

    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "summary", summary: "I work on backends." }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ summary: "Staff backend engineer." });
  });

  it("routes kind=project to a project description rewrite", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"description":"Built a browser resume editor with live preview."}' } }],
      }),
    }) as unknown as typeof fetch;

    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "project",
          name: "Resume Builder",
          description: "I made a resume site.",
          technologies: ["React", "TypeScript"],
        }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      description: "Built a browser resume editor with live preview.",
    });
  });

  it("routes kind=coverLetter to a cover letter paragraph rewrite", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"text":"I would love to bring my backend work to Acme."}' } }] }),
    }) as unknown as typeof fetch;

    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "coverLetter",
          section: "Why you're interested",
          text: "I want to work at Acme.",
          position: "Backend Engineer",
          company: "Acme",
        }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ text: "I would love to bring my backend work to Acme." });
  });

  it("rejects an empty cover letter paragraph before calling Groq", async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", {
        method: "POST",
        body: JSON.stringify({ kind: "coverLetter", section: "Opening", text: "  " }),
      }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: "Write this paragraph first (up to 1200 characters), then try the AI rewrite.",
      code: "invalid",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Groq request settings", () => {
  const groqOk = (content: string) =>
    jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });

  it("leaves reasoning room on gpt-oss so a long summary can finish", async () => {
    const fetchMock = groqOk('{"summary":"Staff backend engineer."}');
    global.fetch = fetchMock as unknown as typeof fetch;
    await rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test", GROQ_MODEL: "openai/gpt-oss-120b" }, { summary: "x".repeat(790) });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    // The old 400-token cap ran out mid-answer on long summaries (Groq 400 json_validate_failed).
    expect(sent.max_completion_tokens).toBeGreaterThanOrEqual(1500);
    expect(sent.reasoning_effort).toBe("low");
  });

  it("doesn't send reasoning_effort to models that don't take it", async () => {
    const fetchMock = groqOk('{"summary":"Staff backend engineer."}');
    global.fetch = fetchMock as unknown as typeof fetch;
    await rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test", GROQ_MODEL: "llama-3.3-70b-versatile" }, { summary: "Hi" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).not.toHaveProperty("reasoning_effort");
  });
});

describe("classifyGroqFailure", () => {
  it("sorts Groq failures into reasons the user can act on", () => {
    expect(classifyGroqFailure(429, {})).toMatchObject({ status: 429, code: "quota" });
    expect(classifyGroqFailure(400, { code: "json_validate_failed", message: "max completion tokens reached" })).toMatchObject({
      code: "incomplete",
      error: AI_MESSAGES.incomplete,
    });
    expect(classifyGroqFailure(400, { code: "context_length_exceeded" })).toMatchObject({ code: "too_long" });
    expect(classifyGroqFailure(401, { code: "invalid_api_key" })).toMatchObject({ status: 503, code: "unavailable" });
    expect(classifyGroqFailure(503, {})).toMatchObject({ status: 503, code: "busy" });
    expect(classifyGroqFailure(400, {})).toMatchObject({ code: "unavailable" });
  });

  it("reports a truncated Groq answer to the browser as incomplete, with its reason code", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: "json_validate_failed", message: "max completion tokens reached before generating a valid document" } }),
    }) as unknown as typeof fetch;
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleOptimizePost(
      new Request("http://localhost/api/optimize", { method: "POST", body: JSON.stringify({ kind: "summary", summary: "A summary." }) }),
      { GROQ_API_KEY: "gsk_test" },
    );
    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({ error: AI_MESSAGES.incomplete, code: "incomplete" });
    expect(errorLog).toHaveBeenCalledWith("[groq] error", 400, "json_validate_failed", expect.any(String));
    errorLog.mockRestore();
  });

  it("keeps the setup hint out of the toast when the key is missing", async () => {
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
    const result = await rewriteSummaryWithGroq({}, { summary: "A summary." });
    expect(result).toMatchObject({ status: 503, code: "not_configured", error: AI_MESSAGES.not_configured });
    expect(JSON.stringify(result)).not.toMatch(/GROQ_API_KEY|\.env/);
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining("GROQ_API_KEY"));
    errorLog.mockRestore();
  });
});


describe("retrying a rejected JSON generation", () => {
  const groq400 = {
    ok: false,
    status: 400,
    json: async () => ({ error: { code: "json_validate_failed", message: "Failed to generate JSON" } }),
  };
  const groq200 = { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"summary":"Fixed."}' } }] }) };

  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("tries once more and returns the second answer", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(groq400).mockResolvedValueOnce(groq200);
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test" }, { summary: "A summary." })).resolves.toEqual({ summary: "Fixed." });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up on a model after its second rejection and tries the next one", async () => {
    const fetchMock = jest.fn().mockResolvedValue(groq400);
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test" }, { summary: "A summary." })).resolves.toMatchObject({ code: "incomplete" });
    // Two tries on each of the three Groq models.
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("doesn't retry the used-up quota on the same model", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) });
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test" }, { summary: "A summary." })).resolves.toMatchObject({ code: "quota" });
    // One try per Groq model, never the same one twice.
    const models = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body as string).model);
    expect(models).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]);
  });
});

describe("free provider chain", () => {
  const GROQ_ONLY = { GROQ_API_KEY: "gsk_test" };
  const BOTH = { GROQ_API_KEY: "gsk_test", MISTRAL_API_KEY: "mistral_test" };

  const reply = (content: string) => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
  });
  const refuse = (status: number, retryAfter?: string) => ({
    ok: false,
    status,
    headers: new Headers(retryAfter ? { "retry-after": retryAfter } : {}),
    json: async () => ({}),
  });
  const summary = (text: string) => reply(JSON.stringify({ summary: text }));

  let fetchMock: jest.Mock;
  const install = (...responses: unknown[]) => {
    fetchMock = jest.fn();
    for (const response of responses) fetchMock.mockResolvedValueOnce(response);
    global.fetch = fetchMock as unknown as typeof fetch;
  };
  const sent = (i: number) => JSON.parse(fetchMock.mock.calls[i][1].body as string);
  const models = () => fetchMock.mock.calls.map((call) => JSON.parse(call[1].body as string).model);
  const urls = () => fetchMock.mock.calls.map((call) => call[0]);

  const post = (body: unknown, env: Parameters<typeof handleOptimizePost>[1] = BOTH) =>
    handleOptimizePost(new Request("http://localhost/api/optimize", { method: "POST", body: JSON.stringify(body) }), env);

  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("answers from the first Groq model without touching the others", async () => {
    install(summary("First."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "First." });
    expect(models()).toEqual(["openai/gpt-oss-120b"]);
  });

  it("moves to gpt-oss-20b when gpt-oss-120b is out", async () => {
    install(refuse(429), summary("From 20b."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From 20b." });
    expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("moves to Qwen when both gpt-oss models are out", async () => {
    install(refuse(429), refuse(429), summary("From Qwen."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From Qwen." });
    expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]);
  });

  it("moves to Mistral when every Groq model is out", async () => {
    install(refuse(429), refuse(429), refuse(429), summary("From Mistral."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From Mistral." });
    expect(urls()[3]).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(models()[3]).toBe("ministral-14b-latest");
    expect(fetchMock.mock.calls[3][1].headers.authorization).toBe("Bearer mistral_test");
  });

  it("moves to the second Mistral model when the first is out", async () => {
    install(refuse(429), refuse(429), refuse(429), refuse(429), summary("From Ministral 8B."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From Ministral 8B." });
    expect(models().slice(3)).toEqual(["ministral-14b-latest", "ministral-8b-latest"]);
  });

  it("reports the free limit as used up only when every provider is out", async () => {
    install(refuse(429), refuse(429), refuse(429), refuse(429, "3600"), refuse(429, "3600"));
    const res = await post({ kind: "summary", summary: "One." });
    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toEqual({ error: AI_MESSAGES.quota, code: "quota" });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("calls a per-minute limit busy, so the browser doesn't hide the button for hours", async () => {
    install(refuse(429, "20"), refuse(429, "20"), refuse(429, "20"), refuse(429, "30"), refuse(429, "30"));
    const res = await post({ kind: "summary", summary: "One." });
    await expect(res.json()).resolves.toMatchObject({ code: "busy" });
  });

  it("moves on when a provider is down or can't be reached", async () => {
    fetchMock = jest
      .fn()
      .mockResolvedValueOnce(refuse(503))
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(summary("From Qwen."));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From Qwen." });
  });

  it("moves on past a rejected key or retired model", async () => {
    install(refuse(401), summary("From 20b."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From 20b." });
  });

  it("stops at once on text that's too long, since every provider would refuse it", async () => {
    install(refuse(413));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toMatchObject({ code: "too_long" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("prefers a busy provider's error over the used-up limit", async () => {
    install(refuse(429), refuse(429), refuse(429), refuse(503), refuse(429));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toMatchObject({ code: "busy" });
  });

  it("skips Mistral without a request when its key isn't set", async () => {
    install(refuse(429), refuse(429), refuse(429));
    await rewriteSummaryWithGroq(GROQ_ONLY, { summary: "One." });
    expect(urls().every((url) => url === "https://api.groq.com/openai/v1/chat/completions")).toBe(true);
  });

  it("goes straight to Mistral when only its key is set", async () => {
    install(summary("From Mistral."));
    await expect(rewriteSummaryWithGroq({ MISTRAL_API_KEY: "mistral_test" }, { summary: "One." })).resolves.toEqual({
      summary: "From Mistral.",
    });
    expect(urls()).toEqual(["https://api.mistral.ai/v1/chat/completions"]);
  });

  it("uses the configured Groq model first and doesn't repeat it", async () => {
    install(refuse(429), refuse(429), summary("From Qwen."));
    await rewriteSummaryWithGroq({ GROQ_API_KEY: "gsk_test", GROQ_MODEL: "openai/gpt-oss-20b" }, { summary: "One." });
    expect(models()).toEqual(["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
  });

  it("skips a model that just ran out, then tries it again after its wait", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    install(refuse(429, "600"), summary("First."), summary("Second."), summary("Third."));
    await rewriteSummaryWithGroq(BOTH, { summary: "One." });
    await rewriteSummaryWithGroq(BOTH, { summary: "Two." });
    expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b", "openai/gpt-oss-20b"]);

    now.mockReturnValue(1_000_000 + 601_000);
    await rewriteSummaryWithGroq(BOTH, { summary: "Three." });
    expect(models()[3]).toBe("openai/gpt-oss-120b");
  });

  it("retries a rejected JSON answer once per provider, not once per chain", async () => {
    const invalidJson = {
      ok: false,
      status: 400,
      json: async () => ({ error: { code: "json_validate_failed", message: "Failed to generate JSON" } }),
    };
    install(invalidJson, invalidJson, summary("From 20b."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From 20b." });
    expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("sends Mistral max_tokens and no Groq-only settings", async () => {
    install(summary("From Mistral."));
    await rewriteSummaryWithGroq({ MISTRAL_API_KEY: "mistral_test" }, { summary: "One." });
    const body = sent(0);
    expect(body.max_tokens).toBe(1500);
    expect(body).not.toHaveProperty("max_completion_tokens");
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body).not.toHaveProperty("reasoning_format");
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("tries MISTRAL_MODEL first when it's set, then the free Ministral models", async () => {
    install(refuse(429), refuse(429), summary("From Ministral 8B."));
    await rewriteSummaryWithGroq({ MISTRAL_API_KEY: "mistral_test", MISTRAL_MODEL: "open-mistral-nemo" }, { summary: "One." });
    expect(models()).toEqual(["open-mistral-nemo", "ministral-14b-latest", "ministral-8b-latest"]);
  });

  it("hides Qwen's thinking instead of sending it a reasoning effort", async () => {
    install(refuse(429), refuse(429), summary("From Qwen."));
    await rewriteSummaryWithGroq(GROQ_ONLY, { summary: "One." });
    expect(sent(1).reasoning_effort).toBe("low");
    expect(sent(2).reasoning_format).toBe("hidden");
    expect(sent(2)).not.toHaveProperty("reasoning_effort");
  });

  it("treats a Mistral 429 with no wait as a short limit, not a used-up day", async () => {
    install(refuse(429), refuse(429), refuse(429), refuse(429), refuse(429));
    const res = await post({ kind: "summary", summary: "One." });
    await expect(res.json()).resolves.toMatchObject({ code: "busy" });
  });

  it("moves on when one request is too big for a Groq model's per-minute budget", async () => {
    const tooBig = {
      ok: false,
      status: 413,
      json: async () => ({
        error: { code: "rate_limit_exceeded", message: "Request too large for model on tokens per minute (TPM)" },
      }),
    };
    install(tooBig, summary("From 20b."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From 20b." });
  });

  it("doesn't call a rejected key the used-up limit on the next request", async () => {
    // Every model refuses the key; the second request skips them all.
    install(refuse(401), refuse(401), refuse(401));
    await expect(rewriteSummaryWithGroq(GROQ_ONLY, { summary: "One." })).resolves.toMatchObject({ code: "unavailable" });
    const second = await post({ kind: "summary", summary: "Two." }, GROQ_ONLY);
    expect(second.status).toBe(503);
    await expect(second.json()).resolves.toMatchObject({ code: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries an answer it can't use, then asks the next provider", async () => {
    install(reply('{"rewritten":"wrong key"}'), reply('{"rewritten":"again"}'), summary("From 20b."));
    await expect(rewriteSummaryWithGroq(BOTH, { summary: "One." })).resolves.toEqual({ summary: "From 20b." });
    expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("never caches an answer it can't use", async () => {
    fetchMock = jest.fn().mockResolvedValue(reply("not json at all"));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(rewriteSummaryWithGroq(GROQ_ONLY, { summary: "Same." })).resolves.toMatchObject({ code: "malformed" });
    const calls = fetchMock.mock.calls.length;
    fetchMock.mockResolvedValue(summary("Fixed."));
    await expect(rewriteSummaryWithGroq(GROQ_ONLY, { summary: "Same." })).resolves.toEqual({ summary: "Fixed." });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
  });

  describe("AI_PROVIDERS", () => {
    it("tries Mistral first when it's listed first", async () => {
      install(summary("From Mistral."));
      await rewriteSummaryWithGroq({ ...BOTH, AI_PROVIDERS: "mistral,groq" }, { summary: "One." });
      expect(urls()[0]).toBe("https://api.mistral.ai/v1/chat/completions");
    });

    it("leaves out a provider that isn't listed, even with its key set", async () => {
      install(refuse(429), refuse(429), refuse(429));
      await rewriteSummaryWithGroq({ ...BOTH, AI_PROVIDERS: "groq" }, { summary: "One." });
      expect(urls().every((url) => url === "https://api.groq.com/openai/v1/chat/completions")).toBe(true);
    });

    it("turns free AI off when empty, and says so in the log", async () => {
      install();
      await expect(rewriteSummaryWithGroq({ ...BOTH, AI_PROVIDERS: "" }, { summary: "One." })).resolves.toMatchObject({
        code: "not_configured",
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith("Free AI is off: AI_PROVIDERS is empty.");
    });

    it("has no Groq for suggestions when only Mistral is listed", async () => {
      install();
      const res = await post({ kind: "suggest", role: "Pharmacist" }, { ...BOTH, AI_PROVIDERS: "mistral" });
      await expect(res.json()).resolves.toMatchObject({ code: "not_configured" });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("bullet suggestions", () => {
    const ideas = reply(JSON.stringify({ bullets: ["Did a thing"] }));

    it("never go to Mistral, and Groq running out isn't reported as the used-up limit", async () => {
      install(refuse(429), refuse(429), refuse(429));
      const res = await post({ kind: "suggest", role: "Pharmacist" });
      expect(urls().every((url) => url === "https://api.groq.com/openai/v1/chat/completions")).toBe(true);
      const body = (await res.json()) as { code: string };
      // A quota code would make the form hide every AI button, including the
      // rewrites Mistral can still answer.
      expect(body.code).toBe("unavailable");
    });

    it("ask again for Get new points instead of repeating the last answer", async () => {
      install(ideas, reply(JSON.stringify({ bullets: ["Counseled patients"] })));
      await post({ kind: "suggest", role: "Pharmacist" });
      const again = await post({ kind: "suggest", role: "Pharmacist" });
      await expect(again.json()).resolves.toEqual({ bullets: ["Counseled patients"] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("come from the next Groq model when the first is out", async () => {
      install(refuse(429), ideas);
      const res = await post({ kind: "suggest", role: "Pharmacist" });
      await expect(res.json()).resolves.toEqual({ bullets: ["Did a thing"] });
      expect(models()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
    });
  });

  describe("answer cache", () => {
    it("answers the same text a second time without calling the AI", async () => {
      install(summary("Cached."));
      await rewriteSummaryWithGroq(BOTH, { summary: "Same." });
      await expect(rewriteSummaryWithGroq(BOTH, { summary: "Same." })).resolves.toEqual({ summary: "Cached." });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("calls the AI for different text", async () => {
      install(summary("First."), summary("Second."));
      await rewriteSummaryWithGroq(BOTH, { summary: "One." });
      await expect(rewriteSummaryWithGroq(BOTH, { summary: "Two." })).resolves.toEqual({ summary: "Second." });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("doesn't keep failures", async () => {
      install(refuse(503), refuse(503), refuse(503), refuse(503), refuse(503), summary("Recovered."));
      await expect(rewriteSummaryWithGroq(BOTH, { summary: "Same." })).resolves.toMatchObject({ code: "busy" });
      await expect(rewriteSummaryWithGroq(BOTH, { summary: "Same." })).resolves.toEqual({ summary: "Recovered." });
    });

    it("drops the oldest answer once it holds 100", async () => {
      fetchMock = jest.fn().mockResolvedValue(summary("Answer."));
      global.fetch = fetchMock as unknown as typeof fetch;
      for (let i = 0; i <= 100; i++) await rewriteSummaryWithGroq(BOTH, { summary: `Text ${i}` });
      expect(fetchMock).toHaveBeenCalledTimes(101);
      await rewriteSummaryWithGroq(BOTH, { summary: "Text 0" });
      expect(fetchMock).toHaveBeenCalledTimes(102);
      await rewriteSummaryWithGroq(BOTH, { summary: "Text 100" });
      expect(fetchMock).toHaveBeenCalledTimes(102);
    });

    it("forgets an answer after 30 minutes", async () => {
      const now = jest.spyOn(Date, "now").mockReturnValue(5_000_000);
      install(summary("Old."), summary("New."));
      await rewriteSummaryWithGroq(BOTH, { summary: "Same." });
      now.mockReturnValue(5_000_000 + 31 * 60_000);
      await expect(rewriteSummaryWithGroq(BOTH, { summary: "Same." })).resolves.toEqual({ summary: "New." });
    });
  });
});
