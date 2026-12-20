import { render, screen } from "@testing-library/react";
import { ResumeImportResult } from "./ResumeImport";
import type { ImportedResume } from "@/lib/resumeImport/normalize";

const BASE: ImportedResume = {
  basicInfo: { name: "Ada", email: "", phone: "", location: "", links: {} },
  sections: {},
  filled: ["basicInfo", "experience"],
};

function show(result: ImportedResume) {
  render(<ResumeImportResult result={result} fileName="cv.pdf" onDismiss={() => {}} onAgain={() => {}} />);
}

describe("import summary: reworded points", () => {
  it("says nothing about wording when every point matched the file", () => {
    show(BASE);
    expect(document.querySelector("[data-import-reworded]")).toBeNull();
  });

  it("names the section whose points the AI reworded", () => {
    show({ ...BASE, reworded: ["experience"] });
    expect(screen.getByText(/some points may be\s+worded differently from your file/)).toHaveTextContent(/^Check Experience:/);
  });

  it("names several sections together", () => {
    show({ ...BASE, filled: [...BASE.filled, "internships"], reworded: ["experience", "internships"] });
    expect(document.querySelector("[data-import-reworded]")!.textContent).toMatch(/^Check Experience and Internships:/);
  });
});
