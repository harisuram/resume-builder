import { formatDateRange } from "../date";
import { groundImportedResume, groundMonth, groundSkillGroups, groundSkills, sourceHasMonth } from "./ground";
import { parseResumeText } from "./heuristic";
import {
  mergeImportedResumes,
  moveTechOutOfName,
  normalizeParsedResume,
  parseDateRange,
  parseLanguageLevel,
  parseResumeMonth,
  plainText,
  splitChips,
  withoutPageNumbers,
} from "./normalize";

/** A resume with each problem QA hit: wrapped bullets, sub-headings, a
 * year-only degree, Proficient/Advanced levels, bracketed skills, job
 * locations, tech in a project name, and non-breaking hyphens. */
const RESUME = `Priya Sharma
priya@example.com | +91 98765 43210 | Bengaluru, India

Summary
Front\u2011end engineer with six years of experience.

Experience
Senior Frontend Engineer | Acme Corp | Bengaluru, India | Jan 2021 – Present
Payments Platform
• Built a checkout flow in React that cut abandonment by 18% across web and mobile
web for 2M monthly users.
• Led a team of four engineers.
Design System
• Created 40 reusable components with Material UI.
Software Engineer | Beta Labs | Pune, India | Jun 2018 – Dec 2020
• Wrote REST APIs in Node.js.

Education
B.Tech, Computer Science | IIT Bombay | 2014 – 2018

Projects
Shop App (Next.js)
• An online store with cart and payments.

Skills
React (Next.js, Redux), Material UI (MUI), TypeScript, Node.js, CI/CD

Languages
English – Proficient
Hindi – Advanced
Tamil – Native`;

describe("local parse keeps the file's own text", () => {
  const { sections, basicInfo } = parseResumeText(RESUME);

  it("joins a wrapped bullet and keeps sub-headings inside their job", () => {
    expect(sections.experience).toHaveLength(2);
    expect(sections.experience![0].bullets).toEqual([
      "Payments Platform",
      "Built a checkout flow in React that cut abandonment by 18% across web and mobile web for 2M monthly users.",
      "Led a team of four engineers.",
      "Design System",
      "Created 40 reusable components with Material UI.",
    ]);
  });

  it("reads each job's location", () => {
    expect(sections.experience!.map((j) => j.location)).toEqual(["Bengaluru, India", "Pune, India"]);
    expect(sections.experience![0].company).toBe("Acme Corp");
    expect(basicInfo.location).toBe("Bengaluru, India");
  });

  it("keeps year-only dates as years", () => {
    expect(sections.education![0]).toMatchObject({ startDate: "2014", endDate: "2018" });
  });

  it("keeps the file's language levels", () => {
    expect(sections.languages!.map((l) => l.level)).toEqual(["Proficient", "Advanced", "Native"]);
  });

  it("keeps bracketed and slashed skills whole", () => {
    expect(sections.skills).toEqual(["React (Next.js, Redux)", "Material UI (MUI)", "TypeScript", "Node.js", "CI/CD"]);
  });

  it("moves tech out of a project's name", () => {
    expect(sections.projects![0]).toMatchObject({ name: "Shop App", technologies: ["Next.js"] });
  });

  it("replaces non-breaking hyphens with plain ones", () => {
    expect(sections.summary).toBe("Front-end engineer with six years of experience.");
  });
});

describe("groundImportedResume", () => {
  const local = parseResumeText(RESUME);
  const ai = normalizeParsedResume({
    basicInfo: { name: "Priya Sharma", email: "priya@example.com" },
    experience: [
      {
        company: "Acme Corp",
        role: "Senior Frontend Engineer",
        startDate: "2021-01",
        current: true,
        bullets: ["Developed a React checkout flow reducing abandonment 18%", "Led four engineers"],
      },
      { company: "Gamma Inc", role: "Engineering Manager", startDate: "2017-03", bullets: ["Mentored a cohort of six"] },
    ],
    education: [{ institution: "IIT Bombay", degree: "B.Tech", startDate: "2014-08", endDate: "2018-12" }],
    skills: ["React", "Material UI", "MUI", "TypeScript"],
    languages: [{ name: "English", level: "Fluent" }, { name: "Hindi", level: "Professional" }],
  });
  const grounded = groundImportedResume(ai, RESUME, local);

  it("puts back the file's own bullets when the AI reworded them", () => {
    expect(grounded.sections.experience![0].bullets).toEqual(local.sections.experience![0].bullets);
    expect(grounded.sections.experience![0].location).toBe("Bengaluru, India");
  });

  it("flags reworded points it can't recover", () => {
    expect(grounded.reworded).toEqual(["experience"]);
    const merged = mergeImportedResumes(local, grounded);
    expect(merged.reworded).toEqual(["experience"]);
  });

  it("drops months the file never gave", () => {
    expect(grounded.sections.education![0]).toMatchObject({ startDate: "2014", endDate: "2018" });
    expect(grounded.sections.experience![0].startDate).toBe("2021-01");
  });

  it("restores language levels and bracketed skills", () => {
    expect(grounded.sections.languages!.map((l) => l.level)).toEqual(["Proficient", "Advanced"]);
    // The Skills section as written — including Node.js and CI/CD, which
    // the model left out.
    expect(grounded.sections.skills).toEqual(["React (Next.js, Redux)", "Material UI (MUI)", "TypeScript", "Node.js", "CI/CD"]);
  });
});

describe("helpers", () => {
  it("finds a month in any common written form", () => {
    expect(sourceHasMonth("Graduated Dec 2018", "2018-12")).toBe(true);
    expect(sourceHasMonth("December, 2018", "2018-12")).toBe(true);
    expect(sourceHasMonth("12/2018", "2018-12")).toBe(true);
    expect(sourceHasMonth("2014 – 2018", "2018-12")).toBe(false);
    expect(groundMonth("2018-12", "2014 – 2018")).toBe("2018");
    expect(groundMonth("2018-12", "no year here")).toBe("2018-12");
  });

  it("merges a skill the AI split out of its brackets", () => {
    expect(groundSkills(["Material UI", "MUI"], ["Material UI (MUI)", "Git"])).toEqual(["Material UI (MUI)"]);
    expect(groundSkills(["MUI"], ["Material UI (MUI)", "Git"])).toEqual(["Material UI (MUI)"]);
  });

  it("reads Proficient and Advanced as themselves", () => {
    expect(parseLanguageLevel("proficient")).toBe("Proficient");
    expect(parseLanguageLevel("Advanced")).toBe("Advanced");
    expect(parseLanguageLevel("Full professional proficiency")).toBe("Fluent");
  });

  it("splits on spaced slashes only", () => {
    expect(splitChips("UI/UX, Figma / Sketch")).toEqual(["UI/UX", "Figma", "Sketch"]);
  });
});

describe("edge cases", () => {
  describe("wrapped bullets and sub-headings", () => {
    const parse = (body: string) => parseResumeText(`Sam Lee\nsam@example.com | +1 415 555 0100\n\nExperience\n${body}`).sections;

    it("joins a lower-case continuation even after a short bullet", () => {
      const s = parse("Engineer | Acme | Jan 2020 – Present\n• Shipped the billing\nservice to production.");
      expect(s.experience![0].bullets).toEqual(["Shipped the billing service to production."]);
    });

    it("joins a line wrapped across more than two lines", () => {
      const s = parse(
        "Engineer | Acme | Jan 2020 – Present\n• Migrated twelve legacy services from a monolith onto Kubernetes clusters\nacross three regions while keeping\nzero downtime for customers.",
      );
      expect(s.experience![0].bullets).toEqual([
        "Migrated twelve legacy services from a monolith onto Kubernetes clusters across three regions while keeping zero downtime for customers.",
      ]);
    });

    it("doesn't glue a capitalised sub-heading onto a short unpunctuated bullet", () => {
      const s = parse("Engineer | Acme | Jan 2020 – Present\n• Led code reviews\nMobile App\n• Built the iOS app.");
      expect(s.experience).toHaveLength(1);
      expect(s.experience![0].bullets).toEqual(["Led code reviews", "Mobile App", "Built the iOS app."]);
    });

    it("never joins a dated line onto a bullet: it starts the next job", () => {
      const s = parse(
        "Engineer | Acme | Jan 2020 – Present\n• Owned the payments roadmap and delivered every release on schedule for two years\nAnalyst | Beta | Jun 2018 – Dec 2019\n• Built dashboards.",
      );
      expect(s.experience!.map((j) => j.company)).toEqual(["Acme", "Beta"]);
      expect(s.experience![0].bullets).toHaveLength(1);
    });

    it("still splits a job whose dates sit on the line after its title", () => {
      const s = parse("Engineer | Acme | Jan 2020 – Present\n• Built things.\nData Analyst\nBeta Labs, Jun 2018 – Dec 2019\n• Built dashboards.");
      expect(s.experience).toHaveLength(2);
      expect(s.experience![1]).toMatchObject({ role: "Data Analyst", company: "Beta Labs" });
    });

    it("still splits an undated 'Role | Company' line into a new job", () => {
      const s = parse("Engineer | Acme | Jan 2020 – Present\n• Built things.\nAnalyst | Beta\n• Built dashboards.");
      expect(s.experience!.map((j) => j.company)).toEqual(["Acme", "Beta"]);
    });
  });

  describe("job location", () => {
    const parse = (header: string) =>
      parseResumeText(`Sam Lee\nsam@example.com\n\nExperience\n${header}\n• Did work.`).sections.experience![0];

    it("is absent when the header has only role and company", () => {
      expect(parse("Engineer | Acme | Jan 2020 – Present").location).toBeUndefined();
    });

    it("isn't taken from a part with digits (a team size, a sub-title)", () => {
      expect(parse("Engineer | Acme | Team of 12 | Jan 2020 – Present").location).toBeUndefined();
    });

    it("keeps the AI's location over the local one, and fills it when the AI left it out", () => {
      const text = "Sam Lee\nsam@example.com\n\nExperience\nEngineer | Acme | Austin, TX | Jan 2020 – Present\n• Did work.";
      const local = parseResumeText(text);
      const withLoc = normalizeParsedResume({ experience: [{ company: "Acme", role: "Engineer", location: "Remote", startDate: "2020-01", bullets: ["Did work."] }] });
      const without = normalizeParsedResume({ experience: [{ company: "Acme", role: "Engineer", startDate: "2020-01", bullets: ["Did work."] }] });
      expect(groundImportedResume(withLoc, text, local).sections.experience![0].location).toBe("Remote");
      expect(groundImportedResume(without, text, local).sections.experience![0].location).toBe("Austin, TX");
    });
  });

  describe("dates", () => {
    it("treats years outside 1950–2100 as no date", () => {
      expect(parseResumeMonth("1949")).toBeUndefined();
      expect(parseResumeMonth("2100")).toBe("2100");
    });

    it("keeps a mixed range as written: month start, year-only end", () => {
      expect(parseDateRange("Aug 2014 – 2018")).toMatchObject({ startDate: "2014-08", endDate: "2018" });
    });

    it("recognises short-year and ISO month forms in the file", () => {
      expect(sourceHasMonth("Dec '18", "2018-12")).toBe(true);
      expect(sourceHasMonth("2018-12", "2018-12")).toBe(true);
      expect(sourceHasMonth("2018.12", "2018-12")).toBe(true);
      expect(sourceHasMonth("Nov 2018", "2018-12")).toBe(false);
    });

    it("leaves year-only, empty and malformed values alone", () => {
      expect(groundMonth("2018", "2018")).toBe("2018");
      expect(groundMonth(undefined, "2018")).toBeUndefined();
      expect(groundMonth("", "2018")).toBe("");
      expect(groundMonth("Fall 2018", "2018")).toBe("Fall 2018");
    });

    it("grounds certification and patent dates too", () => {
      const ai = normalizeParsedResume({
        certifications: [{ name: "AWS SAA", issuer: "Amazon", date: "2021-06" }],
        patents: [{ title: "Widget", date: "2019-03" }],
      });
      const grounded = groundImportedResume(ai, "AWS SAA, Amazon, 2021\nWidget patent 2019", parseResumeText("x"));
      expect(grounded.sections.certifications![0].date).toBe("2021");
      expect(grounded.sections.patents![0].date).toBe("2019");
    });
  });

  describe("bullets", () => {
    const text = "Sam Lee\n\nExperience\nEngineer | Acme | Jan 2020 – Present\n• Cut build time by 40% — from 10 to 6 minutes.";
    const local = parseResumeText(text);

    it("keeps the AI's bullets when only punctuation or dashes differ", () => {
      const ai = normalizeParsedResume({
        experience: [{ company: "Acme", role: "Engineer", startDate: "2020-01", current: true, bullets: ["Cut build time by 40% - from 10 to 6 minutes"] }],
      });
      const grounded = groundImportedResume(ai, text, local);
      expect(grounded.sections.experience![0].bullets).toEqual(["Cut build time by 40% - from 10 to 6 minutes"]);
      expect(grounded.reworded).toBeUndefined();
    });

    it("restores a bullet the AI cut short, and an invented ending", () => {
      const ai = normalizeParsedResume({
        experience: [{ company: "Acme", role: "Engineer", startDate: "2020-01", current: true, bullets: ["Cut build time by 40%."] }],
      });
      const invented = normalizeParsedResume({
        experience: [{ company: "Acme", role: "Engineer", startDate: "2020-01", current: true, bullets: ["Cut build time by 40% using caching."] }],
      });
      expect(groundImportedResume(invented, text, local).sections.experience![0].bullets).toEqual(local.sections.experience![0].bullets);
      // A shortened copy is still a cut-off bullet: the full line comes back.
      expect(groundImportedResume(ai, text, local).sections.experience![0].bullets).toEqual(local.sections.experience![0].bullets);
    });

    it("drops the reworded flag when the merge keeps the local section", () => {
      const overlay = { ...normalizeParsedResume({ summary: "Hi there" }), reworded: ["experience" as const] };
      expect(mergeImportedResumes(local, overlay).reworded).toBeUndefined();
    });
  });

  describe("skills", () => {
    it("keeps nested and unbalanced brackets in one chip", () => {
      expect(splitChips("Cloud (AWS (EC2, S3), GCP), Git")).toEqual(["Cloud (AWS (EC2, S3), GCP)", "Git"]);
      expect(splitChips("Go), Rust")).toEqual(["Go)", "Rust"]);
    });

    it("keeps C/C++ and TCP/IP whole but splits real list separators", () => {
      expect(splitChips("C/C++; TCP/IP | Python")).toEqual(["C/C++", "TCP/IP", "Python"]);
    });

    it("dedupes case-insensitively and leaves unbracketed skills alone", () => {
      expect(groundSkills(["Git", "git", "Docker"], ["Git", "Docker"])).toEqual(["Git", "Docker"]);
    });

    it("leaves a skill alone when the file only uses it outside brackets", () => {
      expect(groundSkills(["React"], ["React", "Vue (Nuxt)"])).toEqual(["React"]);
    });
  });

  describe("project names", () => {
    it("keeps a non-tech bracket in the name", () => {
      expect(moveTechOutOfName({ name: "Thesis (Capstone)", description: "x" }, [])).toMatchObject({ name: "Thesis (Capstone)" });
    });

    it("moves a bracket of known skills and doesn't duplicate technologies", () => {
      expect(moveTechOutOfName({ name: "Chat (React, Node)", description: "x", technologies: ["react"] }, ["Node"])).toMatchObject({
        name: "Chat",
        technologies: ["react", "Node"],
      });
    });

    it("leaves a name without a trailing bracket alone", () => {
      expect(moveTechOutOfName({ name: "Next.js blog", description: "x" }, []).name).toBe("Next.js blog");
    });
  });

  describe("languages", () => {
    it.each([
      ["ADVANCED", "Advanced"],
      ["proficient user", "Proficient"],
      ["Elementary proficiency", "Basic"],
      ["Native proficiency", "Native"],
      ["", "Professional"],
    ])("reads %p as %p", (input, level) => {
      expect(parseLanguageLevel(input)).toBe(level);
    });

    it("reads the level next to the name in the file when the local parse missed the section", () => {
      const ai = normalizeParsedResume({ languages: [{ name: "Spanish", level: "Fluent" }] });
      const grounded = groundImportedResume(ai, "Also speaks Spanish (Advanced).", parseResumeText("x"));
      expect(grounded.sections.languages![0].level).toBe("Advanced");
    });
  });

  describe("plain text", () => {
    it("normalises every layout hyphen and invisible mark", () => {
      expect(plainText("co\u2010op re\u2011hire hy\u00adphen zero\u200bwidth \ufeffbom")).toBe("co-op re-hire hyphen zerowidth bom");
    });

    it("cleans names, emails and bullets coming from the AI too", () => {
      const r = normalizeParsedResume({ basicInfo: { name: "Anne\u2011Marie" }, experience: [{ company: "X", role: "Y", bullets: ["Re\u2011designed"] }] });
      expect(r.basicInfo.name).toBe("Anne-Marie");
      expect(r.sections.experience![0].bullets).toEqual(["Re-designed"]);
    });
  });
});

/** Regressions from QA's second pass on a real resume. */
describe("QA round 2", () => {
  const RESUME = `Hari Reddy
hari@example.com | +91 98765 43210 | Hyderabad, India

Experience
Senior Frontend Engineer | Recykal | Hyderabad, India | Jan 2022 – Present
Builds the QR code lifecycle platform that brands use to trace packaging from factory
to recycler across India.
• Led the Configuration Micro-frontend (TypeScript) used by 40 brands.
• Shipped the Field Operations Mobile App (React Native) to 2,000 field agents.
Backend Engineer | Seamless | Pune, India | Jun 2019 – Dec 2021
• Built services in Spring Boot (REST APIs, JPA, SQL) for invoicing.

Projects
Free Resume Builder (Next.js) | freeresumebuilder.co.in
• A free resume maker with live PDF preview.
Private PDF (Next.js)
privatepdf.in
• PDF tools that run fully in the browser.

Skills
Frontend: React, TypeScript, Next.js, React Native, TanStack Query (React Query)
Backend: Java, Spring Boot, Node.js`;

  const local = parseResumeText(RESUME);

  describe("skills are never swapped for text from elsewhere", () => {
    const ai = normalizeParsedResume({
      basicInfo: { name: "Hari Reddy" },
      skills: ["React", "TypeScript", "Next.js", "React Native", "React Query", "Java", "Spring Boot", "Node.js"],
      skillGroups: [
        { title: "Frontend", skills: ["React", "TypeScript", "Next.js", "React Native", "TanStack Query"] },
        { title: "Backend", skills: ["Java", "Spring Boot", "Node.js"] },
      ],
    });
    const grounded = groundImportedResume(ai, RESUME, local);

    it("keeps each skill as the Skills section wrote it", () => {
      expect(grounded.sections.skills).toEqual([
        "React",
        "TypeScript",
        "Next.js",
        "React Native",
        "TanStack Query (React Query)",
        "Java",
        "Spring Boot",
        "Node.js",
      ]);
    });

    it("keeps every group's skills, Java included", () => {
      expect(grounded.skillGroups!.find((g) => g.title === "Backend")!.skills).toEqual(["Java", "Spring Boot", "Node.js"]);
      expect(grounded.skillGroups!.find((g) => g.title === "Frontend")!.skills).toContain("TanStack Query (React Query)");
    });

    it("never takes a project or job line that brackets the skill", () => {
      const all = [...grounded.sections.skills!, ...grounded.skillGroups!.flatMap((g) => g.skills)];
      for (const bad of ["Configuration Micro-frontend (TypeScript)", "Free Resume Builder (Next.js)", "Field Operations Mobile App (React Native)", "Spring Boot (REST APIs, JPA, SQL)"]) {
        expect(all).not.toContain(bad);
      }
    });

    it("leaves the AI's skills alone when the local parse found no Skills section", () => {
      expect(groundSkills(["TypeScript", "Next.js"], [])).toEqual(["TypeScript", "Next.js"]);
    });

    it("doesn't merge skills that only share a word", () => {
      expect(groundSkills(["React"], ["React Native", "Vue (Nuxt)"])).toEqual(["React"]);
      expect(groundSkills(["Java"], ["JavaScript (ES2022)"])).toEqual(["Java"]);
    });
  });

  describe("project links", () => {
    it("reads a link on the title line or its own line, and moves the tech out of the name", () => {
      expect(local.sections.projects).toEqual([
        expect.objectContaining({ name: "Free Resume Builder", link: "freeresumebuilder.co.in", technologies: ["Next.js"] }),
        expect.objectContaining({ name: "Private PDF", link: "privatepdf.in", technologies: ["Next.js"] }),
      ]);
    });

    it("fills a link the AI left out from the local parse", () => {
      const ai = normalizeParsedResume({
        projects: [
          { name: "Free Resume Builder (Next.js)", description: "A free resume maker with live PDF preview." },
          { name: "Private PDF", description: "PDF tools that run fully in the browser.", link: "https://privatepdf.in" },
        ],
      });
      const projects = groundImportedResume(ai, RESUME, local).sections.projects!;
      expect(projects.map((p) => p.link)).toEqual(["freeresumebuilder.co.in", "https://privatepdf.in"]);
    });

    it.each([
      ["Shop | https://shop.example.com/demo\n• Store.", "https://shop.example.com/demo", "Shop"],
      ["Shop — www.shop.dev\n• Store.", "www.shop.dev", "Shop"],
      ["Shop\n• Store.\nLive: shop.vercel.app", "shop.vercel.app", "Shop"],
      ["Shop\nBuilt with Node.js, ASP.NET\n• Store.", undefined, "Shop"],
      ["Shop\n• Contact me at sam@shop.com for access.", undefined, "Shop"],
    ])("parses %p", (body, link, name) => {
      const project = parseResumeText(`Sam\nsam@example.com\n\nProjects\n${body}`).sections.projects![0];
      expect(project.link).toBe(link);
      expect(project.name).toBe(name);
    });
  });

  describe("job intro lines", () => {
    const intro =
      "Builds the QR code lifecycle platform that brands use to trace packaging from factory to recycler across India.";

    it("keeps a wrapped intro sentence as the job's first line", () => {
      expect(local.sections.experience![0].bullets[0]).toBe(intro);
      expect(local.sections.experience![0]).toMatchObject({ company: "Recykal", location: "Hyderabad, India" });
    });

    it("puts the intro back when the AI copied the bullets but dropped it", () => {
      const ai = normalizeParsedResume({
        experience: [
          {
            company: "Recykal",
            role: "Senior Frontend Engineer",
            startDate: "2022-01",
            current: true,
            bullets: [
              "Led the Configuration Micro-frontend (TypeScript) used by 40 brands.",
              "Shipped the Field Operations Mobile App (React Native) to 2,000 field agents.",
            ],
          },
        ],
      });
      const bullets = groundImportedResume(ai, RESUME, local).sections.experience![0].bullets;
      expect(bullets[0]).toBe(intro);
      expect(bullets).toHaveLength(3);
    });

    it("doesn't read a short company/location line after the dates as an intro", () => {
      const s = parseResumeText("Sam\nsam@example.com\n\nExperience\nEngineer | Jan 2020 – Present\nAcme, Austin\n• Built things.").sections;
      expect(s.experience![0].bullets).toEqual(["Built things."]);
    });

    it("keeps a one-line intro that ends in a full stop", () => {
      const s = parseResumeText("Sam\nsam@example.com\n\nExperience\nEngineer | Acme | Jan 2020 – Present\nOwned billing.\n• Built things.").sections;
      expect(s.experience![0].bullets).toEqual(["Owned billing.", "Built things."]);
    });
  });
});

/** Regressions from QA's third pass. */
describe("QA round 3", () => {
  const edu = (line: string) =>
    parseResumeText(`Sam Lee\nsam@example.com\n\nEducation\n${line}`).sections.education![0];
  const printed = (e: { startDate: string; endDate?: string }) => formatDateRange(e.startDate, e.endDate);

  describe("a degree with one date is finished, not ongoing", () => {
    it.each([
      ["B.Tech, Computer Science | IIT Bombay | 2018", "2018"],
      ["B.Tech | IIT Bombay | May 2018", "May 2018"],
      ["IIT Bombay, B.Tech (2018)", "2018"],
      ["B.Sc. | University of Leeds | Expected 2026", "2026"],
      ["B.Tech | IIT Bombay | 2014 – 2018", "2014 – 2018"],
      ["B.Tech | IIT Bombay | 2022 – Present", "2022 – Present"],
    ])("%p prints %p", (line, expected) => {
      expect(printed(edu(line))).toBe(expected);
    });

    it("keeps the school and degree clean of the date", () => {
      expect(edu("B.Tech | IIT Bombay | 2018")).toMatchObject({ institution: "IIT Bombay", degree: "B.Tech" });
      expect(edu("B.Sc. | University of Leeds | Expected 2026").institution).toBe("University of Leeds");
    });

    it("reads an AI answer with only a start or only an end as one date", () => {
      const only = (e: Record<string, unknown>) =>
        normalizeParsedResume({ education: [{ institution: "IIT", degree: "B.Tech", ...e }] }).sections.education![0];
      expect(printed(only({ startDate: "2018" }))).toBe("2018");
      expect(printed(only({ endDate: "2018" }))).toBe("2018");
      expect(printed(only({ startDate: "2022", current: true }))).toBe("2022 – Present");
      expect(printed(only({ startDate: "2022", endDate: "Present" }))).toBe("2022 – Present");
      expect(printed(only({}))).toBe("");
    });

    it("prefers the file's own dates over the AI's for the same school", () => {
      const text = "Sam\nsam@example.com\n\nEducation\nB.Tech | IIT Bombay | 2014 – 2018";
      const ai = normalizeParsedResume({ education: [{ institution: "IIT Bombay", degree: "B.Tech", startDate: "2014-08" }] });
      const e = groundImportedResume(ai, text, parseResumeText(text)).sections.education![0];
      expect(printed(e)).toBe("2014 – 2018");
    });

    it("keeps a single AI date open when the file says it's ongoing", () => {
      const ai = normalizeParsedResume({ education: [{ institution: "Somewhere", degree: "MBA", startDate: "2022" }] });
      const e = groundImportedResume(ai, "MBA, Somewhere, 2022 - Present", parseResumeText("x")).sections.education![0];
      expect(printed(e)).toBe("2022 – Present");
    });

    it("prints a date given as both ends once, for any section", () => {
      expect(formatDateRange("2018", "2018")).toBe("2018");
      expect(formatDateRange("2018-05", "2018-05")).toBe("May 2018");
      expect(formatDateRange("2020-01", "2020-01", false)).toBe("Jan 2020");
      expect(formatDateRange("2018", "2018-05")).toBe("2018 – May 2018");
    });
  });

  describe("skills follow the Skills section as written", () => {
    const grouped = `Sam\nsam@example.com\n\nSkills\nFrontend: React, TypeScript, Android and iOS builds\nBackend: Java, Spring Boot, Node.js`;
    const flat = `Sam\nsam@example.com\n\nSkills\nReact, TypeScript, Android and iOS builds, Java, Spring Boot, Node.js, Docker`;
    const aiGroups = normalizeParsedResume({
      skills: ["React", "TypeScript", "Android", "iOS builds", "Spring Boot", "Node.js", "Kubernetes"],
      skillGroups: [
        { title: "Frontend", skills: ["React", "TypeScript", "Android", "iOS builds"] },
        { title: "Backend", skills: ["Spring Boot", "Node.js", "Kubernetes"] },
      ],
    });

    it("uses the file's own groups when it has them, Java included", () => {
      const r = groundImportedResume(aiGroups, grouped, parseResumeText(grouped));
      expect(r.skillGroups).toEqual([
        { title: "Frontend", skills: ["React", "TypeScript", "Android and iOS builds"] },
        { title: "Backend", skills: ["Java", "Spring Boot", "Node.js"] },
      ]);
    });

    it("puts a skill the AI dropped into its neighbour's group, and a split one back together", () => {
      const r = groundImportedResume(aiGroups, flat, parseResumeText(flat));
      expect(r.skillGroups).toEqual([
        { title: "Frontend", skills: ["React", "TypeScript", "Android and iOS builds"] },
        { title: "Backend", skills: ["Java", "Spring Boot", "Node.js", "Docker"] },
      ]);
      expect(r.sections.skills).not.toContain("Kubernetes");
    });

    it("survives the merge into the final import", () => {
      const local = parseResumeText(flat);
      const merged = mergeImportedResumes(local, groundImportedResume(aiGroups, flat, local));
      expect(merged.sections.skills).toEqual(["React", "TypeScript", "Android and iOS builds", "Java", "Spring Boot", "Node.js", "Docker"]);
    });

    it("leaves a skill with no grouped neighbour in an untitled group", () => {
      expect(
        groundSkillGroups([{ title: "Backend", skills: ["Java"] }], ["Java", "Figma", "Excel"]),
      ).toEqual([{ title: "Backend", skills: ["Java", "Figma", "Excel"] }]);
      expect(groundSkillGroups([{ title: "Backend", skills: ["Nope"] }], ["Figma"])).toEqual([{ title: "", skills: ["Figma"] }]);
    });

    it("keeps the AI's skills and groups when the file has no Skills section the local parse could read", () => {
      const r = groundImportedResume(aiGroups, "no skills heading here", parseResumeText("x"));
      expect(r.sections.skills).toContain("Kubernetes");
      expect(r.skillGroups!.map((g) => g.title)).toEqual(["Frontend", "Backend"]);
    });

    it.each([
      [["Android"], ["Android and iOS builds"], ["Android and iOS builds"]],
      [["UI"], ["UI/UX"], ["UI/UX"]],
      [["Docker"], ["Docker & Compose"], ["Docker & Compose"]],
      [["CI"], ["CICD"], ["CI"]],
      [["React"], ["React Native"], ["React"]],
      [["Java"], ["JavaScript"], ["Java"]],
    ])("groundSkills(%p, %p) → %p", (ai, local, expected) => {
      expect(groundSkills(ai, local)).toEqual(expected);
    });
  });
});

/** QA's fourth pass: a long grouped Skills section, wrapped by the PDF. */
describe("QA round 4: wrapped skill groups", () => {
  const SKILLS = `Sam Lee
sam@example.com

Skills
Frontend: React, TypeScript, Next.js, Redux Toolkit, TanStack Query (React Query), React
Hooks, Tailwind CSS, state management, accessibility (a11y), bundle
optimization
Mobile: React Native, CodePush, react-native-device-info, Firebase (Crashlytics, Cloud Messaging,
Analytics), Android and iOS builds
Backend: Java, Spring Boot, Node.js, Express, REST APIs, GraphQL, role-based
access control
Databases: PostgreSQL, MySQL, MongoDB, Redis
Messaging: Kafka, RabbitMQ
Migrations: Liquibase, Flyway
Testing: Jest, React Testing Library, Playwright, Cypress
Tooling: pnpm, Yarn, npm, Webpack, Vite, ESLint, Prettier, Husky, Commitlint
Cloud & DevOps: AWS (EC2, S3, Lambda), Docker, GitHub Actions
Process: Jira, Agile/Scrum, Code Review

Projects
Shop | shop.example.com
• A store.`;

  const r = parseResumeText(SKILLS);
  const group = (title: string) => r.skillGroups!.find((g) => g.title === title)!.skills;

  it("keeps all ten groups, titled, with no untitled leftovers group", () => {
    expect(r.skillGroups!.map((g) => g.title)).toEqual([
      "Frontend",
      "Mobile",
      "Backend",
      "Databases",
      "Messaging",
      "Migrations",
      "Testing",
      "Tooling",
      "Cloud & DevOps",
      "Process",
    ]);
  });

  it("joins a group's wrapped lines before splitting", () => {
    expect(group("Frontend")).toEqual([
      "React",
      "TypeScript",
      "Next.js",
      "Redux Toolkit",
      "TanStack Query (React Query)",
      "React Hooks",
      "Tailwind CSS",
      "state management",
      "accessibility (a11y)",
      "bundle optimization",
    ]);
    expect(group("Mobile")).toEqual([
      "React Native",
      "CodePush",
      "react-native-device-info",
      "Firebase (Crashlytics, Cloud Messaging, Analytics)",
      "Android and iOS builds",
    ]);
    expect(group("Backend")).toContain("role-based access control");
  });

  it("loses none of the skills at the end of a long section", () => {
    for (const skill of ["Redis", "Kafka", "RabbitMQ", "Liquibase", "pnpm", "Yarn", "npm", "Jira", "Agile/Scrum", "Code Review"]) {
      expect(r.sections.skills).toContain(skill);
    }
    expect(r.sections.skills).toHaveLength(r.skillGroups!.flatMap((g) => g.skills).length);
    expect(r.sections.skills!.length).toBeGreaterThan(40);
  });

  it("keeps no fragment of a wrapped skill", () => {
    for (const fragment of ["Hooks", "Analytics)", "role-based", "access control", "optimization", "bundle"]) {
      expect(r.sections.skills).not.toContain(fragment);
    }
  });

  it("goes through the AI merge unchanged, even if the model returns the fragments", () => {
    const ai = normalizeParsedResume({
      skills: ["React", "Hooks", "Firebase (Crashlytics, Cloud Messaging,", "Analytics)"],
      skillGroups: [{ title: "Frontend", skills: ["React", "Hooks"] }],
    });
    const merged = mergeImportedResumes(r, groundImportedResume(ai, SKILLS, r));
    expect(merged.skillGroups).toEqual(r.skillGroups);
  });

  describe("edge cases", () => {
    const skills = (body: string) => parseResumeText(`Sam\nsam@example.com\n\nSkills\n${body}`);

    it("keeps a one-skill-per-line list as separate skills", () => {
      expect(skills("React\nNode.js\nDocker").sections.skills).toEqual(["React", "Node.js", "Docker"]);
    });

    it("keeps two untitled comma lines as separate lists when the second starts a new skill", () => {
      expect(skills("React, Node.js\nDocker, Kubernetes").sections.skills).toEqual(["React", "Node.js", "Docker", "Kubernetes"]);
    });

    it("joins an untitled line that wrapped mid-skill (lower-case start)", () => {
      expect(skills("React, state\nmanagement, Docker").sections.skills).toEqual(["React", "state management", "Docker"]);
    });

    it("joins a line wrapped right after a comma or inside brackets", () => {
      expect(skills("React, Node.js,\nDocker").sections.skills).toEqual(["React", "Node.js", "Docker"]);
      expect(skills("AWS (EC2,\nS3), Docker").sections.skills).toEqual(["AWS (EC2, S3)", "Docker"]);
    });

    it("starts a new group on a new title even right after a wrapped line", () => {
      const g = skills("Frontend: React, Next.js, React\nHooks\nBackend: Java").skillGroups!;
      expect(g).toEqual([
        { title: "Frontend", skills: ["React", "Next.js", "React Hooks"] },
        { title: "Backend", skills: ["Java"] },
      ]);
    });

    it("doesn't read a colon inside an open bracket as a new group", () => {
      const g = skills("Cloud: AWS (EC2, notes:\nS3), Docker").skillGroups!;
      expect(g).toEqual([{ title: "Cloud", skills: ["AWS (EC2, notes: S3)", "Docker"] }]);
    });

    it("keeps the builder's limits: 12 groups, 40 skills each", () => {
      const many = Array.from({ length: 14 }, (_, i) => `G${i}: ${Array.from({ length: 45 }, (_, j) => `s${i}x${j}`).join(", ")}`).join("\n");
      // Past the builder's limits the overflow lands in an untitled group;
      // the store's own 12-group cap applies when the import is applied.
      const titled = skills(many).skillGroups!.filter((x) => x.title);
      expect(titled.length).toBeLessThanOrEqual(12);
      expect(Math.max(...titled.map((x) => x.skills.length))).toBeLessThanOrEqual(40);
    });
  });
});

describe("QA round 4: invisible characters from the file", () => {
  it.each([
    ["ma\u200enagement", "management"],
    ["Cod\u2060ePush", "CodePush"],
    ["de\u200bvice-info", "device-info"],
    ["T\u202aypeScript\u202c", "TypeScript"],
    ["C\u2063ommitlint", "Commitlint"],
    ["Re\u0301sume\u0301", "R\u00e9sum\u00e9"],
    ["obj\ufffcect", "object"],
  ])("cleans %p to %p", (input, expected) => {
    expect(plainText(input)).toBe(expected);
  });

  it("keeps visible text, other scripts, and their combining marks", () => {
    expect(plainText("Café · naïve — 50%")).toBe("Café · naïve — 50%");
    expect(plainText("हरिदीप")).toBe("हरिदीप".normalize("NFC"));
  });

  it("cleans skills read from the file", () => {
    const r = parseResumeText("Sam\nsam@example.com\n\nSkills\nState ma\u200enagement, Cod\u2060ePush");
    expect(r.sections.skills).toEqual(["State management", "CodePush"]);
  });
});

describe("QA round 5", () => {
  describe("look-alike letters from the file", () => {
    const JAVA = "J\u0430v\u0430"; // Cyrillic а
    const TEXT = `Sam\nsam@example.com\n\nSkills\nReact, T\u0443peScript, Android and iOS builds, ${JAVA}, Spring Boot, Node.js`;

    it("imports them as plain Latin", () => {
      expect(parseResumeText(TEXT).sections.skills).toEqual(["React", "TypeScript", "Android and iOS builds", "Java", "Spring Boot", "Node.js"]);
    });

    it("keeps Java in Backend when the AI wrote it in Latin letters", () => {
      const ai = normalizeParsedResume({
        skillGroups: [
          { title: "Frontend", skills: ["React", "TypeScript", "Android and iOS builds"] },
          { title: "Backend", skills: ["Java", "Spring Boot", "Node.js"] },
        ],
      });
      const local = parseResumeText(TEXT);
      const r = groundImportedResume(ai, TEXT, local);
      expect(r.skillGroups!.find((g) => g.title === "Backend")!.skills).toEqual(["Java", "Spring Boot", "Node.js"]);
    });

    it("keeps Java in Backend when the file groups its skills", () => {
      const grouped = `Sam\nsam@example.com\n\nSkills\nFrontend: React\nBackend: ${JAVA}, Spring Boot`;
      expect(parseResumeText(grouped).skillGroups).toEqual([
        { title: "Frontend", skills: ["React"] },
        { title: "Backend", skills: ["Java", "Spring Boot"] },
      ]);
    });
  });

  describe("page numbers", () => {
    it.each(["1 / 4", "1/4", "Page 2", "Page 2 of 4", "page 3/4", "2 of 4", "- 2 -", "– 3 –", "  Pg. 2  "])(
      "drops a %p line",
      (footer) => {
        expect(withoutPageNumbers(`a\n${footer}\nb`)).toBe("a\nb");
      },
    );

    it.each(["Led a team of 4", "2018 – 2022", "Top 1 / 10 in class", "Page Builder plugin", "4 / 5 rating"])(
      "keeps %p",
      (line) => {
        // "4 / 5 rating" has words after it; only a bare "n / m" is a footer.
        expect(withoutPageNumbers(line)).toBe(line);
      },
    );

    it("keeps the footer out of the last skill group", () => {
      const r = parseResumeText(
        "Sam\nsam@example.com\n\nSkills\nDevOps: Docker, GitHub Actions, AI-assisted development (Cursor,\n1 / 4\nClaude Code)\nTesting: Jest",
      );
      expect(r.skillGroups).toEqual([
        { title: "DevOps", skills: ["Docker", "GitHub Actions", "AI-assisted development (Cursor, Claude Code)"] },
        { title: "Testing", skills: ["Jest"] },
      ]);
    });

    it("keeps the footer out when it lands at the end of a group", () => {
      const r = parseResumeText("Sam\nsam@example.com\n\nSkills\nDevOps: Docker, AI-assisted development (Cursor, Claude Code)\n1 / 4");
      expect(r.skillGroups![0].skills).toEqual(["Docker", "AI-assisted development (Cursor, Claude Code)"]);
    });
  });
});
