import { render } from "@testing-library/react";
import { ResumePdfDocument } from "@/components/pdf/ResumePdfDocument";
import { makeFullResumeData } from "@/test-utils/fixtures";
import { TEMPLATE_COMPONENTS, TEMPLATE_LIST } from "./registry";

jest.mock("@react-pdf/renderer", () => jest.requireActual<typeof import("../../test-utils/reactPdfMock")>("../../test-utils/reactPdfMock").reactPdfMock());

/** Visa status and notice period are optional Personal details: printed in
 * every layout when filled, absent when not. */
function data(id: string, details: Record<string, string>) {
  return makeFullResumeData({
    templateId: id,
    sections: { personalDetails: details },
    sectionStatus: { personalDetails: "complete" },
  });
}

const FILLED = { nationality: "Indian", visaStatus: "Employment visa, transferable", noticePeriod: "30 days" };

describe.each(TEMPLATE_LIST.map((t) => [t.id] as const))("%s", (id) => {
  it("prints visa status and notice period in the preview and the PDF", () => {
    const Template = TEMPLATE_COMPONENTS[id];
    for (const container of [
      render(<Template data={data(id, FILLED)} />).container,
      render(<ResumePdfDocument data={data(id, FILLED)} />).container,
    ]) {
      const text = container.textContent ?? "";
      expect(text).toContain("Visa status: Employment visa, transferable");
      expect(text).toContain("Notice period: 30 days");
    }
  });

  it("leaves them out when empty", () => {
    const Template = TEMPLATE_COMPONENTS[id];
    const only = { nationality: "Indian", visaStatus: "  ", noticePeriod: "" };
    for (const container of [
      render(<Template data={data(id, only)} />).container,
      render(<ResumePdfDocument data={data(id, only)} />).container,
    ]) {
      const text = container.textContent ?? "";
      expect(text).toContain("Nationality: Indian");
      expect(text).not.toContain("Visa status");
      expect(text).not.toContain("Notice period");
    }
  });
});
