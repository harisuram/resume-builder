import {
  AI_OWN_KEY_KEY,
  AI_SOURCE_KEY,
  closeAiSettings,
  currentOwnKey,
  ensureAiSource,
  forgetOwnKey,
  loadAiSource,
  openAiSettings,
  resetAiSourceForTests,
  saveAiChoice,
  useAiSourceStore,
} from "./aiSource";

const OWN = { mode: "own" as const, provider: "openai" as const, model: "gpt-5-mini", key: "sk-test", remember: false };

/** Forgets what's in memory, as a page reload would. */
function reload() {
  resetAiSourceForTests();
  loadAiSource();
}

beforeEach(() => {
  localStorage.clear();
  resetAiSourceForTests();
});

describe("ensureAiSource", () => {
  it("asks on the first AI click and goes ahead once a choice is saved", async () => {
    const answer = ensureAiSource();
    expect(useAiSourceStore.getState().dialogOpen).toBe(true);
    saveAiChoice({ ...OWN, mode: "free" });
    closeAiSettings(true);
    await expect(answer).resolves.toBe(true);
    expect(useAiSourceStore.getState().dialogOpen).toBe(false);
  });

  it("does nothing when the person cancels", async () => {
    const answer = ensureAiSource();
    closeAiSettings(false);
    await expect(answer).resolves.toBe(false);
    expect(localStorage.getItem(AI_SOURCE_KEY)).toBeNull();
    // Still unpicked, so the next click asks again.
    void ensureAiSource();
    expect(useAiSourceStore.getState().dialogOpen).toBe(true);
  });

  it("goes straight ahead once free AI is picked", async () => {
    saveAiChoice({ ...OWN, mode: "free" });
    await expect(ensureAiSource()).resolves.toBe(true);
    expect(useAiSourceStore.getState().dialogOpen).toBe(false);
  });

  it("goes straight ahead with an own key in memory", async () => {
    saveAiChoice(OWN);
    await expect(ensureAiSource()).resolves.toBe(true);
  });

  it("asks for the key again after a reload when it wasn't remembered", async () => {
    saveAiChoice(OWN);
    reload();
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "own", key: "" });
    void ensureAiSource();
    expect(useAiSourceStore.getState().dialogOpen).toBe(true);
  });

  it("settles an earlier open request as cancelled when the dialog is opened again", async () => {
    const first = openAiSettings();
    const second = openAiSettings();
    await expect(first).resolves.toBe(false);
    closeAiSettings(true);
    await expect(second).resolves.toBe(true);
  });
});

describe("the site's AI options", () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_AI_OPTIONS;
  });

  it("goes straight to free AI without asking when that's all the site offers", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "free";
    localStorage.setItem(AI_SOURCE_KEY, JSON.stringify({ mode: "own", provider: "openai", model: "m", remember: false }));
    await expect(ensureAiSource()).resolves.toBe(true);
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "free", dialogOpen: false });
    expect(currentOwnKey()).toBeNull();
    await expect(openAiSettings()).resolves.toBe(true);
    expect(useAiSourceStore.getState().dialogOpen).toBe(false);
  });

  it("asks only for the key when the site offers only an own key", () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "own";
    void ensureAiSource();
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "own", dialogOpen: true });
  });

  it("runs no AI at all when the site offers none", async () => {
    process.env.NEXT_PUBLIC_AI_OPTIONS = "";
    await expect(ensureAiSource()).resolves.toBe(false);
    expect(useAiSourceStore.getState().dialogOpen).toBe(false);
  });
});

describe("saving the choice", () => {
  it("keeps the key in memory only by default", () => {
    saveAiChoice(OWN);
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBeNull();
    expect(localStorage.getItem(AI_SOURCE_KEY)).not.toContain("sk-test");
    expect(currentOwnKey()).toEqual({ provider: "openai", model: "gpt-5-mini", key: "sk-test", ready: true });
  });

  it("remembers the key on this device only when asked", () => {
    saveAiChoice({ ...OWN, remember: true });
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBe("sk-test");
    reload();
    expect(useAiSourceStore.getState()).toMatchObject({ mode: "own", key: "sk-test", remember: true });
  });

  it("removes a remembered key when remember is turned off", () => {
    saveAiChoice({ ...OWN, remember: true });
    saveAiChoice(OWN);
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBeNull();
  });

  it("forgets the key from memory and the device", () => {
    saveAiChoice({ ...OWN, remember: true });
    forgetOwnKey();
    expect(useAiSourceStore.getState()).toMatchObject({ key: "", remember: false });
    expect(localStorage.getItem(AI_OWN_KEY_KEY)).toBeNull();
    reload();
    expect(useAiSourceStore.getState().key).toBe("");
  });

  it("fills in the provider's suggested model when the model is left blank", () => {
    saveAiChoice({ ...OWN, provider: "anthropic", model: "  " });
    expect(useAiSourceStore.getState().model).toBe("claude-opus-5-5");
  });

  it("sends AI to the free chain unless an own key is picked", () => {
    saveAiChoice({ ...OWN, mode: "free" });
    expect(currentOwnKey()).toBeNull();
  });

  it("treats unreadable saved settings as not picked yet", () => {
    localStorage.setItem(AI_SOURCE_KEY, "{not json");
    reload();
    expect(useAiSourceStore.getState().mode).toBeNull();
  });

  it("ignores an unknown saved provider", () => {
    localStorage.setItem(AI_SOURCE_KEY, JSON.stringify({ mode: "own", provider: "someone-else", model: "x" }));
    reload();
    expect(useAiSourceStore.getState().provider).toBe("openai");
  });
});
