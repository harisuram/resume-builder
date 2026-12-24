import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { saveResumeData } from "@/lib/storage";
import { dismissBuilderTour } from "@/lib/builderTour";
import { useBuilderStore } from "@/lib/store";
import { useFieldAttention } from "@/lib/fieldAttention";
import { useToastStore } from "@/lib/toast";
import { makeFullResumeData } from "@/test-utils/fixtures";
import { BuilderShell } from "./BuilderShell";

// The PDF engine is ESM-only (react-pdf); the shell's previews and download
// only need a rendered blob here.
jest.mock("../pdf/renderResumePdf", () => ({
  renderResumePdf: async () => new Blob(["%PDF-shell"], { type: "application/pdf" }),
}));

beforeEach(() => {
  useFieldAttention.getState().reset();
  localStorage.clear();
  dismissBuilderTour();
  useBuilderStore.getState().resetStore();
  useToastStore.getState().clear();
  window.history.replaceState({}, "", "/");
});

function nav() {
  return within(screen.getByRole("navigation", { name: "Resume sections" }));
}

describe("BuilderShell", () => {
  it("opens on Basic info with every section listed, no persona gate", async () => {
    render(<BuilderShell />);
    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose file" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import resume" })).toBeInTheDocument();
    expect(nav().getByText("Summary")).toBeInTheDocument();
    expect(nav().getByText("Internships")).toBeInTheDocument();
    expect(screen.queryByText("Which best describes you?")).not.toBeInTheDocument();
  });

  it("auto-loads a previously saved resume on mount", async () => {
    saveResumeData(makeFullResumeData());
    render(<BuilderShell />);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Basic info" })).toBeInTheDocument());
    expect(useBuilderStore.getState().basicInfo.name).toBe("Alexandra Montgomery-Whitfield");
    expect(screen.getByRole("button", { name: "Start new resume" })).toBeInTheDocument();
  });

  it("has no Download shortcut over Save & Next on phones — the ☰ menu's Download item is the way there", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    expect(screen.queryByRole("button", { name: /preview and download/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview resume" })).toBeInTheDocument();
  });

  it("switches the active form panel via the section nav", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Skills"));
    expect(screen.getByText("Tools, methods, and systems — software, data, IT, trades, clinical, and more.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Full name")).not.toBeInTheDocument();
  });

  it("routes every content section key to its matching form", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const routes: [string, string][] = [
      ["Education", "Schools, degrees, and coursework."],
      ["Projects", "Things you built — classwork, side projects, hackathons."],
      ["Internships", "Internships or co-ops you've done, most recent first."],
      ["Part-time work", "Part-time jobs outside of an internship, most recent first."],
      ["Experience", "Paid roles you've held, most recent first."],
      ["Certifications", "Licenses and certifications, with issuing body and date."],
      ["Patents", "Patents granted or pending, with number and date."],
      ["Languages", "Spoken languages, with proficiency."],
      ["Hobbies", "Interests worth listing if they add something the rest of the resume doesn't."],
      ["Soft skills", "How you work with people — communication, leadership, mentoring."],
      ["Additional", "Anything else — publications, volunteer work, awards. Name the heading yourself."],
    ];
    for (const [navLabel, help] of routes) {
      await userEvent.click(nav().getByText(navLabel));
      expect(screen.getByText(help)).toBeInTheDocument();
    }
  });

  it("blocks Next on Basic info until name, email, and location are filled", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    expect(screen.getByRole("button", { name: "Save & Next" })).toBeDisabled();
    expect(screen.getAllByText("Fill in your name, email, and location to continue.")).not.toHaveLength(0);

    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));
    expect(screen.getByRole("button", { name: "Save & Next" })).toBeEnabled();

    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie");
  });

  it("blocks Next on a content section until it's filled in or skipped, and lets Skip past it regardless", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Skills"));

    expect(screen.getByRole("button", { name: "Save & Next" })).toBeDisabled();

    // Skip works even though the section is unresolved — that's its purpose.
    // On a phone Skip and Save & Next share one solid pill so the form
    // text scrolling underneath doesn't show through the pair.
    const skip = screen.getByRole("button", { name: "Skip" });
    expect(skip.parentElement!.className).toContain("max-md:rounded-full");
    expect(skip.parentElement!.className).toContain("max-md:bg-[var(--color-surface)]");
    await userEvent.click(skip);
    expect(useBuilderStore.getState().sectionStatus.skills).toBe("skipped");
    expect(JSON.parse(localStorage.getItem("resumeData")!).sectionStatus.skills).toBe("skipped");
    expect(screen.getByRole("heading", { name: "Certifications", level: 2 })).toBeInTheDocument();

    // Back walks over the skipped Skills step to the previous included one.
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Education", level: 2 })).toBeInTheDocument();

    await userEvent.click(nav().getByText("Skills"));
    expect(screen.getByRole("button", { name: "Save & Next" })).toBeEnabled();
  });

  it("Next and Skip jump over sections already turned off in the nav", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Photo"));
    await userEvent.click(nav().getByRole("switch", { name: "Skip Key achievements" }));
    await userEvent.click(nav().getByRole("switch", { name: "Skip Internships" }));

    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(useBuilderStore.getState().sectionStatus.photo).toBe("skipped");
    expect(screen.getByRole("heading", { name: "Experience", level: 2 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
  });

  it("walks basicInfo -> summary via the Next/Back footer buttons", async () => {
    render(<BuilderShell />);
    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));

    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Basic info" })).toBeInTheDocument();
  });

  it("fades the step in from the right on Next and from the left on Back", async () => {
    render(<BuilderShell />);
    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    expect(document.querySelector(".animate-step-in-from-right")).toBeNull();
    expect(document.querySelector(".animate-step-in-from-left")).toBeNull();

    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));

    expect(screen.getByRole("heading", { name: "Summary", level: 2 }).closest(".animate-step-in-from-right")).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Basic info" }).closest(".animate-step-in-from-left")).not.toBeNull();
    expect(document.querySelector(".animate-step-in-from-right")).toBeNull();
  });

  it("fades the step in from the right on Skip", async () => {
    render(<BuilderShell />);
    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Photo" }).closest(".animate-step-in-from-right")).not.toBeNull();
    expect(useBuilderStore.getState().sectionStatus.summary).toBe("skipped");
  });

  it("scrolls the form pane to the top when Next opens the next section", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));

    const main = container.querySelector("main")!;
    main.scrollTop = 480;
    expect(main.scrollTop).toBe(480);

    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
    expect(main.scrollTop).toBe(0);
  });

  it("Skip on the Photo step hides the photo and advances to Key achievements", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Photo"));
    act(() => useBuilderStore.getState().setPhoto("data:image/jpeg;base64,abc123"));

    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(useBuilderStore.getState().photo).toBe("data:image/jpeg;base64,abc123");
    expect(useBuilderStore.getState().sectionStatus.photo).toBe("skipped");
    expect(screen.getByRole("heading", { name: "Key achievements", level: 2 })).toBeInTheDocument();
  });

  it("walks Summary -> Photo -> Key achievements via Skip", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Photo" })).toBeInTheDocument();
    expect(screen.getByText("No photo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save & Next" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(useBuilderStore.getState().sectionStatus.photo).toBe("skipped");
    expect(screen.getByRole("heading", { name: "Key achievements", level: 2 })).toBeInTheDocument();
  });

  it("Skip on Additional advances to export", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Additional"));
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Preview & download" })).toBeInTheDocument();
  });

  it("renders the export step with the section nav and a desktop-only template rail (no preview aside)", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().setSkills(["TypeScript"]));
    await userEvent.click(nav().getByText("Download"));

    expect(screen.getByRole("heading", { name: "Preview & download" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const asides = container.querySelectorAll("aside");
    expect(asides).toHaveLength(2);
    expect(asides[1].className).toMatch(/(^| )hidden( |$)/);
    expect(asides[1].className).toContain("md:flex");
    expect(asides[1].className).toContain("no-print");
    expect(container.querySelector("main")!.className).toContain("print-unclip");
    expect(container.querySelector("main")!.className).toContain("overflow-y-auto");
    expect(container.querySelector(".animate-step-in-from-right, .animate-step-in-from-left")?.className).toContain(
      "print-unclip",
    );
    // Nested preview scroll is for the side column only — on this step the
    // main pane is the scroller, or the wheel over the resume goes nowhere.
    expect(container.querySelector("main")!.querySelector(".overflow-y-auto")).toBeNull();
  });

  it("switches templates from the export-step rail", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().setSkills(["TypeScript"]));
    await userEvent.click(nav().getByText("Download"));

    const rail = screen.getByRole("list", { name: "Templates" });
    const option = within(rail).getByRole("button", { name: "Use Harbor template" });
    await userEvent.click(option);
    expect(useBuilderStore.getState().templateId).toBe("harbor");
    expect(option).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the side-by-side preview to wide screens (phones and tablets use the sheet)", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const asides = container.querySelectorAll("aside");
    const previewAside = asides[asides.length - 1];
    expect(previewAside.className.split(/\s+/)).toContain("w-0");
    expect(previewAside.className.split(/\s+/)).not.toContain("hidden");
    expect(previewAside.className).toContain("lg:w-[min(650px,max(325px,42.75%))]");
    expect(previewAside.className).toContain("lg:overflow-hidden");
    expect(previewAside.className).toContain("min-h-0");
    expect(container.querySelector("main")!.className).not.toContain("hidden");
    expect(container.querySelector("main")!.className).toContain("overflow-y-auto");
  });

  it("sticks the mobile step progress to the top while the header scrolls with the form", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const scroller = container.querySelector("[data-builder-scroll]") as HTMLElement;
    expect(scroller.className).toContain("max-md:overflow-y-auto");
    const header = scroller.querySelector("header");
    const progress = scroller.querySelector("aside");
    expect(header).not.toBeNull();
    expect(progress!.className).toContain("sticky");
    expect(progress!.className).toContain("top-0");
    expect(progress!.parentElement!.className).toContain("max-md:overflow-visible");
    expect(progress!.compareDocumentPosition(header!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("caps the builder to the viewport so the preview column scrolls on its own", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain("h-[100dvh]");
    expect(shell.className).toContain("overflow-hidden");
    expect((shell.firstElementChild as HTMLElement).className).toContain("print-unclip");

    const previewAside = container.querySelectorAll("aside")[container.querySelectorAll("aside").length - 1];
    expect(previewAside.className).toContain("lg:overflow-hidden");
    expect(previewAside.querySelector(".overflow-y-auto")).not.toBeNull();
  });

  it("opens the mobile preview in a bottom sheet without leaving the current section", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const button = screen.getByRole("button", { name: "Preview resume" });
    expect(button.className).toContain("lg:hidden");
    expect(container.querySelector("main")!.contains(button)).toBe(true);

    const main = container.querySelector("main")!;
    main.scrollTop = 480;
    expect(main.scrollTop).toBe(480);

    await userEvent.click(button, { pointerEventsCheck: 0 });

    expect(screen.getByRole("dialog", { name: "Resume preview" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Preview & download" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Basic info", hidden: true })).toBeInTheDocument();
    expect(main.scrollTop).toBe(480);
    expect(screen.queryByRole("button", { name: "Preview resume" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Continue editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Resume preview" })).not.toBeInTheDocument());

    expect(screen.getByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    expect(main.scrollTop).toBe(480);
    expect(screen.getByRole("button", { name: "Preview resume" })).toBeInTheDocument();
  });

  it("returns to the same section after the preview sheet is closed", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Skills"));
    expect(screen.getByRole("heading", { name: "Skills", level: 2 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Preview resume" }), { pointerEventsCheck: 0 });
    expect(screen.getByRole("dialog", { name: "Resume preview" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Skills", level: 2, hidden: true })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close preview" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Resume preview" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Skills", level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Preview & download" })).not.toBeInTheDocument();
  });

  it("still drops the pinned preview button on the export step", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    await userEvent.click(nav().getByText("Download"));
    expect(screen.getByRole("heading", { name: "Preview & download" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview resume" })).not.toBeInTheDocument();
  });

  it("pins the step footer on phones so Next stays clear of the preview button", async () => {
    const { container } = render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });

    const next = screen.getByRole("button", { name: "Save & Next" });
    const footer = next.closest(".no-print");
    expect(footer?.className).toContain("fixed");
    expect(footer?.className).toContain("md:static");

    const preview = screen.getByRole("button", { name: "Preview resume" });
    expect(footer?.contains(preview)).toBe(true);
    expect(preview.className).toContain("lg:hidden");
    expect(container.querySelector("main")!.className).toContain("pb-[calc(11rem");
  });

  it("resets to an empty builder after 'Start new resume' is confirmed", async () => {
    saveResumeData(makeFullResumeData());
    render(<BuilderShell />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Start new resume" })).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "Start new resume" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear and start over" }));

    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    expect(useBuilderStore.getState().basicInfo.name).toBe("");
    expect(localStorage.getItem("resumeData")).toBeNull();
  });

  it("shows a disabled Clear button on an empty step, next to Back", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();

    act(() => useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }));
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("clears only the current section after confirmation, leaving other sections alone", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" });
      useBuilderStore.getState().setSkills(["TypeScript", "Go"]);
      useBuilderStore.getState().setSummary("Backend engineer.");
    });
    await userEvent.click(within(screen.getByRole("navigation", { name: "Resume sections" })).getByText("Skills"));

    expect(screen.getByRole("button", { name: "Clear" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("dialog", { name: "Clear Skills?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear section" }));

    expect(useBuilderStore.getState().sections.skills).toBeUndefined();
    expect(useBuilderStore.getState().sectionStatus.skills).toBe("not_started");
    expect(useBuilderStore.getState().sections.summary).toBe("Backend engineer.");
    expect(useBuilderStore.getState().basicInfo.name).toBe("Jamie");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("cancelling the Clear confirmation leaves the section intact", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().setSkills(["TypeScript"]));
    await userEvent.click(within(screen.getByRole("navigation", { name: "Resume sections" })).getByText("Skills"));

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(useBuilderStore.getState().sections.skills).toEqual(["TypeScript"]);
  });

  it("toasts when a saved copy is present but unreadable", async () => {
    localStorage.setItem("resumeData", "{not valid json");
    render(<BuilderShell />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't restore the saved resume/);
  });

  it("selects a gallery template from ?template= after hydrating", async () => {
    window.history.replaceState({}, "", "/builder?template=ember");
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    expect(useBuilderStore.getState().templateId).toBe("ember");
  });

  it("lets a gallery pick override the template on a saved resume", async () => {
    saveResumeData(makeFullResumeData({ templateId: "atlas" }));
    window.history.replaceState({}, "", "/builder?template=twin");
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    expect(useBuilderStore.getState().templateId).toBe("twin");
    expect(useBuilderStore.getState().basicInfo.name).toBe("Alexandra Montgomery-Whitfield");
  });

  it("ignores an unknown ?template=", async () => {
    window.history.replaceState({}, "", "/builder?template=not-a-theme");
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    expect(useBuilderStore.getState().templateId).toBe("atlas");
  });

  it("writes a draft on Basic info Next without asking to save", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() =>
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie");
    expect(useBuilderStore.getState().hasSavedCopy).toBe(true);
  });

  it("updates the saved draft on later Next clicks", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() =>
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    act(() => useBuilderStore.getState().setSummary("Backend engineer."));
    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));

    expect(JSON.parse(localStorage.getItem("resumeData")!).sections.summary).toBe("Backend engineer.");
    expect(screen.getByRole("heading", { name: "Photo" })).toBeInTheDocument();
  });

  it("toasts when Next cannot write to this device, then still advances", async () => {
    const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() =>
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Save & Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Storage may be full/);
    expect(screen.getByRole("heading", { name: "Summary", level: 2 })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("warns on download when required basic info is missing, and a link opens the field", async () => {
    (window.print as jest.Mock).mockClear();
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => useBuilderStore.getState().setSkills(["TypeScript"]));
    await userEvent.click(nav().getByText("Download"));
    await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    const dialog = screen.getByRole("dialog", { name: "Check these before you download" });
    for (const text of ["Full name is missing.", "Email is missing.", "Location is missing."]) {
      expect(within(dialog).getByRole("button", { name: text })).toBeInTheDocument();
    }
    expect(within(dialog).getByRole("button", { name: "Download anyway" })).toBeInTheDocument();
    expect(window.print).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Email is missing." }));
    expect(await screen.findByRole("heading", { name: "Basic info" })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Email/)));
    // The field shows its error straight away, without being left first.
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
  });

  it("saves a copy on download without asking, even if Next was skipped", async () => {
    (window.print as jest.Mock).mockClear();
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    Object.assign(URL, { createObjectURL: jest.fn(() => "blob:resume"), revokeObjectURL: jest.fn() });
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() =>
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie", email: "jamie@example.com", location: "Austin, TX" }),
    );
    await userEvent.click(nav().getByText("Download"));
    await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie");
    expect(useBuilderStore.getState().hasSavedCopy).toBe(true);
    // Downloads straight from the PDF engine — no print dialog.
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(window.print).not.toHaveBeenCalled();
    click.mockRestore();
  });
});

describe("BuilderShell autosave", () => {
  const saved = () => JSON.parse(localStorage.getItem("resumeData") ?? "null");

  it("saves the draft while typing, without Save & Next", async () => {
    render(<BuilderShell />);
    await userEvent.type(await screen.findByLabelText("Full name"), "Jamie Rivera");
    await waitFor(() => expect(saved()?.basicInfo.name).toBe("Jamie Rivera"), { timeout: 3000 });
  });

  it("saves unfinished input at once when switching sections", async () => {
    render(<BuilderShell />);
    await userEvent.type(await screen.findByLabelText("Email"), "jamie@");
    await userEvent.click(nav().getByText("Skills"));
    expect(saved()?.basicInfo.email).toBe("jamie@");
  });

  it("saves when the page is left", async () => {
    render(<BuilderShell />);
    await userEvent.type(await screen.findByLabelText("Full name"), "Left");
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(saved()?.basicInfo.name).toBe("Left");
  });

  it("doesn't overwrite the saved draft with the empty form it starts from", async () => {
    saveResumeData(makeFullResumeData());
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(saved().basicInfo.name).toBe("Alexandra Montgomery-Whitfield");
  });
});

describe("BuilderShell headings", () => {
  it("has exactly one h1, above the step's h2", async () => {
    render(<BuilderShell />);
    await screen.findByRole("heading", { name: "Basic info" });
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("Build your resume");
    expect(screen.getByRole("heading", { name: "Basic info" }).tagName).toBe("H2");
    await userEvent.click(nav().getByText("Download"));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
