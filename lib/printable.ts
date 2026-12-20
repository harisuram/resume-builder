import { getNavSectionOrder, getSectionMeta } from "./persona";
import type { BasicInfo, Education, Experience, ResumeData, SectionKey } from "./types";
import { getBasicInfoErrors, validateEndDate } from "./validation";

/**
 * What the preview and the PDF print. The forms keep every value as typed
 * (and flag it), but a value the form marks invalid never reaches the page:
 * otherwise the live preview shows a broken email or a backwards date range
 * as if it were fine, and the download would save it the same way.
 */

/** The sections whose entries carry a start/end date range. */
const DATED_SECTIONS = ["education", "experience", "internships", "partTime"] as const;
type DatedSection = (typeof DATED_SECTIONS)[number];

function hasBackwardsDates(item: Education | Experience, key: DatedSection): boolean {
  if (key !== "education" && (item as Experience).current) return false;
  return !validateEndDate(item.startDate ?? "", item.endDate ?? "").valid;
}

/** Basic info as printed: an invalid email, phone, or link is left off. Name
 * and location print as typed — their only errors are "empty" and "too long",
 * and blanking a name would leave the page without a header. Returns the same
 * object when nothing changes, so memoized renders stay put. */
export function printableBasicInfo(info: BasicInfo): BasicInfo {
  const errors = getBasicInfoErrors(info);
  const links = { ...info.links };
  let linksChanged = false;
  for (const key of ["linkedin", "github", "portfolio"] as const) {
    if (errors.links[key] && links[key]) {
      links[key] = "";
      linksChanged = true;
    }
  }
  const dropEmail = Boolean(errors.email && info.email);
  const dropPhone = Boolean(errors.phone && info.phone);
  if (!dropEmail && !dropPhone && !linksChanged) return info;
  return {
    ...info,
    email: dropEmail ? "" : info.email,
    phone: dropPhone ? "" : info.phone,
    links: linksChanged ? links : info.links,
  };
}

/** A backwards range (end before start) is dropped whole, not just its end
 * date. Keeping only the start would print something false: education with
 * no end date reads "2018 – Present", and a lone "Jan 2020" on a role reads
 * as a one-month job. No dates at all claims nothing until the user fixes it. */
function withoutBackwardsDates<T extends Education | Experience>(items: T[] | undefined, key: DatedSection): T[] | undefined {
  if (!Array.isArray(items) || !items.some((item) => hasBackwardsDates(item, key))) return items;
  return items.map((item) => {
    if (!hasBackwardsDates(item, key)) return item;
    const next = { ...item, startDate: "", endDate: "" };
    // Experience with no `current` flag and no end date reads as ongoing
    // (lib/date.ts isCurrentExperience) — pin it, so it doesn't print "Present".
    return key === "education" ? next : { ...next, current: false };
  });
}

/** The resume as the preview and the downloaded PDF print it. */
export function printableResume(data: ResumeData): ResumeData {
  const basicInfo = printableBasicInfo(data.basicInfo);
  let sections = data.sections;
  for (const key of DATED_SECTIONS) {
    const current = sections[key] as Array<Education | Experience> | undefined;
    const next = withoutBackwardsDates(current, key);
    if (next !== current) sections = { ...sections, [key]: next };
  }
  if (basicInfo === data.basicInfo && sections === data.sections) return data;
  return { ...data, basicInfo, sections };
}

/* ── Download gate ─────────────────────────────────────────────────────── */

const BASIC_FIELD_NAMES = {
  name: "name",
  email: "email",
  phone: "phone",
  location: "location",
  linkedin: "LinkedIn link",
  github: "GitHub link",
  portfolio: "portfolio link",
} as const;

export interface BasicInfoProblems {
  /** Required fields left empty, as printed in a sentence ("name"). */
  missing: string[];
  /** Fields filled in but invalid ("email", "LinkedIn link"). */
  invalid: string[];
}

export function basicInfoProblems(info: BasicInfo): BasicInfoProblems {
  const errors = getBasicInfoErrors(info);
  const missing: string[] = [];
  const invalid: string[] = [];
  const typed = { name: info.name, email: info.email, location: info.location };
  for (const key of ["name", "email", "location"] as const) {
    if (!errors[key]) continue;
    (typed[key].trim() ? invalid : missing).push(BASIC_FIELD_NAMES[key]);
  }
  if (errors.phone) invalid.push(BASIC_FIELD_NAMES.phone);
  for (const key of ["linkedin", "github", "portfolio"] as const) {
    if (errors.links[key]) invalid.push(BASIC_FIELD_NAMES[key]);
  }
  // Keep the form's field order: name, email, phone, location, links.
  const order = Object.values(BASIC_FIELD_NAMES) as string[];
  const byForm = (a: string, b: string) => order.indexOf(a) - order.indexOf(b);
  return { missing: missing.sort(byForm), invalid: invalid.sort(byForm) };
}

/** "a", "a and b", "a, b, and c". */
export function listPhrase(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/** Joins lower-case instructions into one sentence ending "to download.".
 * Clauses that already contain "and" are split by commas so the sentence
 * still parses. */
export function downloadSentence(clauses: readonly string[]): string | undefined {
  if (clauses.length === 0) return undefined;
  let body: string;
  if (clauses.length === 2 && clauses.some((c) => c.includes(" and "))) {
    body = `${clauses[0]}, and ${clauses[1]}`;
  } else {
    body = listPhrase(clauses);
  }
  return `${body.charAt(0).toUpperCase()}${body.slice(1)} to download.`;
}

/** The two instructions basic info can contribute ("add your name …",
 * "the email in Basic info" to fix), under the step's label. */
export function basicInfoClauses(info: BasicInfo, label: string): { add?: string; fix?: string } {
  const { missing, invalid } = basicInfoProblems(info);
  return {
    add: missing.length ? `add your ${listPhrase(missing)} in ${label}` : undefined,
    fix: invalid.length ? `the ${listPhrase(invalid)} in ${label}` : undefined,
  };
}

/** Why the resume can't be downloaded yet, naming every field that's wrong —
 * or undefined when it can. Blocks on exactly what printableResume would
 * drop (plus empty required basic info), so a download never silently omits
 * something the user typed. Skipped sections aren't printed, so don't block. */
export function resumeDownloadBlockedReason(
  data: Pick<ResumeData, "basicInfo" | "sections" | "sectionStatus" | "sectionOrder">,
): string | undefined {
  const basic = basicInfoClauses(data.basicInfo, "Basic info");
  const fixes: string[] = basic.fix ? [basic.fix] : [];
  const order = getNavSectionOrder(data.sectionOrder).filter((key): key is DatedSection =>
    (DATED_SECTIONS as readonly SectionKey[]).includes(key),
  );
  for (const key of order) {
    if (data.sectionStatus?.[key] === "skipped") continue;
    const items = data.sections[key] as Array<Education | Experience> | undefined;
    if (!Array.isArray(items)) continue;
    const count = items.filter((item) => hasBackwardsDates(item, key)).length;
    if (count > 0) fixes.push(`the ${count > 1 ? "end dates" : "end date"} in ${getSectionMeta(key).label}`);
  }
  const clauses: string[] = [];
  if (basic.add) clauses.push(basic.add);
  if (fixes.length) clauses.push(`fix ${listPhrase(fixes)}`);
  return downloadSentence(clauses);
}
