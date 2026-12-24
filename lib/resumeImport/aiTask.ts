/** The resume-import request, shared by the server's free chain and the
 * browser's "own key" option. */

import { readJsonAnswer, type AiTask } from "../aiTasks";
import { normalizeParsedResume, type ImportedResume } from "./normalize";

export const IMPORT_SYSTEM_PROMPT = `You extract structured resume data. Never invent employers, titles, dates, skills, or facts that are not in the input. Omit empty fields. Return strict JSON with this shape:
{
  "basicInfo": {
    "name": "",
    "email": "",
    "phone": "",
    "phoneCountryCode": "+1",
    "location": "",
    "links": { "linkedin": "", "github": "", "portfolio": "" }
  },
  "summary": "",
  "keyAchievements": ["..."],
  "experience": [{"company":"","role":"","location":"","startDate":"YYYY-MM","endDate":"YYYY-MM","current":false,"bullets":["..."]}],
  "internships": [{"company":"","role":"","location":"","startDate":"YYYY-MM","endDate":"YYYY-MM","current":false,"bullets":["..."]}],
  "partTime": [{"company":"","role":"","location":"","startDate":"YYYY-MM","endDate":"YYYY-MM","current":false,"bullets":["..."]}],
  "education": [{"institution":"","degree":"","fieldOfStudy":"","startDate":"YYYY-MM","endDate":"YYYY-MM","current":false,"gpa":"","coursework":["..."]}],
  "projects": [{"name":"","description":"","link":"","technologies":["..."]}],
  "skills": ["..."],
  "skillGroups": [{"title":"","skills":["..."]}],
  "certifications": [{"name":"","issuer":"","date":"YYYY-MM"}],
  "patents": [{"title":"","number":"","date":"YYYY-MM","office":"","link":""}],
  "languages": [{"name":"","level":"Native|Fluent|Proficient|Advanced|Professional|Intermediate|Basic"}],
  "hobbies": ["..."],
  "softSkills": ["..."],
  "personalDetails": {"dateOfBirth":"YYYY-MM-DD","gender":"","maritalStatus":"","nationality":"","visaStatus":"","noticePeriod":""},
  "additional": {"heading":"","items":[{"title":"","subtitle":"","date":"","bullets":["..."]}]}
}

Map section headings by meaning, including synonyms:
- Work History, Employment, Professional Experience → experience
- Internships, Co-op, Industrial Training → internships
- Part-time, Campus jobs → partTime
- Academic Background, Qualifications → education
- Technical Skills, Core Competencies, Tools, Tech Stack, Programming Languages → skills
- If the skills are listed under sub-headings (e.g. "Frontend: React, CSS" / "Backend: Node, SQL"), also return skillGroups with one entry per sub-heading, keeping the original sub-heading as title; otherwise omit skillGroups. skills must still list every skill.
- Profile, About Me, Objective, Professional Summary → summary
- Achievements, Highlights, Accomplishments → keyAchievements
- Licenses, Certificates, Credentials → certifications
- Spoken Languages, Language Proficiency (not programming languages) → languages
- Interests, Activities → hobbies
- Interpersonal / People skills → softSkills
- Personal Details, Personal Information, Personal Particulars → personalDetails (only date of birth, gender, marital status, nationality, visa status / work permit, notice period; drop anything else there such as father's name)
- Volunteer, Publications, Awards, Affiliations, Research → additional (keep the original heading)

Split mixed work history: intern/co-op roles go in internships, part-time jobs in partTime, full-time in experience.
Copy text exactly as written. Every bullet is copied word for word and in full: never reword, shorten, summarize, merge, split, or reorder bullets. A bullet that wraps onto the next line is still one bullet.
If a job has an intro line or paragraph that isn't a bullet (e.g. "Builds the QR code lifecycle platform…"), keep it word for word as the job's first bullet.
If a job's bullets are grouped under sub-headings (e.g. a project or client name), keep each sub-heading as its own bullet, word for word, just before the bullets under it.
A job's city/country goes in location, not in company or role.
Keep each project's link (a URL or a bare domain like example.in) in link, even when it sits on the project's title line.
A project's technologies go in technologies: for a name like "Shop App (Next.js)", name is "Shop App" and technologies includes "Next.js".
Each skill is copied as written, one entry per skill: "Material UI (MUI)" is one skill, never "Material UI" and "MUI".
phone is digits only; phoneCountryCode is an E.164 dial code like "+1" or "+91".
An education entry with a single date (e.g. "B.Tech, 2018") gives it as endDate and omits startDate; use current:true only when it says Present or ongoing.
Dates are YYYY-MM when the resume gives a month, or YYYY when it gives only a year. Never add a month the resume doesn't state. Use current:true and omit endDate for ongoing roles.
A language level is the resume's own word when it is one of Native, Fluent, Proficient, Advanced, Professional, Intermediate, Basic; otherwise the closest of those.
Do not copy References.`;

export function parseImportedResumeContent(content: string | undefined): ImportedResume | null {
  const parsed = readJsonAnswer(content);
  if (!parsed) return null;
  const resume = normalizeParsedResume(parsed);
  return resume.filled.length > 0 ? resume : null;
}

export function importTask(text: string): AiTask<ImportedResume> {
  return {
    system: IMPORT_SYSTEM_PROMPT,
    user: `Resume text:\n${text}`,
    temperature: 0.1,
    maxTokens: 6000,
    // A whole resume is too personal to keep in the server's answer cache.
    cache: false,
    parse: parseImportedResumeContent,
  };
}
