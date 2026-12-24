import { chooseResumeTemplate, persistCurrentResume, startAutosave } from "./persistResume";
import { useBuilderStore } from "./store";
import { useToastStore } from "./toast";

beforeEach(() => {
  localStorage.clear();
  useBuilderStore.getState().resetStore();
  useToastStore.getState().clear();
});

describe("persistCurrentResume", () => {
  it("writes the current draft and marks it saved", () => {
    useBuilderStore.getState().updateBasicInfo({ name: "Jamie" });
    expect(persistCurrentResume()).toBe(true);
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie");
    expect(useBuilderStore.getState().hasSavedCopy).toBe(true);
  });

  it("toasts and returns false when storage is full", () => {
    const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(persistCurrentResume()).toBe(false);
    expect(useToastStore.getState().toasts[0]?.message).toMatch(/Storage may be full/);
    expect(useBuilderStore.getState().hasSavedCopy).toBe(false);
    spy.mockRestore();
  });
});

describe("chooseResumeTemplate", () => {
  it("applies the template and saves the draft right away, with what's been typed", () => {
    useBuilderStore.getState().updateBasicInfo({ name: "Jamie" });
    chooseResumeTemplate("ember");
    expect(useBuilderStore.getState().templateId).toBe("ember");
    const saved = JSON.parse(localStorage.getItem("resumeData")!);
    expect(saved.templateId).toBe("ember");
    expect(saved.basicInfo.name).toBe("Jamie");
    expect(useBuilderStore.getState().hasSavedCopy).toBe(true);
  });
});

describe("never replaces a good draft with an empty one", () => {
  it("leaves a saved draft with content alone when the store is empty", () => {
    useBuilderStore.getState().updateBasicInfo({ name: "Jamie" });
    persistCurrentResume();
    useBuilderStore.getState().resetStore();
    expect(persistCurrentResume()).toBe(true);
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie");
  });

  it("still saves an empty draft when nothing good is saved (a template pick on a blank resume)", () => {
    chooseResumeTemplate("ember");
    expect(JSON.parse(localStorage.getItem("resumeData")!).templateId).toBe("ember");
  });
});

describe("startAutosave", () => {
  const running: { stop: () => void }[] = [];
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    // A failed test mustn't leave its listener saving in the next one.
    for (const autosave of running.splice(0)) autosave.stop();
    jest.useRealTimers();
  });
  const start = (delay: number) => {
    const autosave = startAutosave(delay);
    running.push(autosave);
    return autosave;
  };
  const saved = () => JSON.parse(localStorage.getItem("resumeData") ?? "null");

  it("saves what's typed once typing pauses, not on every keystroke", () => {
    const autosave = start(500);
    const spy = jest.spyOn(Storage.prototype, "setItem");
    for (const name of ["J", "Ja", "Jam", "Jami", "Jamie"]) {
      useBuilderStore.getState().updateBasicInfo({ name });
      jest.advanceTimersByTime(200);
    }
    expect(saved()).toBeNull();
    jest.advanceTimersByTime(500);
    expect(saved().basicInfo.name).toBe("Jamie");
    expect(spy.mock.calls.filter(([key]) => key === "resumeData")).toHaveLength(1);
    spy.mockRestore();
    autosave.stop();
  });

  it("keeps unfinished input: an entry that isn't valid yet is saved as typed", () => {
    const autosave = start(500);
    useBuilderStore.getState().updateBasicInfo({ email: "jamie@" });
    useBuilderStore.getState().addListItem("experience", { role: "", company: "", startDate: "", endDate: "", bullets: [] } as never);
    useBuilderStore.getState().updateListItem("experience", 0, { role: "Engin" });
    jest.advanceTimersByTime(500);
    expect(saved().basicInfo.email).toBe("jamie@");
    expect(saved().sections.experience[0].role).toBe("Engin");
    autosave.stop();
  });

  it("saves at once on flush (switching sections), when the page is hidden, and when it's left", () => {
    const autosave = start(10_000);
    useBuilderStore.getState().updateBasicInfo({ name: "A" });
    autosave.flush();
    expect(saved().basicInfo.name).toBe("A");

    useBuilderStore.getState().updateBasicInfo({ name: "B" });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(saved().basicInfo.name).toBe("B");

    useBuilderStore.getState().updateBasicInfo({ name: "C" });
    window.dispatchEvent(new Event("pagehide"));
    expect(saved().basicInfo.name).toBe("C");
    autosave.stop();
  });

  it("doesn't save when nothing in the draft changed", () => {
    const autosave = start(100);
    useBuilderStore.getState().setHasSavedCopy(true);
    jest.advanceTimersByTime(200);
    autosave.flush();
    expect(saved()).toBeNull();
    autosave.stop();
  });

  it("never overwrites a good draft when the fields are emptied", () => {
    useBuilderStore.getState().updateBasicInfo({ name: "Jamie" });
    persistCurrentResume();
    const autosave = start(100);
    useBuilderStore.getState().updateBasicInfo({ name: "" });
    jest.advanceTimersByTime(200);
    expect(saved().basicInfo.name).toBe("Jamie");
    autosave.stop();
  });

  it("stops listening when stopped, saving what was pending", () => {
    const autosave = start(10_000);
    useBuilderStore.getState().updateBasicInfo({ name: "Pending" });
    autosave.stop();
    expect(saved().basicInfo.name).toBe("Pending");
    useBuilderStore.getState().updateBasicInfo({ name: "After" });
    jest.advanceTimersByTime(20_000);
    window.dispatchEvent(new Event("pagehide"));
    expect(saved().basicInfo.name).toBe("Pending");
  });

  it("toasts once, not on every save, while storage is full", () => {
    const autosave = start(100);
    const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    for (const name of ["A", "B", "C"]) {
      useBuilderStore.getState().updateBasicInfo({ name });
      jest.advanceTimersByTime(200);
    }
    expect(useToastStore.getState().toasts).toHaveLength(1);
    spy.mockRestore();
    autosave.stop();
  });
});
