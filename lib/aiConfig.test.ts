import { aiOptions, freeProviders } from "./aiConfig";

describe("freeProviders", () => {
  it("defaults to Groq, then Mistral", () => {
    expect(freeProviders(undefined)).toEqual(["groq", "mistral"]);
  });

  it("follows the order given and drops repeats", () => {
    expect(freeProviders("mistral,groq")).toEqual(["mistral", "groq"]);
    expect(freeProviders(" Groq , groq ")).toEqual(["groq"]);
  });

  it("turns free AI off when empty", () => {
    expect(freeProviders("")).toEqual([]);
  });

  it("ignores a typo instead of switching everything off", () => {
    expect(freeProviders("groq,mistrall")).toEqual(["groq"]);
  });
});

describe("aiOptions", () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_AI_OPTIONS;
  });

  it("offers free AI and an own key by default", () => {
    expect(aiOptions()).toEqual(["free", "own"]);
  });

  it.each([
    ["free", ["free"]],
    ["own", ["own"]],
    ["own, free", ["own", "free"]],
    ["", []],
  ])("reads %j", (value, expected) => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = value;
    expect(aiOptions()).toEqual(expected);
  });
});
