import { AI_LIMITED_UNTIL_KEY } from "../ai";
import { saveAiChoice } from "../aiSource";
import { importResumeFromFile, readsWithoutAi } from "./fromFile";
import { extractResumeText } from "./extractText";
import { parseResumeText } from "./heuristic";

jest.mock("./extractText", () => {
  const actual = jest.requireActual("./extractText") as typeof import("./extractText");
  return {
    ...actual,
    extractResumeText: jest.fn(),
  };
});

jest.mock("./heuristic", () => {
  const actual = jest.requireActual("./heuristic") as typeof import("./heuristic");
  return {
    ...actual,
    parseResumeText: jest.fn(),
  };
});

const mockExtract = extractResumeText as jest.MockedFunction<typeof extractResumeText>;
const mockHeuristic = parseResumeText as jest.MockedFunction<typeof parseResumeText>;

function mockFetch(response: Partial<Response> & { json: () => Promise<unknown> }) {
  global.fetch = jest.fn().mockResolvedValue(response) as unknown as typeof fetch;
}

const FILE = new File(["Jordan Lee\nWork History\nEngineer"], "resume.txt", { type: "text/plain" });

const HEURISTIC = {
  basicInfo: {
    name: "Jordan Lee",
    email: "you@example.com",
    phone: "",
    location: "Austin, TX",
    links: {},
  },
  sections: { skills: ["Go"] },
  filled: ["basicInfo", "skills"] as const,
};

beforeEach(() => {
  localStorage.clear();
  mockExtract.mockResolvedValue("Jordan Lee\nWork History\nEngineer at Acme");
  mockHeuristic.mockReturnValue(HEURISTIC as never);
});

describe("importResumeFromFile", () => {
  it("merges the AI payload over the local parse", async () => {
    mockFetch({
      ok: true,
      status: 200,
      json: async () => ({
        resume: {
          basicInfo: { name: "Jordan Lee", email: "you@example.com", location: "Austin, TX" },
          experience: [{ company: "Acme", role: "Engineer", bullets: ["Shipped"] }],
        },
      }),
    });
    const imported = await importResumeFromFile(FILE);
    expect(imported.sections.experience?.[0].company).toBe("Acme");
    expect(imported.sections.skills).toEqual(["Go"]);
  });

  it("falls back to the local parse when the API fails", async () => {
    mockFetch({ ok: false, status: 502, json: async () => ({ error: "nope" }) });
    const imported = await importResumeFromFile(FILE);
    expect(imported.basicInfo.name).toBe("Jordan Lee");
    expect(imported.sections.skills).toEqual(["Go"]);
  });

  it("doesn't call the AI when the local parse already read the whole resume", async () => {
    mockHeuristic.mockReturnValue(COMPLETE as never);
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    const imported = await importResumeFromFile(FILE);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(imported.sections.experience?.[0].company).toBe("Acme");
  });

  it("keeps the local parse when the AI limit is used up and the file was partly read", async () => {
    localStorage.setItem(AI_LIMITED_UNTIL_KEY, String(Date.now() + 60_000));
    const imported = await importResumeFromFile(FILE);
    expect(imported.basicInfo.name).toBe("Jordan Lee");
    expect(imported.sections.skills).toEqual(["Go"]);
  });

  it("says the AI limit is used up when nothing could be read without it", async () => {
    localStorage.setItem(AI_LIMITED_UNTIL_KEY, String(Date.now() + 60_000));
    mockHeuristic.mockReturnValue({
      basicInfo: { name: "", email: "", phone: "", location: "", links: {} },
      sections: {},
      filled: [],
    } as never);
    await expect(importResumeFromFile(FILE)).rejects.toThrow(/free AI limit is used up/);
  });
});

const COMPLETE = {
  basicInfo: { name: "Jordan Lee", email: "you@example.com", phone: "", location: "Austin, TX", links: {} },
  sections: {
    experience: [{ company: "Acme", role: "Engineer", startDate: "2021-01", bullets: ["Shipped the billing service"] }],
    education: [{ institution: "UT Austin", degree: "BS", startDate: "2016-08" }],
    skills: ["Go"],
  },
  filled: ["basicInfo", "experience", "education", "skills"],
};

describe("importing with the person's own key", () => {
  it("reads the resume through their provider, not this site's server", async () => {
    saveAiChoice({ mode: "own", provider: "mistral", model: "mistral-small-latest", key: "user-key", remember: false });
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          { message: { content: JSON.stringify({ experience: [{ company: "Acme", role: "Engineer", bullets: ["Shipped"] }] }) } },
        ],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const imported = await importResumeFromFile(FILE);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(fetchMock.mock.calls.some((call) => String(call[0]).startsWith("/api/"))).toBe(false);
    expect(imported.sections.experience?.[0].company).toBe("Acme");
  });

  it("says the key is the problem when the file couldn't be read without it", async () => {
    saveAiChoice({ mode: "own", provider: "mistral", model: "m", key: "bad-key", remember: false });
    mockHeuristic.mockReturnValue({
      basicInfo: { name: "", email: "", phone: "", location: "", links: {} },
      sections: {},
      filled: [],
    } as never);
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, text: async () => "", json: async () => ({}) }) as unknown as typeof fetch;
    await expect(importResumeFromFile(FILE)).rejects.toMatchObject({ code: "key_invalid" });
  });

  it("keeps the local parse when this visit has no key", async () => {
    saveAiChoice({ mode: "own", provider: "mistral", model: "m", key: "", remember: false });
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    const imported = await importResumeFromFile(FILE);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(imported.sections.skills).toEqual(["Go"]);
  });
});

describe("readsWithoutAi", () => {
  const withSections = (sections: object, basicInfo: object = {}) =>
    ({ ...COMPLETE, basicInfo: { ...COMPLETE.basicInfo, ...basicInfo }, sections: { ...COMPLETE.sections, ...sections } }) as never;

  it("accepts a resume with contact details, complete jobs, education, and skills", () => {
    expect(readsWithoutAi(COMPLETE as never)).toBe(true);
  });

  it("counts internships and part-time jobs as work history", () => {
    expect(readsWithoutAi(withSections({ experience: undefined, internships: COMPLETE.sections.experience }))).toBe(true);
  });

  it("sends the file to the AI when anything is missing", () => {
    expect(readsWithoutAi(withSections({}, { name: "" }))).toBe(false);
    expect(readsWithoutAi(withSections({}, { email: "", phone: "" }))).toBe(false);
    expect(readsWithoutAi(withSections({ experience: [] }))).toBe(false);
    expect(readsWithoutAi(withSections({ education: [] }))).toBe(false);
    expect(readsWithoutAi(withSections({ skills: [] }))).toBe(false);
  });

  it("sends the file to the AI when a job is missing its role, company, or points", () => {
    const job = COMPLETE.sections.experience[0];
    expect(readsWithoutAi(withSections({ experience: [{ ...job, role: "" }] }))).toBe(false);
    expect(readsWithoutAi(withSections({ experience: [{ ...job, company: " " }] }))).toBe(false);
    expect(readsWithoutAi(withSections({ experience: [{ ...job, bullets: [] }] }))).toBe(false);
  });
});
