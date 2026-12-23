import { render } from "@testing-library/react";
import { resumeSectionTitle } from "@/lib/persona";
import { makeFullResumeData } from "@/test-utils/fixtures";
import { pdfStyle } from "@/test-utils/reactPdfMock";
import { BULLET_KEEP_PT, ENTRY_BULLETS_KEEP_PT, ResumePdfDocument, TITLE_BULLETS_KEEP_PT } from "./ResumePdfDocument";

/** One line of bullet text: 12px at 1.375, in pt. */
const LINE_PT = 12 * 0.75 * 1.375;

jest.mock("@react-pdf/renderer", () => jest.requireActual<typeof import("../../test-utils/reactPdfMock")>("../../test-utils/reactPdfMock").reactPdfMock());

/**
 * Twin (and the rest of the two-column family) left blank space above page
 * breaks: every bullet was one unbreakable block, and in the 68% column a
 * long bullet runs to five or six lines, so one that missed the foot of the
 * page jumped whole to the next and left its height empty behind it.
 *
 * The real pagination is checked by rendering PDFs (e2e/pdf-gaps.spec.ts);
 * these pin the structure react-pdf's break rules depend on.
 */

const LONG_BULLET = "Rebuilt the onboarding flow end to end ".repeat(8).trim();

function renderTwin() {
  const base = makeFullResumeData({ templateId: "twin" });
  const data = makeFullResumeData({
    templateId: "twin",
    sections: {
      experience: [{ ...base.sections.experience![0], bullets: [LONG_BULLET, "Short one"] }],
    },
  });
  return { data, ...render(<ResumePdfDocument data={data} />) };
}

function textEl(container: HTMLElement, value: string): HTMLElement {
  const el = Array.from(container.querySelectorAll<HTMLElement>('[data-pdf="Text"]')).find((t) => t.textContent === value);
  if (!el) throw new Error(`No Text "${value}"`);
  return el;
}

/** A section heading's keep unit: the unbreakable block that carries its
 * minPresenceAhead (the heading mark inside keeps its own older value). */
function headingUnit(el: Element): Element {
  const unit = el.closest('[data-wrap="false"][data-min-presence]');
  if (!unit) throw new Error("heading has no keep unit");
  return unit;
}

/** A zero-size View with nothing in it: what lets the next sibling break. */
function isAnchor(el: Element | null): boolean {
  if (!el || el.getAttribute("data-pdf") !== "View" || el.childElementCount > 0) return false;
  const style = pdfStyle(el);
  return style.width === 0 && style.height === 0;
}

describe("Twin page breaks", () => {
  it("lets a long bullet break between its lines instead of moving whole", () => {
    const { container } = renderTwin();
    const bullet = textEl(container, LONG_BULLET);
    // Nothing around the bullet holds it in one piece.
    expect(bullet.closest('[data-wrap="false"]')).toBeNull();
  });

  it("keeps the bullet's mark with its first lines, and its text indented on the next page", () => {
    const { container } = renderTwin();
    const bullet = textEl(container, LONG_BULLET);
    const [anchor, mark, text] = Array.from(bullet.parentElement!.children);
    expect(text).toBe(bullet);
    // The mark's column can't split and claims the first lines' height, so
    // with less room than that the mark — and the bullet — moves on...
    expect(mark.getAttribute("data-wrap")).toBe("false");
    const markStyle = pdfStyle(mark);
    expect(markStyle.height).toBe(BULLET_KEEP_PT);
    // Three lines — orphans (2) + widows (2) - 1: a bullet of three lines or
    // fewer moves whole, a longer one splits with two or more lines on each
    // page, and there is always room for a legal split when the mark stays.
    expect(BULLET_KEEP_PT).toBeGreaterThanOrEqual(3 * LINE_PT);
    expect(BULLET_KEEP_PT).toBeLessThan(4 * LINE_PT);
    // ...but hands the height back, so the row is only as tall as its text.
    expect((markStyle.height as number) + (markStyle.marginBottom as number)).toBeLessThan(12);
    expect(mark.querySelector('[data-pdf="Canvas"]')).not.toBeNull();
    // The indent is the text's own, so lines carried to the next page (where
    // the mark doesn't follow) stay aligned.
    expect(pdfStyle(text).marginLeft).toBeGreaterThan(0);
    expect(markStyle.marginRight).toBe(-(markStyle.width as number));
    // Something precedes the mark, or react-pdf keeps the whole row on the
    // page when the mark breaks — and it runs off the bottom.
    expect(isAnchor(anchor)).toBe(true);
  });

  it("keeps headings and role titles with what follows them", () => {
    const { container, data } = renderTwin();
    const experience = textEl(container, resumeSectionTitle("experience", data));
    const heading = headingUnit(experience);
    // react-pdf ignores minPresenceAhead on a first child; the anchor makes
    // the heading a later one, so it moves on rather than ending a page.
    expect(isAnchor(heading.previousElementSibling)).toBe(true);
    // It keeps room for the role title and that role's first kept lines.
    expect(Number(heading.getAttribute("data-min-presence"))).toBeGreaterThanOrEqual(ENTRY_BULLETS_KEEP_PT + 13 * 0.75 * 1.5);

    const roleTitle = Array.from(container.querySelectorAll('[data-pdf="Text"]')).find((t) =>
      t.textContent?.startsWith(data.sections.experience![0].role),
    )!;
    const role = roleTitle.closest("[data-min-presence]")!;
    expect(role.getAttribute("data-wrap")).toBe("false");
    expect(isAnchor(role.previousElementSibling)).toBe(true);
    // A role crossing the break starts with its title and its first lines...
    expect(Number(role.getAttribute("data-min-presence"))).toBe(ENTRY_BULLETS_KEEP_PT);
    // ...enough that its first bullet's own keep is met whenever the title stays.
    expect(ENTRY_BULLETS_KEEP_PT).toBeGreaterThanOrEqual(BULLET_KEEP_PT + 4 * 0.75);
    expect(TITLE_BULLETS_KEEP_PT).toBe(BULLET_KEEP_PT);

    const project = textEl(container, data.sections.projects![0].name).closest("[data-min-presence]")!;
    expect(isAnchor(project.previousElementSibling)).toBe(true);
    expect(Number(project.getAttribute("data-min-presence"))).toBeGreaterThanOrEqual(3 * LINE_PT);
  });

  it("asks nothing of the space under a role with no bullets", () => {
    const base = makeFullResumeData({ templateId: "twin" });
    const role = { ...base.sections.experience![0], role: "Bulletless Role", bullets: ["", ""] };
    const data = makeFullResumeData({ templateId: "twin", sections: { experience: [role] } });
    const { container } = render(<ResumePdfDocument data={data} />);
    const title = Array.from(container.querySelectorAll('[data-pdf="Text"]')).find((t) =>
      t.textContent?.startsWith("Bulletless Role"),
    )!;
    const header = title.closest("[data-min-presence]")!;
    // The default keep, not two lines of bullets that aren't there.
    expect(Number(header.getAttribute("data-min-presence"))).toBe(18 * 0.75);
    // Empty bullets draw no rows (and no stray marks).
    expect(header.parentElement!.querySelectorAll('[data-pdf="Canvas"]')).toHaveLength(0);
  });

  it("treats a one-line sub-heading bullet like any other splittable row", () => {
    const base = makeFullResumeData({ templateId: "twin" });
    const data = makeFullResumeData({
      templateId: "twin",
      sections: { experience: [{ ...base.sections.experience![0], bullets: ["Customer Portal", LONG_BULLET] }] },
    });
    const { container } = render(<ResumePdfDocument data={data} />);
    const sub = textEl(container, "Customer Portal");
    expect(sub.closest('[data-wrap="false"]')).toBeNull();
    expect(isAnchor(sub.parentElement!.firstElementChild)).toBe(true);
  });

  it("keeps key achievements' heading with two lines and lets its bullets split", () => {
    const data = makeFullResumeData({ templateId: "twin", sections: { keyAchievements: [LONG_BULLET] } });
    const { container } = render(<ResumePdfDocument data={data} />);
    const heading = headingUnit(textEl(container, resumeSectionTitle("keyAchievements", data)));
    expect(Number(heading.getAttribute("data-min-presence"))).toBe(TITLE_BULLETS_KEEP_PT);
    expect(isAnchor(heading.previousElementSibling)).toBe(true);
    expect(textEl(container, LONG_BULLET).closest('[data-wrap="false"]')).toBeNull();
  });

  it("keeps whole education entries, and the heading in one block with the first", () => {
    const { container, data } = renderTwin();
    const institution = textEl(container, data.sections.education![0].institution);
    expect(institution.closest('[data-wrap="false"]')).not.toBeNull();
    const title = textEl(container, resumeSectionTitle("education", data));
    // Heading and first entry move together, so the heading can't end a page.
    let block: Element | null = institution.closest('[data-wrap="false"]');
    while (block && !block.contains(title)) block = block.parentElement!.closest('[data-wrap="false"]');
    expect(block).not.toBeNull();
    expect(isAnchor(block!.previousElementSibling)).toBe(true);
  });

  it.each(["meridian", "prism", "linen"])("gives %s, which shares Twin's page layout, the same breaks", (id) => {
    const base = makeFullResumeData({ templateId: id });
    const data = makeFullResumeData({
      templateId: id,
      sections: { experience: [{ ...base.sections.experience![0], bullets: [LONG_BULLET] }] },
    });
    const { container } = render(<ResumePdfDocument data={data} />);
    expect(textEl(container, LONG_BULLET).closest('[data-wrap="false"]')).toBeNull();
  });

  it("gives the single-column templates the same splittable bullets and kept titles", () => {
    const base = makeFullResumeData({ templateId: "atlas" });
    const data = makeFullResumeData({
      templateId: "atlas",
      sections: { experience: [{ ...base.sections.experience![0], bullets: [LONG_BULLET] }] },
    });
    const { container } = render(<ResumePdfDocument data={data} />);
    expect(textEl(container, LONG_BULLET).closest('[data-wrap="false"]')).toBeNull();
    const heading = headingUnit(textEl(container, resumeSectionTitle("experience", data)));
    expect(isAnchor(heading.previousElementSibling)).toBe(true);
  });
});
