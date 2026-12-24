import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AiLimitError, optimizeExperienceBullets, suggestExperienceBullets } from "@/lib/ai";
import { closeAiSettings, resetAiSourceForTests, saveAiChoice, useAiSourceStore } from "@/lib/aiSource";
import tradesPoints from "@/lib/bulletLibrary/trades";
import { useBuilderStore } from "@/lib/store";
import { useToastStore } from "@/lib/toast";
import { ToastHost } from "@/components/ui/Toast";
import { ExperienceForm } from "./ExperienceForm";

// jest.mock's target must resolve through Jest's own resolver, which has no
// "@/" alias (that rewrite happens later, via SWC) — a relative path here
// still registers against the same resolved module as the "@/lib/ai" import.
jest.mock("../../../lib/ai", () => ({
  AiLimitError: class AiLimitError extends Error {},
  AI_LIMITED_UNTIL_KEY: "ai-optimize-limited-until",
  AI_BACKOFF_MS: 4 * 60 * 60 * 1000,
  optimizeExperienceBullets: jest.fn(),
  suggestExperienceBullets: jest.fn(),
}));
const mockOptimize = optimizeExperienceBullets as jest.Mock;
const mockSuggest = suggestExperienceBullets as jest.Mock;

/** The point text on each card in the suggestions dialog. */
const shownPoints = (dialog: HTMLElement) =>
  Array.from(dialog.querySelectorAll("ul button > span:first-child")).map((node) => node.textContent ?? "");

beforeEach(() => {
  act(() => {
    useBuilderStore.getState().resetStore();
  });
  mockOptimize.mockReset();
  mockSuggest.mockReset();
  localStorage.clear();
  useToastStore.getState().clear();
});

describe.each([
  ["experience", "Experience"],
  ["internships", "Internships"],
  ["partTime", "Part-time work"],
] as const)("ExperienceForm (%s)", (sectionKey, title) => {
  it("shows the given title and help text", () => {
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="Some help text" />);
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText("Some help text")).toBeInTheDocument();
  });

  it("adds an entry with company, role, and one blank bullet", async () => {
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByText(new RegExp(`\\+ Add (experience|role)`)));

    await userEvent.type(screen.getByPlaceholderText("Acme Corp"), "Acme Corp");
    await userEvent.type(screen.getByPlaceholderText(/Software Engineer, Pharmacist, Architect/), "Engineer");

    const list = useBuilderStore.getState().sections[sectionKey]!;
    expect(list[0].company).toBe("Acme Corp");
    expect(list[0].role).toBe("Engineer");
    expect(list[0].bullets).toEqual([""]);
  });

  it("keeps end date and Present disabled until a start date is set", async () => {
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByText(new RegExp(`\\+ Add (experience|role)`)));

    expect(screen.getByLabelText("End date")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Present" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2020-01" } });
    expect(screen.getByLabelText("End date")).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Present" })).toBeEnabled();
  });

  it("fills the role from the suggestion list", async () => {
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByText(new RegExp(`\\+ Add (experience|role)`)));
    await userEvent.click(screen.getByPlaceholderText(/Software Engineer, Pharmacist, Architect/));
    await userEvent.click(screen.getByRole("option", { name: "Software Engineer" }));
    expect(useBuilderStore.getState().sections[sectionKey]![0].role).toBe("Software Engineer");
  });

  it("shows required-field errors after blur", async () => {
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByText(new RegExp(`\\+ Add (experience|role)`)));
    await userEvent.click(screen.getByPlaceholderText("Acme Corp"));
    await userEvent.tab();
    expect(screen.getByText("Enter the company or organization.")).toBeInTheDocument();
  });

  it("adds and removes bullets", async () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: [""] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.type(screen.getByPlaceholderText("Shipped a feature that increased signups by 12%"), "Did a thing");
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Did a thing"]);
    expect(screen.queryByRole("button", { name: /Copy all points/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("+ Add bullet"));
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Did a thing", ""]);
    expect(screen.getByRole("button", { name: /Copy all points/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Bullet 2" })).toHaveFocus();

    const removeBulletButtons = screen.getAllByRole("button", { name: "Remove bullet" });
    await userEvent.click(removeBulletButtons[removeBulletButtons.length - 1]);
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Did a thing"]);
  });

  it("shows a skipped notice, and shows the form again once un-skipped elsewhere", () => {
    act(() => useBuilderStore.getState().toggleSkipSection(sectionKey));
    const { rerender } = render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    expect(screen.getByText(new RegExp(`${title} is skipped`))).toBeInTheDocument();

    act(() => useBuilderStore.getState().toggleSkipSection(sectionKey));
    rerender(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    expect(useBuilderStore.getState().sectionStatus[sectionKey]).not.toBe("skipped");
    expect(screen.queryByText(new RegExp(`${title} is skipped`))).not.toBeInTheDocument();
  });

  it("removes a whole entry", async () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: [] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(useBuilderStore.getState().sections[sectionKey]).toEqual([]);
  });

  it("writes Present into the end date and stores a current role when the checkbox is checked", async () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, {
        company: "Acme",
        role: "Eng",
        startDate: "2020-01",
        current: false,
        bullets: [""],
      });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("checkbox", { name: "Present" }));

    const item = useBuilderStore.getState().sections[sectionKey]![0];
    expect(item.current).toBe(true);
    expect(item.endDate).toBeUndefined();
    expect(screen.getByLabelText("End date")).toHaveValue("Present");
  });

  it("places the Present checkbox on the right of the end-date label", () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, {
        company: "Acme",
        role: "Eng",
        startDate: "2020-01",
        current: false,
        bullets: [""],
      });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    const checkbox = screen.getByRole("checkbox", { name: "Present" });
    expect(checkbox.closest("label")?.parentElement).toHaveClass("ml-auto");
  });

  it("hides the Present checkbox once an end date is selected", () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, {
        company: "Acme",
        role: "Eng",
        startDate: "2020-01",
        endDate: "2021-06",
        current: false,
        bullets: [""],
      });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    expect(screen.getByLabelText("End date")).toHaveValue("2021-06");
    expect(screen.queryByRole("checkbox", { name: "Present" })).not.toBeInTheDocument();
  });

  it("replaces bullets with the AI-optimized version on success", async () => {
    mockOptimize.mockResolvedValue(["Shipped a rewritten bullet"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: ["Did a thing"] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));

    expect(mockOptimize).toHaveBeenCalledWith({ role: "Eng", company: "Acme", bullets: ["Did a thing"] });
    await waitFor(() =>
      expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Shipped a rewritten bullet"]),
    );
  });

  it("shows the original bullets with Undo after an AI rewrite", async () => {
    mockOptimize.mockResolvedValue(["Improved page load speed", "Mentored new hires"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, {
        company: "Acme",
        role: "Eng",
        startDate: "2020-01",
        bullets: ["Made pages load faster", "", "Helped new hires"],
      });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));

    await waitFor(() =>
      expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual([
        "Improved page load speed",
        "Mentored new hires",
      ]),
    );
    const original = screen.getByText("Original:").parentElement!;
    expect(original).toHaveTextContent("Made pages load faster");
    expect(original).toHaveTextContent("Helped new hires");
    await userEvent.click(screen.getByRole("button", { name: "Undo AI rewrite" }));
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual([
      "Made pages load faster",
      "",
      "Helped new hires",
    ]);
    expect(screen.queryByRole("button", { name: "Undo AI rewrite" })).not.toBeInTheDocument();
  });

  it("drops the Undo once a bullet is edited again", async () => {
    mockOptimize.mockResolvedValue(["Improved page load speed"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: ["Made pages load faster"] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));
    await screen.findByRole("button", { name: "Undo AI rewrite" });

    await userEvent.type(screen.getByLabelText("Bullet 1"), "!");

    expect(screen.queryByRole("button", { name: "Undo AI rewrite" })).not.toBeInTheDocument();
  });

  it("keeps the person's own wording for a bullet the AI added claims to", async () => {
    mockOptimize.mockResolvedValue(["Cut page load time by 40% with Kubernetes", "Mentored new hires"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, {
        company: "Acme",
        role: "Eng",
        startDate: "2020-01",
        bullets: ["Made pages load faster", "Helped new hires"],
      });
    });
    render(
      <>
        <ExperienceForm sectionKey={sectionKey} title={title} help="help" />
        <ToastHost />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));

    await waitFor(() =>
      expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual([
        "Made pages load faster",
        "Mentored new hires",
      ]),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/“40%”, “Kubernetes”.*kept as you wrote it/);
  });

  it("leaves the bullets alone when every rewritten bullet adds a claim", async () => {
    mockOptimize.mockResolvedValue(["Led a team of 5 engineers"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: ["Led the backend team"] });
    });
    render(
      <>
        <ExperienceForm sectionKey={sectionKey} title={title} help="help" />
        <ToastHost />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/“5”.*wasn't changed/));
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Led the backend team"]);
    expect(screen.queryByRole("button", { name: "Undo AI rewrite" })).not.toBeInTheDocument();
  });

  it("hides the AI button once the free quota is hit", async () => {
    mockOptimize.mockRejectedValue(
      new AiLimitError("The free AI rewrite limit is used up. Try another writing tool, or polish this section yourself."),
    );
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Eng", startDate: "2020-01", bullets: ["Did a thing"] });
    });
    render(
      <>
        <ExperienceForm sectionKey={sectionKey} title={title} help="help" />
        <ToastHost />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: /Make ATS-friendly/ }));

    await waitFor(() => expect(screen.queryByRole("button", { name: /Make ATS-friendly/ })).not.toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/free AI rewrite limit is used up/i);
    expect(Number(localStorage.getItem("ai-optimize-limited-until"))).toBeGreaterThan(Date.now());
  });

  it("keeps Suggest points disabled until a role is entered", () => {
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "", startDate: "", bullets: [""] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);
    expect(screen.getByRole("button", { name: /Suggest points/ })).toBeDisabled();
  });

  it("adds AI-suggested points once each, filling the blank row first", async () => {
    mockSuggest.mockResolvedValue(["Dispensed prescriptions accurately", "Counseled patients on medication use"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "Acme", role: "Pharmacist", startDate: "", bullets: [""] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    const dialog = await screen.findByRole("dialog", { name: "Pharmacist" });
    expect(mockSuggest).toHaveBeenCalledWith({ role: "Pharmacist", company: "Acme" });
    expect(dialog).toHaveTextContent("Suggested points");

    const first = await screen.findByRole("button", { name: /Dispensed prescriptions accurately/ });
    await userEvent.click(first);
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Dispensed prescriptions accurately"]);
    expect(first).toBeDisabled();
    expect(first).toHaveTextContent("Added");

    await userEvent.click(first);
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: /Counseled patients/ }));
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual([
      "Dispensed prescriptions accurately",
      "Counseled patients on medication use",
    ]);
    expect(screen.getByRole("button", { name: "Add all (0)" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("adds every remaining point at once and remembers the role's suggestions", async () => {
    mockSuggest.mockResolvedValue(["One", "Two", "Three"]);
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "", role: "Chef", startDate: "", bullets: ["Two"] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Add all (2)" }));
    expect(useBuilderStore.getState().sections[sectionKey]![0].bullets).toEqual(["Two", "One", "Three"]);

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    await screen.findByRole("dialog");
    expect(mockSuggest).toHaveBeenCalledTimes(1);
  });

  it("falls back to the job family's built-in points when AI fails", async () => {
    mockSuggest.mockRejectedValue(new AiLimitError("quota"));
    act(() => {
      useBuilderStore.getState().addListItem(sectionKey, { company: "", role: "Welder", startDate: "", bullets: [""] });
    });
    render(<ExperienceForm sectionKey={sectionKey} title={title} help="help" />);

    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toHaveTextContent("Suggested points"));
    expect(dialog).not.toHaveTextContent(/AI isn.t available/i);
    expect(shownPoints(dialog)).toHaveLength(20);
    expect(shownPoints(dialog).every((point) => tradesPoints.includes(point))).toBe(true);
    expect(Number(localStorage.getItem("ai-optimize-limited-until"))).toBeGreaterThan(Date.now());
  });
});

describe("Suggest points before an AI is picked", () => {
  it("still opens with the built-in points when the AI choice is cancelled", async () => {
    resetAiSourceForTests();
    act(() => {
      useBuilderStore.getState().addListItem("experience", { company: "", role: "Welder", startDate: "", bullets: [""] });
    });
    render(<ExperienceForm sectionKey="experience" title="Experience" help="help" />);
    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    expect(useAiSourceStore.getState().dialogOpen).toBe(true);
    act(() => closeAiSettings(false));

    const dialog = await screen.findByRole("dialog", { name: "Welder" });
    await waitFor(() => expect(shownPoints(dialog)).toHaveLength(20));
    expect(shownPoints(dialog).every((point) => tradesPoints.includes(point))).toBe(true);
    expect(mockSuggest).not.toHaveBeenCalled();
  });

  it("says what's wrong with the person's own key, and shows the built-in points meanwhile", async () => {
    saveAiChoice({ mode: "own", provider: "openai", model: "gpt-5-mini", key: "sk-user", remember: false });
    mockSuggest.mockRejectedValue(
      Object.assign(new Error("Your AI key wasn't accepted. Check it in AI settings."), { ownKey: true }),
    );
    act(() => {
      useBuilderStore.getState().addListItem("experience", { company: "", role: "Welder", startDate: "", bullets: [""] });
    });
    render(
      <>
        <ExperienceForm sectionKey="experience" title="Experience" help="help" />
        <ToastHost />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    expect(await screen.findByText("Your AI key wasn't accepted. Check it in AI settings.")).toBeInTheDocument();
    const dialog = await screen.findByRole("dialog", { name: "Welder" });
    await waitFor(() => expect(shownPoints(dialog)).toHaveLength(20));
  });
});

describe("built-in suggested points", () => {
  const openFor = async (role: string) => {
    act(() => {
      useBuilderStore.getState().addListItem("experience", { company: "", role, startDate: "", bullets: [""] });
    });
    render(<ExperienceForm sectionKey="experience" title="Experience" help="help" />);
    await userEvent.click(screen.getByRole("button", { name: /Suggest points/ }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(shownPoints(dialog)).toHaveLength(20));
    return dialog;
  };

  it("look the same as AI points when the AI can't answer", async () => {
    mockSuggest.mockRejectedValue(new Error("offline"));
    const dialog = await openFor("Welder");
    expect(dialog).toHaveTextContent("Suggested points");
    expect(dialog).not.toHaveTextContent("AI suggestions");
    expect(screen.getByRole("button", { name: /Get new points/ })).toBeInTheDocument();
    // A one-off failure isn't the used-up limit, so the AI buttons stay up.
    expect(localStorage.getItem("ai-optimize-limited-until")).toBeNull();
  });

  it("swap in 20 points not shown yet, without asking the AI again", async () => {
    mockSuggest.mockRejectedValue(new AiLimitError("quota"));
    const dialog = await openFor("Welder");
    const first = shownPoints(dialog);

    await userEvent.click(screen.getByRole("button", { name: /Get new points/ }));
    await waitFor(() => expect(shownPoints(dialog)).not.toEqual(first));
    const second = shownPoints(dialog);
    expect(second).toHaveLength(20);
    expect(second.filter((point) => first.includes(point))).toEqual([]);
    expect(second.every((point) => tradesPoints.includes(point))).toBe(true);
    expect(mockSuggest).toHaveBeenCalledTimes(1);
  });

  it("are shown straight away while the AI limit is used up", async () => {
    localStorage.setItem("ai-optimize-limited-until", String(Date.now() + 60_000));
    const dialog = await openFor("Welder");
    expect(mockSuggest).not.toHaveBeenCalled();
    expect(shownPoints(dialog).every((point) => tradesPoints.includes(point))).toBe(true);
  });

  it("can still be added one at a time or all at once", async () => {
    mockSuggest.mockRejectedValue(new Error("offline"));
    const dialog = await openFor("Welder");
    const [point] = shownPoints(dialog);
    await userEvent.click(screen.getByRole("button", { name: new RegExp(point.replace(/[[\]().*+?^$|\\]/g, "\\$&")) }));
    expect(useBuilderStore.getState().sections.experience![0].bullets).toEqual([point]);

    await userEvent.click(screen.getByRole("button", { name: "Add all (19)" }));
    expect(useBuilderStore.getState().sections.experience![0].bullets).toHaveLength(20);
  });
});


describe("future start dates", () => {
  it("warns, without blocking, when a role starts after this month", () => {
    const next = new Date();
    const year = next.getFullYear() + 1;
    act(() => {
      useBuilderStore.getState().addListItem("experience", {
        company: "Acme",
        role: "Engineer",
        startDate: `${year}-03`,
        endDate: undefined,
        current: true,
        bullets: ["Built things"],
      });
    });
    render(<ExperienceForm sectionKey="experience" title="Experience" help="help" />);
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("This start date is in the future.");
    expect(screen.getByLabelText("Start date")).not.toHaveAttribute("aria-invalid");
    expect(useBuilderStore.getState().sectionStatus.experience).toBe("complete");
  });

  it("says nothing for a past start date", () => {
    act(() => {
      useBuilderStore.getState().addListItem("experience", {
        company: "Acme",
        role: "Engineer",
        startDate: "2019-03",
        endDate: "2020-01",
        bullets: ["Built things"],
      });
    });
    render(<ExperienceForm sectionKey="experience" title="Experience" help="help" />);
    expect(screen.queryByText(/start date is in the future/)).not.toBeInTheDocument();
  });
});
