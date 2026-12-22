/** Holds the AI's reading of a resume to what the file says. The model is
 * told to copy, not rewrite, but it still rewords points, picks a month for
 * a year-only date, swaps a language level for a near-synonym, and splits
 * "Material UI (MUI)" in two. Each of those is checked against the source
 * text (and the local parse, which copies the file verbatim) and put back. */

import type { Education, Experience, Language, Project, ResumeSections, SectionKey, SkillGroup } from "../types";
import { languageKey } from "../validation";
import { filledTargetsOf, parseLanguageLevel, plainText, type ImportedResume } from "./normalize";

const MONTH_NAMES = [
  ["jan", "january"],
  ["feb", "february"],
  ["mar", "march"],
  ["apr", "april"],
  ["may"],
  ["jun", "june"],
  ["jul", "july"],
  ["aug", "august"],
  ["sep", "sept", "september"],
  ["oct", "october"],
  ["nov", "november"],
  ["dec", "december"],
];

/** Lower case, dashes unified, everything that isn't a letter or digit a
 * single space: wording comparisons ignore layout and punctuation. */
function words(text: string): string {
  return plainText(text)
    .toLowerCase()
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/[^a-z0-9%$+#]+/g, " ")
    .trim();
}

/** Whether the file names this month of this year in any common form:
 * "Dec 2018", "December, 2018", "Dec '18", "12/2018", "2018-12". */
export function sourceHasMonth(source: string, yyyyMm: string): boolean {
  const [year, mm] = yyyyMm.split("-");
  const month = Number(mm);
  const names = MONTH_NAMES[month - 1];
  if (!names) return false;
  const yy = year.slice(2);
  const named = new RegExp(`\\b(?:${names.join("|")})\\.?[\\s,]*(?:${year}|['’]${yy})\\b`, "i");
  const numeric = new RegExp(`(?:\\b0?${month}\\s*[/.\\-]\\s*${year}\\b|\\b${year}\\s*[/.\\-]\\s*0?${month}\\b)`);
  return named.test(source) || numeric.test(source);
}

/** A month the file never gave is dropped back to the year it did give. */
export function groundMonth(value: string | undefined, source: string): string | undefined {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return value;
  if (sourceHasMonth(source, value)) return value;
  return new RegExp(`\\b${value.slice(0, 4)}\\b`).test(source) ? value.slice(0, 4) : value;
}

/** Whether `local` holds every point in `ai` and more text besides. */
function coversAndAdds(local: string[], ai: string[]): boolean {
  const localWords = local.map(words).join(" ");
  const aiWords = ai.map(words).join(" ");
  return ai.every((b) => localWords.includes(words(b))) && localWords.length > aiWords.length;
}

function sameJob(a: Experience, b: Experience): boolean {
  const company = words(a.company) && words(a.company) === words(b.company);
  const role = words(a.role) && words(a.role) === words(b.role);
  return Boolean(company && (role || !a.startDate || a.startDate.slice(0, 4) === b.startDate.slice(0, 4)));
}

function groundJobs(
  jobs: Experience[] | undefined,
  local: Experience[],
  source: string,
  sourceWords: string,
): { jobs: Experience[] | undefined; reworded: boolean } {
  if (!jobs) return { jobs, reworded: false };
  let reworded = false;
  const grounded = jobs.map((job) => {
    const match = local.find((l) => sameJob(job, l));
    const faithful = job.bullets.every((b) => sourceWords.includes(words(b)));
    let bullets = job.bullets;
    if (!faithful) {
      // The local parse copies the file's own lines; prefer them.
      if (match && match.bullets.length) bullets = match.bullets;
      else reworded = true;
    } else if (match && coversAndAdds(match.bullets, job.bullets)) {
      // Word for word but missing a line the file has (an intro sentence,
      // a sub-heading): the local copy has everything.
      bullets = match.bullets;
    }
    const location = job.location || match?.location;
    return {
      ...job,
      ...(location ? { location } : {}),
      startDate: groundMonth(job.startDate, source) ?? "",
      endDate: groundMonth(job.endDate, source),
      bullets,
    };
  });
  return { jobs: grounded, reworded };
}

/** Education dates held to the file: the local parse read them straight
 * from the text (a range, or one date as both ends), so its dates win when it
 * has any for the same school. A single date the file shows as ongoing
 * ("2022 – Present") is left open. */
function groundEducation(items: Education[] | undefined, local: Education[], source: string): Education[] | undefined {
  return items?.map((e) => {
    const school = words(e.institution);
    const match = local.find((l) => school && words(l.institution) === school && (l.startDate || l.endDate));
    if (match) return { ...e, startDate: match.startDate, endDate: match.endDate };
    let startDate = groundMonth(e.startDate, source) ?? "";
    let endDate = groundMonth(e.endDate, source);
    if (startDate && startDate === endDate) {
      const year = startDate.slice(0, 4);
      const ongoing = new RegExp(`\\b${year}\\b[^\\n]{0,12}?(?:–|—|-|to)\\s*(?:present|current|now|ongoing|till date|date)\\b`, "i");
      if (ongoing.test(source)) endDate = undefined;
    }
    if (!startDate && endDate) startDate = endDate;
    return { ...e, startDate, endDate };
  });
}

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The level word the file puts next to a language ("English – Proficient",
 * "Hindi (Advanced)"), read the same way the local parse reads it. */
function groundLanguages(items: Language[] | undefined, local: Language[], source: string): Language[] | undefined {
  return items?.map((lang) => {
    const fromLocal = local.find((l) => languageKey(l.name) === languageKey(lang.name));
    if (fromLocal) return { ...lang, level: fromLocal.level };
    const m = new RegExp(`\\b${escapeRe(lang.name)}\\s*[-–—:(,]\\s*([A-Za-z][A-Za-z ]{1,30})`, "i").exec(source);
    if (!m) return lang;
    // parseLanguageLevel falls back to Professional for any word; only a
    // word that names a level ("Advanced", "Native") replaces the AI's.
    const word = m[1].trim();
    const level = parseLanguageLevel(word);
    return level === "Professional" && !/professional|working|\bb2\b/i.test(word) ? lang : { ...lang, level };
  });
}

/** "Material UI (MUI)" in the file's Skills list is one skill, even if the
 * model returned "Material UI" and "MUI" — or only one of them. Matched only
 * against the skills the local parse read from the Skills section itself:
 * searching the whole file turned "TypeScript" into a project title that
 * happened to say "(TypeScript)". With no local skills, the AI's stand. */
export function groundSkills(skills: string[], localSkills: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (skill: string) => {
    const key = skill.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(skill);
    }
  };
  const key = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const local = localSkills.map((written) => {
    const m = /^(.+?)\s*\(([^()]+)\)$/.exec(written.trim());
    return {
      written,
      outer: m ? key(m[1]) : key(written),
      inner: m ? m[2].split(/\s*,\s*/).map(key) : [],
    };
  });
  for (const skill of skills) {
    const k = key(skill);
    const exact = local.find((l) => key(l.written) === k);
    // The bracketed form ("MUI" → "Material UI (MUI)"), or the skill the
    // model split up at an "and", "&", "/" or comma ("Android" → "Android
    // and iOS builds") — whole parts only, so "React" never becomes "React
    // Native" and "Java" never "JavaScript".
    const bracketed = exact ?? local.find((l) => l.inner.length > 0 && (l.outer === k || l.inner.includes(k)));
    const split =
      bracketed ??
      local.find((l) => key(l.written).split(/\s+(?:and|&)\s+|\s*[/,]\s*/).length > 1 && key(l.written).split(/\s+(?:and|&)\s+|\s*[/,]\s*/).includes(k));
    push(split ? split.written : skill);
  }
  return out;
}

/** A project link the model left out ("privatepdf.in"), taken from the same
 * project in the local parse. */
function groundProjects(items: Project[] | undefined, local: Project[]): Project[] | undefined {
  return items?.map((project) => {
    if (project.link) return project;
    const name = words(project.name);
    const match = local.find((l) => {
      const other = words(l.name);
      return other && name && (other === name || other.startsWith(name) || name.startsWith(other));
    });
    return match?.link ? { ...project, link: match.link } : project;
  });
}

/** The AI's skill groups, held to the Skills section as the file wrote it:
 * each skill as written, nothing the file doesn't list, and every skill it
 * does list. One the model left out goes into the group of its neighbour in
 * the file's order ("Java" next to "Spring Boot", in Backend). */
export function groundSkillGroups(groups: SkillGroup[], localSkills: string[]): SkillGroup[] {
  const lower = (t: string) => t.trim().toLowerCase();
  const known = new Set(localSkills.map(lower));
  // Skills in some group. A skill may sit in several groups; only a repeat
  // inside one group is dropped.
  const placed = new Set<string>();
  const next = groups.map((g) => {
    const inGroup = new Set<string>();
    return {
      title: g.title,
      skills: groundSkills(g.skills, localSkills).filter((skill) => {
        const k = lower(skill);
        if (!known.has(k) || inGroup.has(k)) return false;
        inGroup.add(k);
        placed.add(k);
        return true;
      }),
    };
  });
  const groupOf = (skill: string) => next.find((g) => g.skills.some((s) => lower(s) === lower(skill)));
  const leftovers: string[] = [];
  localSkills.forEach((skill, i) => {
    if (placed.has(lower(skill))) return;
    // Nearest neighbour in the file that has a group: the one after it
    // first (a model that drops a skill most often drops a group's first
    // one), then the one before, then further out.
    const neighbours = [localSkills[i + 1], localSkills[i - 1], ...localSkills.slice(i + 2), ...localSkills.slice(0, Math.max(0, i - 1)).reverse()];
    for (const n of neighbours) {
      const g = n && groupOf(n);
      if (!g) continue;
      const at = g.skills.findIndex((s) => lower(s) === lower(n));
      g.skills.splice(n === localSkills[i + 1] ? at : at + 1, 0, skill);
      placed.add(lower(skill));
      return;
    }
    leftovers.push(skill);
  });
  const out = next.filter((g) => g.skills.length > 0);
  return leftovers.length ? [...out, { title: "", skills: leftovers }] : out;
}

const JOB_KEYS = ["experience", "internships", "partTime"] as const;

/** The AI's import with every field checked against the source text and the
 * local parse. Sections whose reworded points couldn't be recovered are
 * listed in `reworded`. */
export function groundImportedResume(ai: ImportedResume, sourceText: string, local: ImportedResume): ImportedResume {
  const source = plainText(sourceText);
  const sourceWords = words(source);
  const sections: Partial<ResumeSections> = { ...ai.sections };
  const reworded: SectionKey[] = [];
  const localJobs = JOB_KEYS.flatMap((k) => local.sections[k] ?? []);
  for (const key of JOB_KEYS) {
    const result = groundJobs(sections[key], localJobs, source, sourceWords);
    if (result.jobs) sections[key] = result.jobs;
    if (result.reworded) reworded.push(key);
  }
  if (sections.education) sections.education = groundEducation(sections.education, local.sections.education ?? [], source);
  if (sections.projects) sections.projects = groundProjects(sections.projects, local.sections.projects ?? []);
  if (sections.certifications) {
    sections.certifications = sections.certifications.map((c) => ({ ...c, date: groundMonth(c.date, source) ?? "" }));
  }
  if (sections.patents) sections.patents = sections.patents.map((p) => ({ ...p, date: groundMonth(p.date, source) }));
  if (sections.languages) sections.languages = groundLanguages(sections.languages, local.sections.languages ?? [], source);

  const localSkills = local.sections.skills ?? [];
  // Skills: the file's own Skills section, as the local parse read it,
  // whenever there is one. The model's reading only supplies groups the
  // local parse couldn't see, and can't drop, split, or invent a skill.
  let skillGroups = ai.skillGroups;
  if (localSkills.length) {
    const localGroups = local.skillGroups?.filter((g) => g.title.trim()) ?? [];
    if (localGroups.length) {
      skillGroups = local.skillGroups;
    } else if (skillGroups?.length) {
      skillGroups = groundSkillGroups(skillGroups, localSkills);
    } else {
      skillGroups = undefined;
    }
    sections.skills = skillGroups ? skillGroups.flatMap((g) => g.skills) : [...localSkills];
  }

  return {
    basicInfo: ai.basicInfo,
    sections,
    filled: filledTargetsOf(ai.basicInfo, sections),
    ...(skillGroups ? { skillGroups } : {}),
    ...(reworded.length ? { reworded } : {}),
  };
}
