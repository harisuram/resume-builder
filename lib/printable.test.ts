import { listPhrase, printableBasicInfo, printableResume, resumeDownloadBlockedReason } from "./printable";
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
