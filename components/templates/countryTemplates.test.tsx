import { render } from "@testing-library/react";
import { ResumePdfDocument } from "@/components/pdf/ResumePdfDocument";
import { SECTION_ORDER } from "@/lib/persona";
import { makeFullResumeData } from "@/test-utils/fixtures";
import { COUNTRY_REGIONS, COUNTRY_TEMPLATES, regionForTemplate } from "./shared/countryTemplates";
import { TEMPLATES, isTemplateId, requestedTemplateId } from "./shared/theme";
import { TEMPLATE_COMPONENTS } from "./registry";

jest.mock("@react-pdf/renderer", () => jest.requireActual<typeof import("../../test-utils/reactPdfMock")>("../../test-utils/reactPdfMock").reactPdfMock());

const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const LONG_NAME = "Maximiliana Alessandra Wolkenstein-Oberhausen von Liechtenberg";

describe("COUNTRY_TEMPLATES", () => {
  it("adds the 22 templates, each a known, unique id", () => {
    expect(COUNTRY_TEMPLATES).toHaveLength(22);
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(75);
    for (const t of COUNTRY_TEMPLATES) expect(isTemplateId(t.id)).toBe(true);
  });

  it("opens from a gallery link", () => {
    expect(requestedTemplateId("?template=ipe")).toBe("ipe");
    expect(requestedTemplateId("?template=oasis")).toBe("oasis");
  });
});

describe("COUNTRY_REGIONS", () => {
  it("lists every country template in exactly one region", () => {
    const listed = COUNTRY_REGIONS.flatMap((r) => r.templateIds);
    expect([...listed].sort()).toEqual(COUNTRY_TEMPLATES.map((t) => t.id).sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("gives each region a unique id and anchor slug", () => {
    expect(new Set(COUNTRY_REGIONS.map((r) => r.id)).size).toBe(COUNTRY_REGIONS.length);
    expect(new Set(COUNTRY_REGIONS.map((r) => r.slug)).size).toBe(COUNTRY_REGIONS.length);
    for (const r of COUNTRY_REGIONS) expect(r.slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it.each(COUNTRY_REGIONS.map((r) => [r.label, r] as const))("%s: suggests an order with every section once", (_label, region) => {
    expect([...region.sectionOrder].sort()).toEqual([...SECTION_ORDER].sort());
    expect(region.tips.length).toBeGreaterThan(0);
    expect(region.pageLength).not.toBe("");
  });

  it("leads with the sections each region puts first", () => {
    const lead = (id: string, n: number) => COUNTRY_REGIONS.find((r) => r.id === id)!.sectionOrder.slice(0, n);
    expect(lead("us-ca", 3)).toEqual(["experience", "keyAchievements", "projects"]);
    expect(lead("dach", 3)).toEqual(["experience", "education", "certifications"]);
    expect(lead("in", 2)).toEqual(["skills", "experience"]);
  });

  it("finds a template's region, and none for the original catalog", () => {
    expect(regionForTemplate("ipe")?.label).toBe("Brazil");
    expect(regionForTemplate("dhow")?.id).toBe("me");
    expect(regionForTemplate("atlas")).toBeNull();
  });
});

describe.each(COUNTRY_TEMPLATES.map((t) => [t.id] as const))("%s", (id) => {
  const data = makeFullResumeData({
    templateId: id,
    photo: PHOTO,
    basicInfo: { name: LONG_NAME } as never,
    sections: {
      additional: {
        heading: "Consent",
        items: [{ title: "RODO clause", bullets: ["I consent to the processing of my personal data."] }],
      },
    },
    sectionStatus: { additional: "complete", photo: "complete" },
  });

  it("draws the photo, personal details, additional and a long name — preview", () => {
    const Template = TEMPLATE_COMPONENTS[id];
    const { container } = render(<Template data={data} />);
    const text = container.textContent ?? "";
    expect(container.querySelector(`img[src="${PHOTO}"]`)).not.toBeNull();
    expect(text).toContain(LONG_NAME);
    expect(text).toContain("Nationality: Indian");
    expect(text).toContain("Consent");
    expect(text).toContain("I consent to the processing of my personal data.");
  });

  it("draws the same in the PDF", () => {
    const { container } = render(<ResumePdfDocument data={data} />);
    // A name with a long word is laid out in pieces joined by no-break
    // spaces (see WrapText); the PDF's text layer reads them as spaces.
    const text = (container.textContent ?? "").replace(/\u00A0/g, " ");
    expect(text).toContain(LONG_NAME);
    expect(text).toContain("Nationality: Indian");
    expect(text).toContain("I consent to the processing of my personal data.");
  });

  it("leaves the photo off when Photo is skipped", () => {
    const Template = TEMPLATE_COMPONENTS[id];
    const { container } = render(<Template data={{ ...data, sectionStatus: { ...data.sectionStatus, photo: "skipped" } }} />);
    expect(container.querySelector(`img[src="${PHOTO}"]`)).toBeNull();
  });
});
