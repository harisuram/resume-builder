/**
 * Bug 2: "Java" went missing from "Backend (working knowledge): Java, …"
 * because Java was also in Languages. Skills belong to their group, and the
 * same skill may sit in several groups; repeats are dropped only inside one
 * group. Covers the local parser, the AI path (normalizeParsedResume, which
 * /api/import runs), grounding, printing, and the store.
 */
import { groundSkillGroups } from "@/lib/resumeImport/ground";
import { parseResumeText } from "@/lib/resumeImport/heuristic";
import { normalizeParsedResume } from "@/lib/resumeImport/normalize";
import { flattenSkillGroups, reconcileSkillGroups, renderableSkillGroups } from "@/lib/skillGroups";
import { useBuilderStore } from "@/lib/store";

/** Groups the local parser reads from a Skills section. */
function groups(skillsSection: string) {
  return parseResumeText(`Sam Lee\nsam@example.com\n\nSKILLS\n${skillsSection}\n`).skillGroups ?? [];
}
const group = (all: { title: string; skills: string[] }[], title: string) => all.find((g) => g.title === title)?.skills;

describe("Bug 2 hypotheses: why Backend lost Java", () => {
  it("H1 bracketed label: the first item after 'Backend (working knowledge):' is kept", () => {
    expect(group(groups("Backend (working knowledge): Java, Spring Boot"), "Backend (working knowledge)")).toEqual(["Java", "Spring Boot"]);
  });

  it("H2 plain label: 'Backend: Java, Spring Boot' keeps Java", () => {
    expect(group(groups("Backend: Java, Spring Boot"), "Backend")).toEqual(["Java", "Spring Boot"]);
  });

  it("H3 cross-group de-duplication: Java in Languages and in Backend stays in both", () => {
    const g = groups("Languages: JavaScript (ES6+), TypeScript, Java\nBackend (working knowledge): Java, Spring Boot");
    expect(group(g, "Languages")).toEqual(["JavaScript (ES6+)", "TypeScript", "Java"]);
    expect(group(g, "Backend (working knowledge)")).toEqual(["Java", "Spring Boot"]);
  });
});

describe("skills-line parsing edge cases", () => {
  it("keeps commas inside brackets in one skill", () => {
    expect(group(groups("Mobile: React Native, Firebase (Crashlytics, Cloud Messaging, Analytics), Expo"), "Mobile")).toEqual([
      "React Native",
      "Firebase (Crashlytics, Cloud Messaging, Analytics)",
      "Expo",
    ]);
  });

  it("joins a group wrapped over three lines, including a wrap inside brackets", () => {
    const g = groups(
      "Backend (working knowledge): Java, Spring Boot, Spring Data JPA, Spring Security\n(JWT/OAuth2), SQL, Redis, Apache\nKafka, RabbitMQ, Liquibase\nTesting: Jest",
    );
    expect(group(g, "Backend (working knowledge)")).toEqual([
      "Java",
      "Spring Boot",
      "Spring Data JPA",
      "Spring Security (JWT/OAuth2)",
      "SQL",
      "Redis",
      "Apache Kafka",
      "RabbitMQ",
      "Liquibase",
    ]);
    expect(group(g, "Testing")).toEqual(["Jest"]);
  });

  it.each(["1 / 4", "Page 2 of 4"])("ignores a page footer (%s) between a group's lines", (footer) => {
    const g = groups(`DevOps & Workflow: Git, GitHub, Docker,\n${footer}\nSonarQube, Jira`);
    expect(group(g, "DevOps & Workflow")).toEqual(["Git", "GitHub", "Docker", "SonarQube", "Jira"]);
  });

  it("normalises U+2011 non-breaking hyphens", () => {
    expect(group(groups("Mobile: react\u2011native\u2011device\u2011info, CodePush"), "Mobile")).toEqual(["react-native-device-info", "CodePush"]);
  });

  it("drops a repeat inside one group only", () => {
    const g = groups("Frontend: React, Redux, react\nMobile: React, Expo");
    expect(group(g, "Frontend")).toEqual(["React", "Redux"]);
    expect(group(g, "Mobile")).toEqual(["React", "Expo"]);
  });
});

describe("the same skill in several groups, past the parser", () => {
  const LANGS = { title: "Languages", skills: ["TypeScript", "Java"] };
  const BACKEND = { title: "Backend (working knowledge)", skills: ["Java", "Spring Boot"] };

  it("AI path: normalizeParsedResume (what /api/import returns) keeps Java in both", () => {
    const r = normalizeParsedResume({ basicInfo: { name: "Sam" }, skillGroups: [LANGS, BACKEND] });
    expect(r.skillGroups).toEqual([LANGS, BACKEND]);
    expect(r.sections.skills).toEqual(["TypeScript", "Java", "Spring Boot"]);
  });

  it("grounding the AI's groups against the file keeps Java in both", () => {
    expect(groundSkillGroups([LANGS, BACKEND], ["TypeScript", "Java", "Spring Boot"])).toEqual([LANGS, BACKEND]);
  });

  it("printing shows Java in both groups", () => {
    expect(renderableSkillGroups({ skillsLayout: "grouped", skillGroups: [LANGS, BACKEND] })).toEqual([LANGS, BACKEND]);
  });

  it("switching list → groups keeps every group's own skills", () => {
    expect(reconcileSkillGroups(["TypeScript", "Java", "Spring Boot"], [LANGS, BACKEND])).toEqual([LANGS, BACKEND]);
  });

  it("the flat skills list still names each skill once", () => {
    expect(flattenSkillGroups([LANGS, BACKEND])).toEqual(["TypeScript", "Java", "Spring Boot"]);
  });

  it("the store keeps both groups as given", () => {
    useBuilderStore.getState().setSkillGroups([LANGS, BACKEND]);
    expect(useBuilderStore.getState().skillGroups).toEqual([LANGS, BACKEND]);
    useBuilderStore.getState().setSkillsLayout("list");
    useBuilderStore.getState().setSkillsLayout("grouped");
    expect(useBuilderStore.getState().skillGroups).toEqual([LANGS, BACKEND]);
  });
});
