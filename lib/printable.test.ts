import { downloadIssues, listPhrase, printableBasicInfo, printableResume, resumeDownloadBlockedReason } from "./printable";
import { getRenderableSections } from "./resume";
import type { BasicInfo, ResumeData } from "./types";

const INFO: BasicInfo = {
  name: "Jamie Rivera",
  email: "jamie@example.com",
  phone: "5125550100",
  location: "Austin, TX",
  links: { linkedin: "linkedin.com/in/jamie" },
};

function resume(patch: Partial<ResumeData> = {}): ResumeData {
  return { basicInfo: INFO, sections: {}, sectionStatus: {}, templateId: "atlas", ...patch };
}

describe("printableBasicInfo", () => {
  it("returns valid basic info untouched", () => {
    expect(printableBasicInfo(INFO)).toBe(INFO);
  });

  it("blanks an invalid email, a too-short phone, and a broken link", () => {
    const printed = printableBasicInfo({ ...INFO, email: "jamie@", phone: "12345", links: { linkedin: "not a link", github: "github.com/jamie" } });
    expect(printed).toMatchObject({ name: "Jamie Rivera", email: "", phone: "", location: "Austin, TX" });
    expect(printed.links).toEqual({ linkedin: "", github: "github.com/jamie" });
  });
});

describe("printableResume", () => {
  it("returns the same object when everything is valid", () => {
    const data = resume({ sections: { experience: [{ company: "A", role: "B", startDate: "2020-01", endDate: "2021-01", bullets: [] }] } });
    expect(printableResume(data)).toBe(data);
  });

  it("drops a backwards date range whole, and never turns it into Present", () => {
    const data = resume({
      sections: {
        experience: [
          { company: "A", role: "B", startDate: "2022-06", endDate: "2021-01", bullets: ["x"] },
          { company: "C", role: "D", startDate: "2019-01", endDate: "2020-01", bullets: [] },
        ],
        education: [{ institution: "UT", degree: "BS", startDate: "2019", endDate: "2018" }],
      },
    });
    const printed = printableResume(data);
    expect(printed.sections.experience?.[0]).toEqual({ company: "A", role: "B", startDate: "", endDate: "", current: false, bullets: ["x"] });
    expect(printed.sections.experience?.[1]).toBe(data.sections.experience?.[1]);
    expect(printed.sections.education?.[0]).toMatchObject({ startDate: "", endDate: "" });
    // The input is not mutated — the form keeps what was typed.
    expect(data.sections.experience?.[0].endDate).toBe("2021-01");
  });

  it("keeps a current role's dates, and year-only dates in the same year", () => {
    const data = resume({
      sections: {
        experience: [{ company: "A", role: "B", startDate: "2022-06", endDate: "2021-01", current: true, bullets: [] }],
        education: [{ institution: "UT", degree: "BS", startDate: "2018-05", endDate: "2018" }],
      },
    });
    expect(printableResume(data)).toBe(data);
  });
});

describe("resumeDownloadBlockedReason", () => {
  it("allows a valid resume", () => {
    expect(resumeDownloadBlockedReason(resume())).toBeUndefined();
  });

  it("names each field that's actually wrong, with the section labels the nav uses", () => {
    const data = resume({
      basicInfo: { ...INFO, email: "jamie@" },
      sections: {
        experience: [{ company: "A", role: "B", startDate: "2022-06", endDate: "2021-01", bullets: [] }],
        partTime: [
          { company: "C", role: "D", startDate: "2020", endDate: "2019", bullets: [] },
          { company: "E", role: "F", startDate: "2021-05", endDate: "2021-02", bullets: [] },
        ],
      },
    });
    expect(resumeDownloadBlockedReason(data)).toBe(
      "Fix the email in Basic info, the end date in Experience, and the end dates in Part-time work to download.",
    );
  });

  it("lists missing and invalid basic info together", () => {
    expect(resumeDownloadBlockedReason(resume({ basicInfo: { ...INFO, name: "", location: " ", phone: "12" } }))).toBe(
      "Add your name and location in Basic info, and fix the phone in Basic info to download.",
    );
    expect(resumeDownloadBlockedReason(resume({ basicInfo: { ...INFO, email: "x", phone: "1" } }))).toBe(
      "Fix the email and phone in Basic info to download.",
    );
  });

  it("ignores skipped sections, which don't print", () => {
    const data = resume({
      sections: { education: [{ institution: "UT", degree: "BS", startDate: "2019", endDate: "2018" }] },
      sectionStatus: { education: "skipped" },
    });
    expect(resumeDownloadBlockedReason(data)).toBeUndefined();
  });
});

describe("listPhrase", () => {
  it("joins with an Oxford comma", () => {
    expect(listPhrase(["a"])).toBe("a");
    expect(listPhrase(["a", "b"])).toBe("a and b");
    expect(listPhrase(["a", "b", "c"])).toBe("a, b, and c");
  });
});

describe("downloadIssues", () => {
  it("is empty for a ready resume", () => {
    expect(downloadIssues(resume({ sections: { skills: ["Go"] } }))).toEqual([]);
  });

  it("lists missing and invalid basic info, each with the field to focus", () => {
    const issues = downloadIssues(
      resume({ basicInfo: { ...INFO, name: " ", email: "jamie@", phone: "12", links: { github: "not a link" } } }),
    );
    expect(issues.map((i) => [i.step, i.fieldId])).toEqual([
      ["basicInfo", "name"],
      ["basicInfo", "email"],
      ["basicInfo", "phone"],
      ["basicInfo", "github"],
    ]);
    expect(issues[0].text).toBe("Full name is missing.");
    expect(issues[1].text).toMatch(/^Email: /);
    expect(issues[2].text).toMatch(/It will be left off\.$/);
  });

  it("names sections with backwards dates or unfinished entries, in print order, skipping skipped ones", () => {
    const issues = downloadIssues(
      resume({
        sections: {
          experience: [{ company: "A", role: "B", startDate: "2022-06", endDate: "2021-01", bullets: [] }],
          projects: [{ name: "", description: "Half done" } as never],
          education: [{ institution: "", degree: "BS", startDate: "", endDate: "" }],
        },
        sectionStatus: { education: "skipped" },
      }),
    );
    expect(issues.map((i) => i.step)).toEqual(["experience", "projects"]);
    expect(issues[0].text).toBe("Experience: an entry ends before it starts. Those dates will be left off.");
    expect(issues[1].fieldId).toBeUndefined();
  });
});

describe("empty entries", () => {
  it("are left off the page, and a section of only those prints no heading", () => {
    const data = resume({
      sections: {
        experience: [{ company: "", role: "", startDate: "", current: false, bullets: [""] }],
        projects: [
          { name: "Ledger", description: "Event-sourced books" },
          { name: " ", description: "" },
        ] as never,
        skills: ["Go", "  "],
        additional: { heading: "Awards", items: [{ title: "", subtitle: "", date: "", bullets: [] }] } as never,
      },
    });
    const printed = printableResume(data);
    expect(printed.sections.experience).toEqual([]);
    expect(printed.sections.projects).toHaveLength(1);
    expect(printed.sections.skills).toEqual(["Go"]);
    expect(printed.sections.additional?.items).toEqual([]);
    expect(getRenderableSections(printed)).toEqual(expect.not.arrayContaining(["experience", "additional"]));
    expect(getRenderableSections(data)).toEqual(expect.not.arrayContaining(["experience", "additional"]));
    expect(getRenderableSections(printed)).toEqual(expect.arrayContaining(["projects", "skills"]));
    // The form keeps the entry being filled in.
    expect(data.sections.experience).toHaveLength(1);
  });

  it("keeps the same object when no entry is empty", () => {
    const data = resume({ sections: { skills: ["Go"] } });
    expect(printableResume(data)).toBe(data);
  });
});
