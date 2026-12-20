import { render } from "@testing-library/react";
import type { LetterContent } from "@/lib/coverLetter";
import { makeFullResumeData } from "@/test-utils/fixtures";
import { ResumePdfDocument } from "./ResumePdfDocument";
import { INLINE_LIST_SEPARATOR, pdfText, withPdfText } from "./pdfText";

jest.mock("@react-pdf/renderer", () => jest.requireActual<typeof import("../../test-utils/reactPdfMock")>("../../test-utils/reactPdfMock").reactPdfMock());

/**
 * Words broke mid-word in the PDF ("T / ypeScript", "b / illing",
 * "C / ommitlint", "Claude C / ode") when the text carried an invisible
 * zero-width character inside the word: the PDF fonts have no glyph for it,
 * react-pdf switches to a fallback font there, and the run boundary that
 * creates inside the word is a legal line break. Rendering real PDFs (see the
 * scratch checks in the report) showed every template doing it; the fix
 * strips those characters before layout.
 */

const ZERO_WIDTH = ["\u200B", "\u200C", "\u200D", "\u2060", "\uFEFF", "\u00AD", "\u034F", "\uFE0F", "\u200E", "\u2062"];
const WORDS = ["TypeScript", "billing", "Commitlint", "Claude Code"];
/** The QA words with a zero-width character after the first letter. */
const poisoned = (word: string, zw: string) => word.replace(/\b(\w)/g, `$1${zw}`);

describe("pdfText", () => {
  it.each(ZERO_WIDTH.map((zw) => [zw.codePointAt(0)!.toString(16), zw]))("removes U+%s", (_, zw) => {
    for (const word of WORDS) expect(pdfText(poisoned(word, zw))).toBe(word);
  });

  it("keeps every visible character, including no-break spaces and hyphens", () => {
    const text = "Non\u2011breaking\u00A0space, en–dash, react-native-device-info, Agile/Scrum, café, 日本, (a11y)";
    expect(pdfText(text)).toBe(text);
  });

  /* QA round 4: "ma / nagement", "de / vice-info", "Cod / ePush" — breaks at
   * arbitrary points, from any character the PDF fonts can't draw sitting
   * inside the word. */
  it.each([
    ["soft hyphen", "\u00AD"],
    ["combining grapheme joiner", "\u034F"],
    ["variation selector", "\uFE0F"],
    ["Mongolian vowel separator", "\u180E"],
    ["Arabic letter mark", "\u061C"],
    ["left-to-right mark", "\u200E"],
    ["right-to-left mark", "\u200F"],
    ["LTR embedding", "\u202A"],
    ["pop directional formatting", "\u202C"],
    ["LTR isolate", "\u2066"],
    ["function application", "\u2061"],
    ["invisible times", "\u2062"],
    ["invisible separator", "\u2063"],
    ["invisible plus", "\u2064"],
    ["object replacement", "\uFFFC"],
  ])("removes a %s from inside a word", (_, ch) => {
    for (const word of ["management", "device-info", "CodePush", "TypeScript", "Commitlint"]) {
      expect(pdfText(word.slice(0, 3) + ch + word.slice(3))).toBe(word);
    }
  });

  it("composes accents instead of dropping them, and drops a mark with nothing to compose with", () => {
    expect(pdfText("Cafe\u0301 Rene\u0301e")).toBe("Café Renée");
    expect(pdfText("x\u0301")).toBe("x");
  });

  it("collapses runs of spaces, as the HTML preview shows them", () => {
    expect(pdfText("React  Native   and   Expo")).toBe("React Native and Expo");
    // No-break spaces are deliberate and stay.
    expect(pdfText("10\u00A0\u00A0km")).toBe("10\u00A0\u00A0km");
  });

  it("separates an inline list with no-break spaces and a single breakable space", () => {
    expect(INLINE_LIST_SEPARATOR).not.toMatch(/ {2}/);
    expect(INLINE_LIST_SEPARATOR.endsWith(" ")).toBe(true);
    expect(INLINE_LIST_SEPARATOR.trim()).toBe("·");
    // Cleaning text that already holds the separator leaves it alone.
    expect(pdfText(["React", "Expo"].join(INLINE_LIST_SEPARATOR))).toBe(["React", "Expo"].join(INLINE_LIST_SEPARATOR));
  });

  it("leaves the photo and template id untouched", () => {
    const photo = "data:image/jpeg;base64,/9j/4AAQ  AA";
    const out = withPdfText({ photo, templateId: "twin", basicInfo: { name: "A\u200Bda" } });
    expect(out.photo).toBe(photo);
    expect(out.basicInfo.name).toBe("Ada");
  });

  it("leaves text with nothing to strip unchanged, and empty text empty", () => {
    expect(pdfText("Led the TypeScript migration.")).toBe("Led the TypeScript migration.");
    expect(pdfText("")).toBe("");
    expect(pdfText("\u200B\uFEFF")).toBe("");
  });

  it("cleans every string in nested data and copies rather than mutating it", () => {
    const input = { a: `T\u200Bext`, list: [`b\u2060illing`, { deep: `C\uFEFFode` }], n: 3, flag: true, none: null, missing: undefined };
    const snapshot = JSON.stringify(input);
    const out = withPdfText(input);
    expect(out).toEqual({ a: "Text", list: ["billing", { deep: "Code" }], n: 3, flag: true, none: null, missing: undefined });
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(out.list).not.toBe(input.list);
  });
});

describe("no zero-width characters reach the PDF", () => {
  const TEMPLATES = ["twin", "ember", "atlas", "meridian", "prism", "linen"];

  function poisonedResume(templateId: string, zw: string) {
    const base = makeFullResumeData({ templateId });
    const exp = base.sections.experience![0];
    return makeFullResumeData({
      templateId,
      basicInfo: { ...base.basicInfo, name: poisoned("Claude Code", zw) },
      skillsLayout: "grouped",
      skillGroups: [{ title: poisoned("Tools", zw), skills: WORDS.map((w) => poisoned(w, zw)) }],
      sections: {
        summary: poisoned("TypeScript engineer working on billing and Commitlint tooling", zw),
        experience: [{ ...exp, role: poisoned("TypeScript Engineer", zw), bullets: WORDS.map((w) => poisoned(`Shipped ${w} work`, zw)) }],
        skills: WORDS.map((w) => poisoned(w, zw)),
        hobbies: [poisoned("Claude Code", zw)],
        softSkills: [poisoned("billing", zw)],
        languages: [{ name: poisoned("English", zw), level: "Native" }],
      },
    });
  }

  it.each(TEMPLATES.flatMap((id) => ZERO_WIDTH.map((zw) => [id, zw.codePointAt(0)!.toString(16), zw])))(
    "%s, U+%s",
    (id, _, zw) => {
      const data = poisonedResume(id, zw);
      const { container } = render(<ResumePdfDocument data={data} />);
      const all = container.textContent ?? "";
      for (const z of ZERO_WIDTH) expect(all.includes(z)).toBe(false);
      // The words themselves come through whole.
      for (const word of ["TypeScript", "billing", "Commitlint", "Claude Code"]) expect(all).toContain(word);
      // The document's metadata title too.
      expect(container.querySelector('[data-pdf="Document"]')!.getAttribute("data-title")).toBe("Claude Code");
    },
  );

  it("cleans the cover letter as well", () => {
    const data = makeFullResumeData({ templateId: "twin" });
    const letter: LetterContent = {
      date: "",
      recipient: [poisoned("Claude Code", "\u200B")],
      subject: "",
      fields: [],
      greeting: "Dear team,",
      paragraphs: [poisoned("I write TypeScript and fix billing.", "\u200B")],
      closing: "",
      signOff: "Sincerely,",
    };
    const { container } = render(<ResumePdfDocument data={data} letter={letter} />);
    expect(container.textContent).not.toContain("\u200B");
    expect(container.textContent).toContain("I write TypeScript and fix billing.");
  });
});
