import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useBuilderStore } from "@/lib/store";
import { useFieldAttention } from "@/lib/fieldAttention";
import { useToastStore } from "@/lib/toast";
import { ToastHost } from "@/components/ui/Toast";
import type { ResumeData } from "@/lib/types";
import { ExportSection, pdfFileName, slugifyName, templateFileSuffix } from "./ExportSection";

const renderedPdf = async (): Promise<Blob> => new Blob(["%PDF-engine"], { type: "application/pdf" });
const mockRenderResumePdf = jest.fn<Promise<Blob>, [ResumeData]>(renderedPdf);
jest.mock("../../pdf/renderResumePdf", () => ({
  renderResumePdf: (data: ResumeData) => mockRenderResumePdf(data),
}));
// The canvas preview has its own tests; here it only needs to show that the
// export step renders it and what state the PDF is in.
jest.mock("../PdfEnginePreview", () => ({
  PdfEnginePreview: ({ pdf }: { pdf: { status: string } }) => <div data-testid="pdf-engine-preview">{pdf.status}</div>,
}));

const createObjectURL = jest.fn(() => "blob:resume");
const revokeObjectURL = jest.fn();
/** Every download the export step starts, as the temporary link it clicked. */
let saved: { href: string; download: string }[] = [];

beforeEach(() => {
  mockRenderResumePdf.mockReset().mockImplementation(renderedPdf);
  saved = [];
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ href: this.href, download: this.download });
  });
  localStorage.clear();
  (window.print as jest.Mock).mockClear();
  act(() => {
    useBuilderStore.getState().resetStore();
    useToastStore.getState().clear();
  });
});

afterEach(() => jest.restoreAllMocks());

const COMPLETE_BASIC = {
  name: "Jamie Rivera",
  email: "jamie@example.com",
  location: "Austin, TX",
};

function fillCompleteBasicInfo() {
  act(() => {
    useBuilderStore.getState().updateBasicInfo(COMPLETE_BASIC);
  });
}

function renderExport() {
  return render(
    <>
      <ExportSection />
      <ToastHost />
    </>,
  );
}

async function clickDownload() {
  await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));
}

describe("ExportSection", () => {
  it("hides download until at least one field is filled", () => {
    renderExport();
    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("File name")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("enables download once a basic-info field is filled", () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie Rivera" });
    });
    renderExport();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(screen.getByLabelText("File name")).toBeInTheDocument();
  });

  it("enables download once any content-section field is filled", () => {
    act(() => {
      useBuilderStore.getState().setSkills(["TypeScript"]);
    });
    renderExport();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("hides download again if every field is cleared", () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie Rivera" });
      useBuilderStore.getState().setSkills(["TypeScript"]);
    });
    renderExport();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();

    act(() => {
      useBuilderStore.getState().clearBasicInfo();
      useBuilderStore.getState().setSkills([]);
    });

    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
  });

  it("never shows a save prompt on the export step", () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie Rivera" });
      useBuilderStore.getState().setSkills(["TypeScript"]);
    });
    renderExport();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns about missing required fields before downloading, and downloads only when asked", async () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie Rivera" });
    });
    renderExport();
    await clickDownload();

    const dialog = screen.getByRole("dialog", { name: "Check these before you download" });
    expect(within(dialog).getByRole("button", { name: "Email is missing." })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Location is missing." })).toBeInTheDocument();
    expect(saved).toHaveLength(0);

    await userEvent.click(within(dialog).getByRole("button", { name: "Download anyway" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it("names an invalid field, and Cancel downloads nothing", async () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({
        name: "Jamie Rivera",
        email: "not-an-email",
        location: "Austin, TX",
      });
    });
    renderExport();
    await clickDownload();

    const dialog = screen.getByRole("dialog", { name: "Check these before you download" });
    expect(within(dialog).getByRole("button", { name: /^Email: / })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(saved).toHaveLength(0);
  });

  it("sends the user to the field from the warning", async () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Jamie Rivera", location: "Austin, TX" });
    });
    renderExport();
    await clickDownload();
    await userEvent.click(screen.getByRole("button", { name: "Email is missing." }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useFieldAttention.getState().target).toMatchObject({ step: "basicInfo", fieldId: "email" });
    expect(useFieldAttention.getState().revealed).toBe(true);
    expect(saved).toHaveLength(0);
  });

  it("downloads the PDF directly — no print dialog — for every template family", async () => {
    fillCompleteBasicInfo();
    renderExport();
    for (const [id, name] of [["atlas", "atlas"], ["ember", "ember"], ["twin", "twin"], ["dossier", "dossier"]]) {
      act(() => useBuilderStore.getState().setTemplateId(id));
      await clickDownload();
      // Each template gets its own file name, so the browser doesn't number them.
      await waitFor(() => expect(saved.at(-1)?.download).toBe(`jamie_rivera_${name}.pdf`));
      expect(mockRenderResumePdf).toHaveBeenLastCalledWith(expect.objectContaining({ templateId: id }));
    }
    expect(saved).toHaveLength(4);
    expect(window.print).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("saves the PDF the preview shows, rather than rendering a second one", async () => {
    fillCompleteBasicInfo();
    renderExport();
    await waitFor(() => expect(screen.getByTestId("pdf-engine-preview")).toHaveTextContent("ready"));
    expect(screen.getByText(/page breaks match the download exactly/)).toBeInTheDocument();

    await clickDownload();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(mockRenderResumePdf).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:resume"));
  });

  it("saves a copy of the resume on download without asking", async () => {
    fillCompleteBasicInfo();
    renderExport();
    await clickDownload();

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie Rivera");
    expect(useBuilderStore.getState().hasSavedCopy).toBe(true);
  });

  it("keeps the existing saved copy up to date when downloading", async () => {
    localStorage.setItem("resumeData", JSON.stringify({ basicInfo: { name: "Stale" } }));
    act(() => {
      useBuilderStore.getState().updateBasicInfo(COMPLETE_BASIC);
      useBuilderStore.getState().setSkills(["TypeScript"]);
      useBuilderStore.getState().setHasSavedCopy(true);
    });
    renderExport();
    await clickDownload();

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Jamie Rivera");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("toasts when saving the resume to this device fails, then still downloads", async () => {
    fillCompleteBasicInfo();
    renderExport();
    const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    await clickDownload();
    expect(screen.getByRole("alert")).toHaveTextContent(/Storage may be full/);
    await waitFor(() => expect(saved).toHaveLength(1));
    spy.mockRestore();
  });

  it("toasts instead of saving when the PDF can't be built", async () => {
    mockRenderResumePdf.mockRejectedValue(new Error("font failed"));
    fillCompleteBasicInfo();
    renderExport();
    await clickDownload();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Couldn't build the PDF. Try again."));
    expect(saved).toHaveLength(0);
  });

  it("does not offer a Word download", () => {
    renderExport();
    expect(screen.queryByRole("button", { name: /Word/i })).not.toBeInTheDocument();
    expect(screen.queryByText(".docx")).not.toBeInTheDocument();
  });

  describe("editable file name", () => {
    beforeEach(() => {
      fillCompleteBasicInfo();
    });

    it("defaults to a slug of the resume's name", () => {
      renderExport();
      expect(screen.getByLabelText("File name")).toHaveValue("jamie_rivera");
    });

    it("lets the user type freely (no slugifying mid-keystroke) and slugifies on blur", async () => {
      renderExport();
      const input = screen.getByLabelText("File name");
      await userEvent.clear(input);
      await userEvent.type(input, "Senior Engineer Resume 2026");
      expect(input).toHaveValue("Senior Engineer Resume 2026");

      await userEvent.tab();
      expect(input).toHaveValue("senior_engineer_resume_2026");
    });

    it("saves the file under the edited name", async () => {
      renderExport();
      const input = screen.getByLabelText("File name");
      await userEvent.clear(input);
      await userEvent.type(input, "my resume");
      await clickDownload();
      await waitFor(() => expect(saved.at(-1)?.download).toBe("my_resume_atlas.pdf"));
    });

    it("keeps the edited name even if the resume's own name field changes afterward", async () => {
      renderExport();
      const input = screen.getByLabelText("File name");
      await userEvent.clear(input);
      await userEvent.type(input, "sticky name");
      await userEvent.tab();

      act(() => {
        useBuilderStore.getState().updateBasicInfo({ name: "A Totally Different Name" });
      });

      expect(screen.getByLabelText("File name")).toHaveValue("sticky_name");
    });

    it("falls back to 'resume' if cleared entirely", async () => {
      renderExport();
      const input = screen.getByLabelText("File name");
      await userEvent.clear(input);
      await userEvent.tab();
      expect(input).toHaveValue("resume");
    });
  });

  it("offers a matching cover letter once there's something to download, saving the resume on the way", async () => {
    act(() => {
      useBuilderStore.getState().updateBasicInfo({ name: "Ada Lovelace", email: "ada@example.com", location: "London" });
    });
    render(<ExportSection />);
    const link = screen.getByRole("link", { name: /Write a matching cover letter/ });
    expect(link).toHaveAttribute("href", "/cover-letter/builder");
    link.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(link);
    expect(JSON.parse(localStorage.getItem("resumeData")!).basicInfo.name).toBe("Ada Lovelace");
  });

  it("slugifies file names, with a fallback for an empty one", () => {
    expect(slugifyName("  Ada  Lovelace! ")).toBe("ada_lovelace");
    expect(slugifyName("!!!")).toBe("resume");
    expect(slugifyName("", "cover_letter")).toBe("cover_letter");
  });

  it("turns accented letters into plain ones instead of dropping them", () => {
    expect(slugifyName("José")).toBe("jose");
    expect(slugifyName("José Álvarez-Núñez")).toBe("jose_alvarez_nunez");
    expect(slugifyName("Zoë Ångström")).toBe("zoe_angstrom");
    expect(slugifyName("François Çelik")).toBe("francois_celik");
    expect(slugifyName("Jürgen Weiß")).toBe("jurgen_weiss");
    expect(slugifyName("Søren Łukasz")).toBe("soren_lukasz");
    // Composed and decomposed é give the same name.
    expect(slugifyName("Jose\u0301")).toBe("jose");
    expect(pdfFileName("José", "atlas")).toBe("jose_atlas.pdf");
  });

  it("uses resume when no letters or digits are left", () => {
    expect(slugifyName("王小明")).toBe("resume");
    expect(slugifyName("  ·  ")).toBe("resume");
    expect(pdfFileName("王小明", "atlas")).toBe("resume_atlas.pdf");
  });

  it("adds the template's name to the file name, once", () => {
    expect(pdfFileName("Jane Doe", "atlas")).toBe("jane_doe_atlas.pdf");
    expect(pdfFileName("Jane Doe", "ember")).toBe("jane_doe_ember.pdf");
    expect(pdfFileName("", "atlas")).toBe("resume_atlas.pdf");
    expect(pdfFileName("", "atlas", "cover_letter")).toBe("cover_letter_atlas.pdf");
    // Not doubled when the typed name already ends with it.
    expect(pdfFileName("jane_doe_atlas", "atlas")).toBe("jane_doe_atlas.pdf");
    expect(pdfFileName("atlas", "atlas")).toBe("atlas.pdf");
    // Unknown ids fall back to the default template, like the renderer.
    expect(pdfFileName("Jane", "no-such-template")).toBe("jane_atlas.pdf");
    expect(templateFileSuffix("Jane", "ember")).toBe("_ember.pdf");
  });

  it("shows the template ending beside the file name field", () => {
    fillCompleteBasicInfo();
    act(() => useBuilderStore.getState().setTemplateId("ember"));
    renderExport();
    expect(screen.getByText("_ember.pdf")).toBeInTheDocument();
  });
});
