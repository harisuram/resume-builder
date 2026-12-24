import { useBuilderStore } from "../store";
import { parseResumeText } from "./heuristic";

const SAMPLE = `JORDAN LEE
you@example.com | +1 555-010-0199 | Austin, TX
linkedin.com/in/jordan | github.com/jordan

PROFESSIONAL SUMMARY
Backend engineer with 6 years building payments infrastructure.

WORK HISTORY
Software Engineer | Acme Corp | Jan 2020 – Present
- Shipped billing APIs

Intern, Brightline Analytics, Jun 2015 to Aug 2015
- Built a dashboard

ACADEMIC BACKGROUND
B.S. Computer Science, MIT, 2014 – 2018
GPA 3.8 / 4.0

TECHNICAL SKILLS
TypeScript, Go, PostgreSQL

LICENSES AND CERTIFICATIONS
AWS Certified Solutions Architect, Amazon, 2021

SPOKEN LANGUAGES
English – Native
Spanish (Professional)

INTERESTS
Chess, photography

VOLUNTEER EXPERIENCE
Habitat for Humanity — Crew lead, 2019
- Built housing
`;

describe("parseResumeText", () => {
  it("fills matching sections from synonym headings", () => {
    const parsed = parseResumeText(SAMPLE);
    expect(parsed.basicInfo.name).toMatch(/jordan lee/i);
    expect(parsed.basicInfo.email).toBe("you@example.com");
    expect(parsed.basicInfo.location).toMatch(/Austin/);
    expect(parsed.basicInfo.links.linkedin).toMatch(/linkedin.com\/in\/jordan/i);
    expect(parsed.sections.summary).toMatch(/Backend engineer/);
    expect(parsed.sections.experience?.[0]).toMatchObject({
      company: "Acme Corp",
      role: "Software Engineer",
      current: true,
    });
    expect(parsed.sections.internships?.[0].company).toBe("Brightline Analytics");
    expect(parsed.sections.education?.[0]).toMatchObject({ degree: "B.S. Computer Science", institution: "MIT" });
    expect(parsed.sections.skills).toEqual(expect.arrayContaining(["TypeScript", "Go", "PostgreSQL"]));
    expect(parsed.sections.certifications?.[0].name).toMatch(/AWS Certified/);
    expect(parsed.sections.languages?.map((l) => l.name)).toEqual(expect.arrayContaining(["English", "Spanish"]));
    expect(parsed.sections.hobbies).toEqual(expect.arrayContaining(["Chess", "photography"]));
    expect(parsed.sections.additional?.heading).toMatch(/volunteer/i);
    expect(parsed.filled).toEqual(
      expect.arrayContaining([
        "basicInfo",
        "summary",
        "experience",
        "internships",
        "education",
        "skills",
        "certifications",
        "languages",
        "hobbies",
        "additional",
      ]),
    );
  });
});


describe("resumes without bullet characters (Word lists, plain PDFs)", () => {
  const WORD_STYLE = `Daniel Okafor-Hale
Leeds, United Kingdom | daniel.okaforhale@example.com | +44 7700 900123 | danielokaforhale.example.com
EMPLOYMENT HISTORY
Clinical Pharmacist
Wrenfield Community Hospital, March 2021 - Present
Reviewed medication charts for 30 inpatients a day
Led antimicrobial stewardship rounds that reduced broad-spectrum use by 12%
Pharmacy Intern
Corvid Health Pharmacy, July 2019 - June 2020
Dispensed prescriptions under supervision
EDUCATION & TRAINING
University of Bradford
Master of Pharmacy (MPharm), 2015 - 2019
STRENGTHS
Clear communicator
Calm under pressure
VOLUNTEERING
Community Health Volunteer
Leeds Food Bank, 2018 - 2020
Ran monthly blood-pressure checks`;

  it("groups each role around its dates, with the lines after as bullets", () => {
    const { sections } = parseResumeText(WORD_STYLE);
    expect(sections.experience).toEqual([
      expect.objectContaining({
        role: "Clinical Pharmacist",
        company: "Wrenfield Community Hospital",
        startDate: "2021-03",
        current: true,
        bullets: [
          "Reviewed medication charts for 30 inpatients a day",
          "Led antimicrobial stewardship rounds that reduced broad-spectrum use by 12%",
        ],
      }),
    ]);
    // The intern role moves to Internships.
    expect(sections.internships?.[0]).toMatchObject({ role: "Pharmacy Intern", company: "Corvid Health Pharmacy" });
  });

  it("finds the school wherever it sits in the education lines", () => {
    expect(parseResumeText(WORD_STYLE).sections.education?.[0]).toMatchObject({
      institution: "University of Bradford",
      degree: "Master of Pharmacy (MPharm)",
    });
  });

  it("maps a Strengths heading to soft skills and keeps a volunteering entry's title", () => {
    const { sections } = parseResumeText(WORD_STYLE);
    expect(sections.softSkills).toEqual(["Clear communicator", "Calm under pressure"]);
    expect(sections.additional?.items[0]).toMatchObject({
      title: "Community Health Volunteer",
      subtitle: "Leeds Food Bank",
      bullets: ["Ran monthly blood-pressure checks"],
    });
  });

  it("keeps a one-line header ('Role | Company | Dates') and doesn't steal the bullet above it", () => {
    const { sections } = parseResumeText(`Sam Lee
sam@example.com
WORK EXPERIENCE
Engineer | Acme | Jan 2021 - Present
Built the billing service.
Analyst | Beta Corp | 2018 - 2020
Wrote reports`);
    expect(sections.experience?.map((e) => [e.role, e.company, e.bullets])).toEqual([
      ["Engineer", "Acme", ["Built the billing service."]],
      ["Analyst", "Beta Corp", ["Wrote reports"]],
    ]);
  });
});

describe("contact details", () => {
  it("doesn't mistake the email for a website, and finds the real one", () => {
    const { basicInfo } = parseResumeText(`Daniel Okafor-Hale
Leeds, United Kingdom | daniel.okaforhale@example.com | danielokaforhale.example.com
SKILLS
Audit`);
    expect(basicInfo.email).toBe("daniel.okaforhale@example.com");
    expect(basicInfo.links.portfolio).toBe("danielokaforhale.example.com");
  });

  it("rejoins a profile link the PDF wrapped at a hyphen", () => {
    const { basicInfo } = parseResumeText(`Priya Raghavan
Pune, Maharashtra | priya@example.com | linkedin.com/in/priya-raghavan-
sample
SKILLS
SQL`);
    expect(basicInfo.links.linkedin).toBe("linkedin.com/in/priya-raghavan-sample");
  });

  it("takes a one-word location like Singapore", () => {
    const { basicInfo } = parseResumeText(`Mei Tan
Singapore | mei@example.com | +65 8123 4567
SKILLS
Revit`);
    expect(basicInfo.location).toBe("Singapore");
  });
});

describe("more heading wordings", () => {
  it.each([
    ["Trainings & Certifications", "certifications"],
    ["Courses and Certifications", "certifications"],
    ["Academic Credentials", "education"],
    ["Educational Qualifications", "education"],
    ["Key Strengths", "softSkills"],
    ["Languages Known", "languages"],
    ["Awards & Honours", "additional"],
  ])("%s → %s", async (heading, key) => {
    const { resolveSectionHeading } = await import("./synonyms");
    expect(resolveSectionHeading(heading)).toBe(key);
  });
});

describe("grouped skills, without the AI pass", () => {
  const resume = (skills: string) => `PRIYA SHARMA
priya@example.com | +91 98765 43210 | Bengaluru

${skills}

EXPERIENCE
Software Engineer | Acme Corp | Jan 2021 – Present
- Built a design system`;

  it("reads 'Title: skill, skill' lines as titled groups, Tools line included", () => {
    const parsed = parseResumeText(resume("SKILLS\nFrontend: React, TypeScript, CSS\nBackend: Node.js, PostgreSQL\nTools: Git, Docker"));
    expect(parsed.skillGroups).toEqual([
      { title: "Frontend", skills: ["React", "TypeScript", "CSS"] },
      { title: "Backend", skills: ["Node.js", "PostgreSQL"] },
      { title: "Tools", skills: ["Git", "Docker"] },
    ]);
    expect(parsed.sections.skills).toEqual(["React", "TypeScript", "CSS", "Node.js", "PostgreSQL", "Git", "Docker"]);
    // No title glued onto a skill.
    expect(parsed.sections.skills?.some((skill) => skill.includes(":"))).toBe(false);
  });

  it("takes bulleted group lines, and 'Languages:' with programming languages as a group", () => {
    const parsed = parseResumeText(
      resume("TECHNICAL SKILLS\n• Languages: Python, Java, SQL\n• Frameworks: Django, Spring\n• Cloud & DevOps: AWS, Docker"),
    );
    expect(parsed.skillGroups?.map((group) => group.title)).toEqual(["Languages", "Frameworks", "Cloud & DevOps"]);
    expect(parsed.sections.languages).toBeUndefined();
  });

  it("still files 'Languages:' with proficiency levels as spoken languages", () => {
    const parsed = parseResumeText(resume("SKILLS\nFrontend: React, CSS\nLanguages: English (Native), Hindi (Fluent)"));
    expect(parsed.skillGroups).toEqual([{ title: "Frontend", skills: ["React", "CSS"] }]);
    expect(parsed.sections.languages).toEqual([
      { name: "English", level: "Native" },
      { name: "Hindi", level: "Fluent" },
    ]);
  });

  it("keeps skills no group names in an untitled group, so none are lost", () => {
    const parsed = parseResumeText(resume("SKILLS\nReact, Vue\nTools: Git, Docker"));
    expect(parsed.skillGroups).toEqual([
      { title: "Tools", skills: ["Git", "Docker"] },
      { title: "", skills: ["React", "Vue"] },
    ]);
  });

  it("leaves a flat skills list flat", () => {
    const parsed = parseResumeText(resume("SKILLS\nReact, TypeScript, CSS\nNode.js"));
    expect(parsed.sections.skills).toEqual(["React", "TypeScript", "CSS", "Node.js"]);
    expect(parsed.skillGroups).toBeUndefined();
  });

  it("keeps a one-line section's content ('Skills: React, Node, SQL') instead of dropping it", () => {
    const parsed = parseResumeText(resume("Skills: React, Node, SQL"));
    expect(parsed.sections.skills).toEqual(["React", "Node", "SQL"]);
    expect(parsed.skillGroups).toBeUndefined();
  });

  it("opens the builder's Skills in grouped mode, the same as an AI import", () => {
    useBuilderStore.getState().resetStore();
    useBuilderStore.getState().applyImportedResume(parseResumeText(resume("SKILLS\nFrontend: React, CSS\nTools: Git, Docker")));
    const state = useBuilderStore.getState();
    expect(state.skillsLayout).toBe("grouped");
    expect(state.skillGroups.map((group) => group.title)).toEqual(["Frontend", "Tools"]);
    expect(state.sections.skills).toEqual(["React", "CSS", "Git", "Docker"]);
    expect(state.getResumeData()).toMatchObject({ skillsLayout: "grouped" });
  });

  it("adds a second skills block to the first instead of replacing it", () => {
    const parsed = parseResumeText(resume("SKILLS\nReact, CSS\n\nTECHNICAL SKILLS\nDocker, AWS"));
    expect(parsed.sections.skills).toEqual(["React", "CSS", "Docker", "AWS"]);
  });
});

describe("import parsing fixes", () => {
  it("never reads the end of the name line into Location", () => {
    const r = parseResumeText("Jamie Rivera\nAustin, TX | jamie@example.com\n\nSkills\nGo, Rust");
    expect(r.basicInfo.name).toBe("Jamie Rivera");
    expect(r.basicInfo.location).toBe("Austin, TX");
    const plain = parseResumeText("Priya Raman\nBengaluru\npriya@example.com\n\nSkills\nGo");
    expect(plain.basicInfo.location).not.toContain("Priya");
  });

  it("reads 'Role - Company, City' as role, company and location", () => {
    const r = parseResumeText(
      "Jamie Rivera\njamie@example.com\n\nExperience\nSenior Engineer - Acme Corp, Austin, TX\nJan 2020 – Present\n• Built the billing service",
    );
    expect(r.sections.experience?.[0]).toMatchObject({ role: "Senior Engineer", company: "Acme Corp", location: "Austin, TX" });
  });

  it("keeps a company's legal suffix, and a hyphenated title whole", () => {
    const r = parseResumeText(
      "Jamie Rivera\njamie@example.com\n\nExperience\nFront-end Engineer - Acme, Inc.\nJan 2020 – Present\n• Built the billing service",
    );
    expect(r.sections.experience?.[0]).toMatchObject({ role: "Front-end Engineer", company: "Acme, Inc." });
  });

  it("doesn't take a degree such as B.Pharm for a website", () => {
    const r = parseResumeText("Anita Rao\nB.Pharm | Hyderabad, Telangana | anita@example.com\n\nSkills\nGMP");
    expect(r.basicInfo.links.portfolio).toBeUndefined();
    const site = parseResumeText("Anita Rao\nanita.dev | anita@example.com\n\nSkills\nGMP");
    expect(site.basicInfo.links.portfolio).toBe("anita.dev");
  });

  it("doesn't take a grade or a lone letter for a field of study", () => {
    const r = parseResumeText(
      "Anita Rao\nanita@example.com\n\nEducation\nB.Tech, Osmania University, C\n2014 – 2018",
    );
    expect(r.sections.education?.[0].fieldOfStudy).toBeUndefined();
    expect(r.sections.education?.[0].institution).toBe("Osmania University");
  });

  it("skips a monogram above the name", () => {
    const r = parseResumeText("JR\nJamie Rivera\njamie@example.com\n\nSkills\nGo");
    expect(r.basicInfo.name).toBe("Jamie Rivera");
  });

  it("takes contact details from a labeled CV's Personal Information row", () => {
    const r = parseResumeText(
      "Jamie Rivera\nPersonal Information\nAustin, TX jamie@example.com\n+1 5125550100 linkedin.com/in/jamie-rivera\nSkills\nGo | AWS | Rust",
    );
    expect(r.basicInfo).toMatchObject({ email: "jamie@example.com", location: "Austin, TX" });
    expect(r.basicInfo.links.linkedin).toBe("linkedin.com/in/jamie-rivera");
    // Skills drawn as separate chips stay separate.
    expect(r.sections.skills).toEqual(["Go", "AWS", "Rust"]);
  });
});
