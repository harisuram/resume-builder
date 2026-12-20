/**
 * @jest-environment node
 */
import worker from "./index";
import { resetThrottleForTests } from "../lib/optimizeThrottle";
import { resetAiStateForTests } from "../lib/optimizeServer";

const env: Env = { GROQ_API_KEY: "", GROQ_MODEL: "openai/gpt-oss-120b" };

function post(path: string, body: unknown = {}) {
  return worker.fetch(new Request(`https://example.com${path}`, { method: "POST", body: JSON.stringify(body) }), env);
}

beforeEach(() => {
  resetThrottleForTests();
  resetAiStateForTests();
});

describe("optimize Worker", () => {
  it("404s unknown API paths so they never proxy to Groq", async () => {
    const res = await post("/api/other");
    expect(res.status).toBe(404);
  });

  it("rejects non-POST on /api/optimize", async () => {
    const res = await worker.fetch(new Request("https://example.com/api/optimize"), env);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("rejects non-POST on /api/import", async () => {
    const res = await worker.fetch(new Request("https://example.com/api/import"), env);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("returns 503 on /api/import when the Groq secret is not configured", async () => {
    const res = await post("/api/import", { text: "Jordan Lee\nSoftware Engineer\nWork History\nAcme Corp" });
    expect(res.status).toBe(503);
  });
});

describe("Mistral fallback settings", () => {
  afterEach(() => jest.restoreAllMocks());

  it("passes the Mistral secret and model through to the chain", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"summary":"From Mistral."}' } }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const res = await worker.fetch(
      new Request("https://example.com/api/optimize", {
        method: "POST",
        body: JSON.stringify({ kind: "summary", summary: "I build backends." }),
      }),
      { ...env, MISTRAL_API_KEY: "mistral_test", MISTRAL_MODEL: "ministral-14b-latest" },
    );
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe("Bearer mistral_test");
  });

  it("still answers with no Mistral secret set", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await post("/api/optimize", { kind: "summary", summary: "I build backends." });
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ code: "not_configured" });
  });
});

describe("per-minute throttle", () => {
  it("answers 429 with code 'throttled' so the browser doesn't mistake it for the used-up quota", async () => {
    resetThrottleForTests();
    const call = () =>
      worker.fetch(
        new Request("https://example.com/api/optimize", { method: "POST", headers: { "cf-connecting-ip": "203.0.113.9" }, body: "{}" }),
        env,
      );
    for (let i = 0; i < 5; i++) await call();
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    await expect(res.json()).resolves.toMatchObject({ code: "throttled" });
  });
});

describe("geo Worker route", () => {
  it("returns the country Cloudflare attached to the request", async () => {
    const req = new Request("https://example.com/api/geo");
    Object.defineProperty(req, "cf", { value: { country: "IN" } });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    await expect(res.json()).resolves.toEqual({ country: "IN" });
  });

  it("falls back to the cf-ipcountry header", async () => {
    const res = await worker.fetch(new Request("https://example.com/api/geo", { headers: { "cf-ipcountry": "us" } }), env);
    await expect(res.json()).resolves.toEqual({ country: "US" });
  });

  it("reports null for unknown and Tor traffic", async () => {
    for (const code of ["XX", "T1"]) {
      const res = await worker.fetch(new Request("https://example.com/api/geo", { headers: { "cf-ipcountry": code } }), env);
      await expect(res.json()).resolves.toEqual({ country: null });
    }
  });

  it("rejects POST on /api/geo", async () => {
    const res = await post("/api/geo");
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET");
  });
});
