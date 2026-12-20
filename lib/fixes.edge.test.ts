/** Edge cases for the QA fixes outside the import parser: dates and
 * locations as printed, the photo on import, what the preview prints, the
 * download messages, and download file names. */
import { pdfFileName, templateFileSuffix } from "@/components/builder/sections/ExportSection";
import { letterDownloadBlockedReason } from "@/components/coverLetter/steps";
import { emptyCoverLetter } from "./coverLetter";
import { companyWithLocation, formatDateRange, formatMonth, isYearOnly } from "./date";
import { printableResume, resumeDownloadBlockedReason } from "./printable";
import { useBuilderStore } from "./store";
import type { BasicInfo, ResumeData } from "./types";
import { validateEndDate } from "./validation";

const INFO: BasicInfo = { name: "Ada Lovelace", email: "ada@example.com", phone: "", location: "London", links: {} };

function resume(patch: Partial<ResumeData> = {}): ResumeData {
  return { basicInfo: INFO, sections: {}, sectionStatus: {}, templateId: "atlas", ...patch } as ResumeData;
}

describe("year-only dates", () => {
  it("recognises exactly four digits", () => {
    expect(isYearOnly("2018")).toBe(true);
    expect(isYearOnly("2018-05")).toBe(false);
    expect(isYearOnly("18")).toBe(false);
    expect(isYearOnly("")).toBe(false);
    expect(isYearOnly(undefined)).toBe(false);
  });

  it("prints a year as itself, alone or in a range", () => {
    expect(formatMonth("2018")).toBe("2018");
    expect(formatDateRange("2014", "2018", false)).toBe("2014 – 2018");
    expect(formatDateRange("2014-08", "2018", false)).toBe("Aug 2014 – 2018");
  });

  it("compares a year with a month in the same year as in order, either way round", () => {
    expect(validateEndDate("2018-05", "2018").valid).toBe(true);
    expect(validateEndDate("2018", "2018-05").valid).toBe(true);
    expect(validateEndDate("2019", "2018-12").valid).toBe(false);
    expect(validateEndDate("2018-06", "2018-05").valid).toBe(false);
  });
});

describe("companyWithLocation", () => {
  it.each([
    [{ company: "Acme", location: "Pune, India" }, "Acme, Pune, India"],
    [{ company: "Acme" }, "Acme"],
    [{ company: "Acme", location: "   " }, "Acme"],
    [{ company: "  ", location: "Remote" }, "Remote"],
    [{ company: "" }, ""],
  ])("prints %p as %p", (exp, expected) => {
    expect(companyWithLocation(exp)).toBe(expected);
  });
});

describe("photo on import", () => {
  beforeEach(() => useBuilderStore.getState().resetStore());
  const imported = { basicInfo: INFO, sections: {}, filled: ["basicInfo" as const] };

  it("drops a photo the user had skipped too", () => {
    useBuilderStore.getState().setPhoto("data:image/png;base64,x");
    useBuilderStore.getState().toggleSkipSection("photo");
    useBuilderStore.getState().applyImportedResume(imported);
    expect(useBuilderStore.getState().photo).toBeNull();
    expect(useBuilderStore.getState().sectionStatus.photo).toBe("not_started");
  });

  it("is a no-op for the photo when there wasn't one", () => {
    useBuilderStore.getState().applyImportedResume(imported);
    expect(useBuilderStore.getState().photo).toBeNull();
  });

  it("drops it on every import, not only the first", () => {
    useBuilderStore.getState().applyImportedResume(imported);
    useBuilderStore.getState().setPhoto("data:image/png;base64,y");
    useBuilderStore.getState().applyImportedResume(imported);
    expect(useBuilderStore.getState().photo).toBeNull();
  });
});

describe("printableResume edge cases", () => {
  it("returns the same object when nothing is invalid", () => {
    const data = resume({ sections: { education: [{ institution: "MIT", degree: "BS", startDate: "2014", endDate: "2018" }] } });
    expect(printableResume(data)).toBe(data);
  });

  it("keeps a year-only end in the same year as a month start", () => {
    const data = resume({ sections: { experience: [{ company: "A", role: "B", startDate: "2018-05", endDate: "2018", bullets: [] }] } });
    expect(printableResume(data).sections.experience![0].endDate).toBe("2018");
  });

  it("doesn't touch a current role even if a stale end date is before the start", () => {
    const data = resume({ sections: { experience: [{ company: "A", role: "B", startDate: "2020-01", endDate: "2019-01", current: true, bullets: [] }] } });
    expect(printableResume(data).sections.experience![0]).toMatchObject({ startDate: "2020-01", current: true });
  });

  it("blanks a too-short phone and a bad email but keeps the name", () => {
    const data = resume({ basicInfo: { ...INFO, email: "ada@", phone: "12345" } });
    expect(printableResume(data).basicInfo).toMatchObject({ name: "Ada Lovelace", email: "", phone: "" });
  });

  it("drops only the backwards entry, keeping its neighbours", () => {
    const data = resume({
      sections: {
        experience: [
          { company: "A", role: "B", startDate: "2020-01", endDate: "2019-01", bullets: [] },
          { company: "C", role: "D", startDate: "2017-01", endDate: "2018-01", bullets: [] },
        ],
      },
    });
    const out = printableResume(data).sections.experience!;
    expect(out[1]).toMatchObject({ startDate: "2017-01", endDate: "2018-01" });
    // The backwards range prints nothing — not "Present", not a lone start.
    expect(formatDateRange(out[0].startDate, out[0].endDate, out[0].current ?? undefined)).toBe("");
  });
});

describe("resumeDownloadBlockedReason edge cases", () => {
  it("allows download when everything is valid", () => {
    expect(resumeDownloadBlockedReason(resume())).toBeUndefined();
  });

  it("names a bad email and a short phone together", () => {
    const reason = resumeDownloadBlockedReason(resume({ basicInfo: { ...INFO, email: "ada@", phone: "12345" } }));
    expect(reason).toMatch(/email and phone in Basic info/);
  });

  it("ignores backwards dates in a skipped section", () => {
    const data = resume({
      sections: { experience: [{ company: "A", role: "B", startDate: "2020-01", endDate: "2019-01", bullets: [] }] },
      sectionStatus: { experience: "skipped" },
    });
    expect(resumeDownloadBlockedReason(data)).toBeUndefined();
  });

  it("counts several backwards entries as 'end dates'", () => {
    const bad = { company: "A", role: "B", startDate: "2020-01", endDate: "2019-01", bullets: [] };
    expect(resumeDownloadBlockedReason(resume({ sections: { experience: [bad, bad] } }))).toMatch(/end dates in/);
  });

  it("doesn't block a year-only end in the start's year", () => {
    const data = resume({ sections: { education: [{ institution: "MIT", degree: "BS", startDate: "2018-09", endDate: "2018" }] } });
    expect(resumeDownloadBlockedReason(data)).toBeUndefined();
  });
});

describe("letterDownloadBlockedReason edge cases", () => {
  const letter = emptyCoverLetter(new Date(2026, 9, 10));
  const empty: BasicInfo = { name: "", email: "", phone: "", location: "", links: {} };

  it("lists every missing item at once", () => {
    const reason = letterDownloadBlockedReason(letter, empty)!;
    for (const part of ["name", "email", "location", "paragraph"]) expect(reason).toContain(part);
  });

  it("lists missing and invalid fields together", () => {
    const reason = letterDownloadBlockedReason(letter, { ...empty, name: "Ada", email: "bad@", location: "" })!;
    expect(reason).toMatch(/location/);
    expect(reason).toMatch(/fix the email/);
  });

  it("doesn't count a skipped or blank paragraph", () => {
    const withSkipped = { ...letter, paragraphs: letter.paragraphs.map((p) => ({ ...p, text: "Hello", skipped: true })) };
    expect(letterDownloadBlockedReason(withSkipped, INFO)).toMatch(/paragraph/);
    const blank = { ...letter, paragraphs: letter.paragraphs.map((p) => ({ ...p, text: "   " })) };
    expect(letterDownloadBlockedReason(blank, INFO)).toMatch(/paragraph/);
  });
});

describe("download file names", () => {
  it("adds each template's name so downloads don't collide", () => {
    expect(pdfFileName("Ada Lovelace", "atlas")).not.toBe(pdfFileName("Ada Lovelace", "ember"));
  });

  it("is filesystem-safe for accents, slashes and punctuation", () => {
    expect(pdfFileName("José / O'Neil: CV?", "atlas")).toMatch(/^[a-z0-9_]+\.pdf$/);
  });

  it("falls back when the typed name is empty or all symbols", () => {
    expect(pdfFileName("", "atlas")).toMatch(/^resume_[a-z0-9_]+\.pdf$/);
    expect(pdfFileName("!!!", "atlas")).toMatch(/^resume_/);
  });

  it("doesn't repeat a template name the user already typed", () => {
    const once = pdfFileName("Ada", "atlas");
    expect(pdfFileName(once.replace(/\.pdf$/, ""), "atlas")).toBe(once);
  });

  it("uses the fallback template for an unknown id", () => {
    expect(templateFileSuffix("Ada", "no-such-template")).toBe(templateFileSuffix("Ada", "atlas"));
  });
});

describe("letterDownloadBlockedReason: recipient (QA round 2)", () => {
  const base = { ...emptyCoverLetter(new Date(2026, 9, 10)) };
  const withParagraph = { ...base, paragraphs: base.paragraphs.map((p, i) => (i === 0 ? { ...p, text: "Hello." } : p)) };

  it("names an empty company and position along with a missing paragraph", () => {
    expect(letterDownloadBlockedReason({ ...base, company: "", position: "" }, INFO)).toBe(
      "Add the company and position in Recipient, and write at least one paragraph to download.",
    );
  });

  it("names only the one that's missing", () => {
    expect(letterDownloadBlockedReason({ ...withParagraph, company: "Acme", position: " " }, INFO)).toBe(
      "Add the position in Recipient to download.",
    );
    expect(letterDownloadBlockedReason({ ...withParagraph, company: "", position: "Engineer" }, INFO)).toBe(
      "Add the company in Recipient to download.",
    );
  });

  it("allows download once company, position and a paragraph are there", () => {
    expect(letterDownloadBlockedReason({ ...withParagraph, company: "Acme", position: "Engineer" }, INFO)).toBeUndefined();
  });

  it("lists details, recipient and paragraph problems in one sentence", () => {
    const reason = letterDownloadBlockedReason({ ...base, company: "", position: "" }, { ...INFO, email: "bad@" })!;
    expect(reason).toMatch(/fix the email in Your details/i);
    expect(reason).toMatch(/company and position in Recipient/);
    expect(reason).toMatch(/paragraph/);
  });
});
