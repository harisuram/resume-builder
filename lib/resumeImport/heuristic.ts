import { MAX_SKILL_GROUP_TITLE_LENGTH } from "../skillGroups";
import { MAX_CHIP_LENGTH } from "../validation";
import type { AdditionalItem, Education, Experience, Project, SkillGroup } from "../types";
import {
  clip,
  extractDateRangeFromLine,
  normalizeParsedResume,
  normalizePersonalDetails,
  parseLanguageLine,
  parseResumeMonth,
  plainText,
  splitChips,
  withoutPageNumbers,
  splitPhone,
  type ImportedResume,
} from "./normalize";
import { isLikelySectionHeading, resolveSectionHeading } from "./synonyms";

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?/i;
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_-]+\/?/i;
const URL_RE = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s|]*)?/i;
const SCHOOL_RE = /\b(?:university|college|institute|school|academy|polytechnic|conservatoire|iit|nit)\b/i;
// Within one line only ([ \t], not \s): across a line break it read the
// end of the name line into the location ("Rivera\nAustin, TX").
const LOCATION_RE = /\b([A-Z][A-Za-z.]+(?:,?[ \t]+[A-Z][A-Za-z.]+){0,2},[ \t]*(?:[A-Z]{2}|[A-Z][A-Za-z]+))\b/;

function linesOf(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\u00a0/g, " ").trimEnd())
    .map((line) => line.trim());
}

function isBullet(line: string): boolean {
  return /^([•●○◦▪▫–—\-*\u2022]|\d+[.)])\s+/.test(line);
}

function stripBullet(line: string): string {
  return line.replace(/^([•●○◦▪▫–—\-*\u2022]|\d+[.)])\s+/, "").trim();
}

interface SectionBlock {
  heading: string;
  body: string;
}

/** "Skills: React, Node" — a label with content on the same line. A URL's
 * scheme ("https://…") isn't a label. */
function splitInlineLabel(line: string): { label: string; content: string } | null {
  const at = line.indexOf(":");
  if (at <= 0) return null;
  const content = line.slice(at + 1).trim();
  if (!content || content.startsWith("//")) return null;
  return { label: line.slice(0, at).trim(), content };
}

/** Proficiency words that mark a "Languages:" line as spoken languages
 * rather than programming languages. */
const SPOKEN_LEVEL_RE =
  /\b(?:native|fluent|bilingual|mother tongue|professional working|full professional|intermediate|conversational|basic|beginner|elementary|limited working|proficien\w*|[abc][12])\b/i;

/** Inside Skills, "Tools: Git, Docker" or "Languages: Python, Java" names a
 * group of skills — not a new Tools or (spoken) Languages section. A
 * "Languages:" line with proficiency levels is still spoken languages. */
function isSkillGroupLine(line: string, inSection: string | null): boolean {
  if (inSection !== "skills") return false;
  const inline = splitInlineLabel(line);
  if (!inline) return false;
  const target = resolveSectionHeading(inline.label);
  if (target === "skills") return true;
  if (target === "languages") return !SPOKEN_LEVEL_RE.test(inline.content);
  return false;
}

function splitIntoSections(text: string): { header: string; blocks: SectionBlock[] } {
  const lines = linesOf(text);
  const headingAt: number[] = [];
  let inSection: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    if (isLikelySectionHeading(line) && resolveSectionHeading(line) !== "basicInfo" && !isSkillGroupLine(line, inSection)) {
      headingAt.push(i);
      inSection = resolveSectionHeading(line);
    }
  }
  if (headingAt.length === 0) {
    return { header: lines.join("\n"), blocks: [] };
  }
  const header = lines.slice(0, headingAt[0]).join("\n");
  const blocks: SectionBlock[] = [];
  for (let i = 0; i < headingAt.length; i++) {
    const start = headingAt[i];
    const end = i + 1 < headingAt.length ? headingAt[i + 1] : lines.length;
    // A one-line section ("Skills: React, Node") keeps what follows its
    // label: that text is the section, not part of the heading.
    const inline = splitInlineLabel(lines[start]);
    const rest = lines.slice(start + 1, end).join("\n");
    blocks.push({
      heading: inline ? inline.label : lines[start],
      body: (inline ? `${inline.content}\n${rest}` : rest).trim(),
    });
  }
  return { header, blocks };
}

/** Longest line taken as a skill group's title ("Frontend", "Cloud & DevOps"). */
const MAX_GROUP_TITLE_WORDS = 5;

/** Brackets still open at the end of `text` ("Firebase (Crashlytics,"). */
function openBrackets(text: string): number {
  let depth = 0;
  for (const ch of text) {
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
  }
  return depth;
}

function skillGroupLabel(line: string): { label: string; content: string } | null {
  const inline = splitInlineLabel(line);
  const titled =
    inline &&
    inline.label.length <= MAX_SKILL_GROUP_TITLE_LENGTH &&
    inline.label.split(/\s+/).length <= MAX_GROUP_TITLE_WORDS &&
    !inline.label.includes(",") &&
    openBrackets(inline.label) === 0;
  return titled ? inline : null;
}

/** A Skills body, with "Title: skill, skill" lines read as titled groups
 * and every other line as plain skills. A PDF wraps a long group onto more
 * lines; those are joined back onto it before splitting, so a skill split at
 * the wrap ("Firebase (Crashlytics, Cloud" / "Messaging, Analytics)",
 * "bundle" / "optimization") stays one skill and stays in its group. */
function parseSkillsBlock(body: string): { skills: string[]; groups: SkillGroup[] } {
  const lines = bodyLines(body).map(stripBullet).filter(Boolean);
  // Comma lists wrap; one-skill-per-line lists don't need joining.
  const listStyle = lines.some((line) => /[,;|•·]/.test(line));
  const entries: Array<{ title?: string; text: string }> = [];
  for (const line of lines) {
    const prev = entries[entries.length - 1];
    const prevText = prev?.text.trim() ?? "";
    const midList = prev && (openBrackets(prevText) > 0 || /[,;|&/(+-]$/.test(prevText));
    if (prev && midList) {
      // The list or bracket carries on: this line is the rest of it.
      prev.text = `${prevText} ${line}`;
      continue;
    }
    const label = skillGroupLabel(line);
    if (label) {
      entries.push({ title: label.label, text: label.content });
      continue;
    }
    if (prev && listStyle && (prev.title !== undefined || /^[a-z]/.test(line))) {
      // A group's wrapped line, ending mid-skill ("… React" / "Hooks, …"):
      // in a titled group the list would otherwise have its own title.
      prev.text = `${prevText} ${line}`;
      continue;
    }
    entries.push({ text: line });
  }
  const groups: SkillGroup[] = [];
  const skills: string[] = [];
  for (const entry of entries) {
    const items = splitChips(entry.text, MAX_CHIP_LENGTH);
    if (entry.title !== undefined && items.length) groups.push({ title: entry.title, skills: items });
    skills.push(...items);
  }
  // Every skill, grouped or not. When there are groups, normalizeParsedResume
  // rebuilds this list from them, with ungrouped skills in a last, untitled
  // group — the same shape the AI pass produces.
  return { skills, groups };
}

/** A link the PDF wrapped at a hyphen or slash ("linkedin.com/in/jane-" then
 * "doe" on the next line) is one link again. */
function joinWrappedLinks(text: string): string {
  return text.replace(/((?:linkedin\.com\/in\/|github\.com\/|https?:\/\/)\S*[-/_])\n(?=[A-Za-z0-9])/gi, "$1");
}

/** A short contact-line piece that's plain words — "Singapore", "Leeds, UK" —
 * for locations LOCATION_RE's "City, Region" shape misses. */
function fallbackLocation(pieces: string[], name: string): string {
  for (const piece of pieces) {
    const text = piece.trim();
    if (!text || text === name || text.length > 40) continue;
    if (EMAIL_RE.test(text) || URL_RE.test(text) || findPhone(text) || /\d/.test(text)) continue;
    if (resolveSectionHeading(text)) continue;
    if (/^[A-Z][A-Za-z.' -]*(?:,\s*[A-Z][A-Za-z.' -]*)*$/.test(text)) return text;
  }
  return "";
}

function extractContact(rawHeader: string): ImportedResume["basicInfo"] {
  const header = joinWrappedLinks(rawHeader);
  const emailMatch = header.match(EMAIL_RE);
  const linkedinMatch = header.match(LINKEDIN_RE);
  const githubMatch = header.match(GITHUB_RE);
  // Emails out first: "jane.doe@example.com" otherwise reads as the website
  // "jane.doe". Then the first remaining URL that isn't LinkedIn/GitHub.
  const withoutEmails = header.replace(new RegExp(EMAIL_RE.source, "gi"), " ");
  let portfolio: string | undefined;
  // LINK_RE, not URL_RE: a portfolio needs a real domain ending, so a
  // degree such as "B.Pharm" or "M.Tech" next to the name isn't a website.
  for (const match of withoutEmails.matchAll(new RegExp(LINK_RE.source, "gi"))) {
    if (LINKEDIN_RE.test(match[0]) || GITHUB_RE.test(match[0])) continue;
    if (NOT_LINKS.test(match[0])) continue;
    portfolio = match[0].replace(/[.,;]+$/, "");
    break;
  }

  const phoneMatch = findPhone(header);

  const headerLines = linesOf(header).filter(Boolean);
  let name = "";
  for (const [i, whole] of headerLines.slice(0, 6).entries()) {
    // "Jamie Rivera | github.com/jamie": the name is the piece before the link.
    const first = whole.split("|")[0].trim();
    const line = /\|/.test(whole) && !EMAIL_RE.test(first) && !/linkedin|github/i.test(first) ? first : whole;
    if (EMAIL_RE.test(line) || line.includes("linkedin") || line.includes("github")) continue;
    // A terminal prompt drawn above the name ("$ whoami").
    if (/^[$>#%]\s/.test(line)) continue;
    // A place set above the name (a contact column beside it, read first).
    if (LOCATION_RE.test(line) && LOCATION_RE.exec(line)?.[1] === line.split("|")[0].trim()) continue;
    // A monogram drawn in place of a photo ("JÁ") above the name.
    if (/^\p{Lu}{1,3}$/u.test(line) && headerLines[i + 1]) continue;
    if (findPhone(line)) continue;
    if (resolveSectionHeading(line)) continue;
    if (line.length < 2 || line.length > 80) continue;
    if (/https?:\/\//i.test(line)) continue;
    // A typing cursor drawn after the name ("Jamie Rivera_").
    name = clip((line.split("|")[0] ?? line).trim().replace(/_+$/, ""), 200);
    break;
  }
  // Location from a line (or a "|" piece of one) that isn't the name.
  const pieces = headerLines.flatMap((line) => line.split(/\s*[|•·]\s*/)).filter((piece) => piece.trim() && piece.trim() !== name);
  const locationMatch = pieces.map((piece) => piece.match(LOCATION_RE)).find(Boolean) ?? null;

  return {
    name,
    email: emailMatch ? emailMatch[0] : "",
    ...splitPhone(phoneMatch ?? ""),
    location: locationMatch
      ? locationMatch[1]
      : fallbackLocation(pieces, name),
    links: {
      linkedin: linkedinMatch?.[0],
      github: githubMatch?.[0],
      portfolio,
    },
  };
}

function findPhone(text: string): string | undefined {
  const matches = text.match(/(?:\+\d{1,3}[\s.-]*)?(?:\(?\d{2,4}\)?[\s.-]*){1,3}\d{3,4}/g) ?? [];
  for (const match of matches) {
    const digits = match.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) return match;
  }
  return undefined;
}

/** A line the PDF wrapped out of the bullet above it: it starts in lower
 * case, or the bullet above runs long without ending its sentence. Short
 * unpunctuated bullets aren't extended — the next line is more likely a
 * sub-heading or a new entry. Dated lines never continue a bullet. */
function continuesBullet(prev: string, line: string): boolean {
  if (!line || isBullet(line) || extractDateRangeFromLine(line)) return false;
  if (/^[a-z(]/.test(line)) return true;
  return stripBullet(prev).length >= 60 && !/[.!?:;]$/.test(prev);
}

/** Joins wrapped bullet lines back onto their bullet, so a two-line point
 * isn't cut off at the wrap (and its second line read as a new entry). */
export function joinWrappedBullets(lines: string[]): string[] {
  const out: string[] = [];
  let inBullet = false;
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (inBullet && prev !== undefined && continuesBullet(prev, line)) {
      out[out.length - 1] = `${prev} ${line}`;
      continue;
    }
    out.push(line);
    inBullet = isBullet(line);
  }
  return out;
}

/** After an entry's bullets, a plain short line starts the next entry only
 * when it looks like one: dated, followed by a dated line, or "Role | Company"
 * shaped. Otherwise it's a sub-heading inside the same entry ("Payments
 * Platform", then that project's bullets). */
function startsNextEntry(line: string, next: string | undefined): boolean {
  if (extractDateRangeFromLine(line)) return true;
  if (next && !isBullet(next) && extractDateRangeFromLine(next)) return true;
  return datedLineIsFullHeader(line);
}

function bodyLines(body: string): string[] {
  return linesOf(body).filter((line) => line.length > 0);
}

/** `subHeadings`: work history, where a short plain line after an entry's
 * points is a sub-heading inside it unless it looks like the next entry. In
 * other sections (projects, education) a short plain line after points is
 * the next entry's title, as before. `attach`: lines that always belong to
 * the entry above (a project's link on its own line). */
function splitEntries(
  body: string,
  { subHeadings = false, attach }: { subHeadings?: boolean; attach?: (line: string) => boolean } = {},
): string[] {
  const lines = joinWrappedBullets(linesOf(body));
  // Word bullets come from list numbering, so the text has no "•" — and
  // plenty of PDFs are the same. Without markers, group around the dated
  // lines instead of treating every line as its own entry.
  if (!lines.some(isBullet)) {
    const grouped = splitEntriesByDates(lines.filter(Boolean));
    if (grouped) return grouped;
  }
  const chunks: string[][] = [[]];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = chunks[chunks.length - 1];
    if (!line) {
      if (prev.length) chunks.push([]);
      continue;
    }
    const next = lines.slice(i + 1).find(Boolean);
    // A dated line right under an undated title ("Data Analyst" then "Beta
    // Labs, 2018 – 2019") finishes that entry's header, not a new entry.
    const titleOnly = prev.length > 0 && prev.every((l) => !isBullet(l) && !extractDateRangeFromLine(l));
    const looksNew =
      prev.length > 0 &&
      !isBullet(line) &&
      !attach?.(line) &&
      ((Boolean(extractDateRangeFromLine(line)) && !titleOnly) ||
        (prev.some(isBullet) && line.length < 80 && (!subHeadings || startsNextEntry(line, next))));
    if (looksNew) chunks.push([line]);
    else prev.push(line);
  }
  return chunks.map((c) => c.join("\n")).filter(Boolean);
}

/** A dated line that already names the role and the company ("Engineer |
 * Acme | 2020 – 2022", "Engineer at Acme, 2020") heads its own entry; one
 * that only carries a company or school and the dates ("Acme, 2020 – 2022")
 * belongs with the title line just above it. */
function datedLineIsFullHeader(line: string): boolean {
  const rest = extractDateRangeFromLine(line)?.rest ?? line;
  const parts = rest.split(/\s*[|•·]\s*|\s+(?:at|@)\s+/i).map((p) => p.replace(/[,;–—-]+$/, "").trim()).filter(Boolean);
  return parts.length >= 2;
}

/** Entries from unmarked lines: each dated line anchors one entry, with its
 * title line above it and the lines after it as bullets. Null when there are
 * no dates to anchor on. */
function splitEntriesByDates(lines: string[]): string[] | null {
  const dated = lines.map((line, i) => (extractDateRangeFromLine(line) ? i : -1)).filter((i) => i >= 0);
  if (dated.length === 0) return null;
  const starts = dated.map((d, k) => {
    const floor = k === 0 ? 0 : dated[k - 1] + 1;
    if (datedLineIsFullHeader(lines[d]) || d - 1 < floor) return d;
    const above = lines[d - 1];
    // A long sentence above the dates is the previous entry's bullet.
    return above.length <= 80 && !/[.!?]$/.test(above) ? d - 1 : d;
  });
  // Anything before the first entry (rare) joins it.
  starts[0] = 0;
  return starts.map((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    const anchor = dated[k];
    return lines
      .slice(start, end)
      .map((line, j) => (start + j > anchor ? `• ${line}` : line))
      .join("\n");
  });
}

const DATE_RANGE_STRIP =
  /\s*((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{4}|\d{4})\s*(?:–|—|-|to)\s*(?:present|current|now|ongoing|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{4}|\d{4}).*$/i;

/** Whether the header lines so far already give both role and company
 * ("Engineer | Acme | 2020 –"): only then is a short line under them a
 * sub-heading rather than the rest of the header ("Acme, Austin"). */
function namesRoleAndCompany(headers: string[]): boolean {
  return datedLineIsFullHeader(headers.join(" | "));
}

/** A sentence, not a header fragment: long, or many words, or ending like
 * one. "Recykal, Hyderabad" isn't; "Builds the QR code lifecycle…" is. */
function isProse(line: string): boolean {
  return line.length >= 50 || line.split(/\s+/).length >= 7 || /[.!?…]$/.test(line);
}

/** A plain sentence wrapped onto the next line: that line starts in lower
 * case, or the sentence above runs long without ending. */
function continuesPlainLine(prev: string, line: string): boolean {
  if (/^[a-z(]/.test(line)) return true;
  return prev.length >= 60 && !/[.!?:;…]$/.test(prev);
}

function parseExperienceBlock(block: string): Experience | null {
  const lines = bodyLines(block);
  if (!lines.length) return null;
  const bullets: string[] = [];
  const headers: string[] = [];
  let datedHeader = false;
  // Whether the last point came from a plain line (an intro sentence), so a
  // wrapped second line of it joins it instead of standing alone.
  let lastWasPlain = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isBullet(line)) {
      bullets.push(stripBullet(line));
      lastWasPlain = false;
      continue;
    }
    const prev = bullets[bullets.length - 1];
    if (lastWasPlain && prev !== undefined && !extractDateRangeFromLine(line) && continuesPlainLine(prev, line)) {
      bullets[bullets.length - 1] = `${prev} ${line}`;
      continue;
    }
    // A plain line among the points — or after the dated header, when it's
    // the intro sentence ("Builds the QR code lifecycle…") or a sub-heading
    // just above the first point — is content: kept as its own line, where
    // it was, rather than merged into the header or dropped.
    const content =
      bullets.length > 0 ||
      (datedHeader &&
        !extractDateRangeFromLine(line) &&
        (isProse(line) || (lines[i + 1] !== undefined && isBullet(lines[i + 1]) && namesRoleAndCompany(headers))));
    if (content) {
      bullets.push(line);
      lastWasPlain = true;
    } else {
      headers.push(line);
      if (extractDateRangeFromLine(line)) datedHeader = true;
    }
  }
  const headerText = headers.join(" | ");
  const dates = extractDateRangeFromLine(headerText) ?? extractDateRangeFromLine(block);
  const rest = dates?.rest || headerText;
  const parts = rest
    .split(/\s*[|•·]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let role = "";
  let company = "";
  let location = "";
  if (parts.length >= 2) {
    role = parts[0];
    company = parts[1];
    // "Role | Company | City, Country": the third part, when it reads as a
    // place rather than more title text.
    if (parts[2] && !/\d/.test(parts[2]) && parts[2].length <= 60) location = parts[2];
  } else if (parts.length === 1) {
    const at = /^(.*?)\s+(?:at|@)\s+(.*)$/i.exec(parts[0]);
    // A spaced hyphen counts too ("Role - Company, City"); "Front-end" doesn't.
    const dash = /^(.*?)\s+[-–—]\s+(.*)$/.exec(parts[0]);
    const comma = parts[0].split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
    if (at) {
      role = at[1];
      company = at[2];
    } else if (dash) {
      role = dash[1];
      company = dash[2];
    } else if (comma.length >= 2) {
      role = comma[0];
      company = comma[1];
    } else if (headers.length >= 2) {
      role = headers[0];
      company = headers[1].replace(DATE_RANGE_STRIP, "").trim();
    } else {
      role = parts[0];
    }
  }
  // "Role - Company, City": the company is what's before the first comma,
  // the place after it.
  if (!location && company.includes(",")) {
    const [first, ...place] = company.split(/\s*,\s*/);
    const where = place.join(", ").trim();
    const corporate = /^(inc|llc|ltd|limited|pvt|private|plc|llp|gmbh|corp|corporation|co|s\.?a|ag|bv|pty)\b\.?/i.test(where);
    if (first && where && !corporate && !/\d/.test(where) && where.length <= 60 && /^\p{Lu}/u.test(where)) {
      company = first;
      location = where;
    }
  }
  role = clip(role.replace(/[,;–—-]+$/, "").trim(), 200);
  company = clip(company.replace(/[,;–—-]+$/, "").trim(), 200);
  if (!role && !company) return null;
  return {
    company: company || role,
    role: role || company,
    ...(location ? { location: clip(location, 200) } : {}),
    startDate: dates?.startDate ?? "",
    endDate: dates?.current ? undefined : dates?.endDate,
    current: dates?.current || undefined,
    bullets: bullets.map((b) => clip(b, 400)).filter(Boolean),
  };
}

const SINGLE_DATE_RE =
  /(?:^|[\s|,•(])((?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+)?(?:19[5-9]\d|20\d\d))(?=$|[\s|,•)])/i;

/** One date standing alone on a header line, and the line without it. */
function singleDate(line: string): { date: string; rest: string } | null {
  const m = SINGLE_DATE_RE.exec(line);
  if (!m) return null;
  const date = parseResumeMonth(m[1]);
  if (!date) return null;
  const rest = line
    .replace(m[1], " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\b(?:expected|graduated|graduation|class of)\s*:?\s*$/i, "")
    .replace(/\s*[|,•]\s*(?=[|,•]|$)/g, "")
    .replace(/^[\s|,•]+|[\s|,•]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return { date, rest };
}

function parseEducationBlock(block: string): Education | null {
  const lines = bodyLines(block);
  if (!lines.length) return null;
  const header = lines.filter((l) => !isBullet(l)).join(" | ");
  const range = extractDateRangeFromLine(header);
  // No range: a lone date ("B.Tech | IIT Bombay | 2018", "May 2018") is
  // when the degree was finished. normalizeEducation prints it once.
  const single = range ? null : singleDate(header);
  const dates = range ?? (single ? { endDate: single.date, rest: single.rest } : null);
  const rest = (dates?.rest || header).replace(/\s+/g, " ").trim();
  const gpaMatch = rest.match(/gpa[:\s]*([\d.]+(?:\s*\/\s*[\d.]+)?)/i);
  const withoutGpa = rest.replace(/gpa[:\s]*[\d.]+(?:\s*\/\s*[\d.]+)?/i, "").trim();
  const parts = withoutGpa
    .split(/\s*[|,•]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let institution = "";
  let degree = "";
  let fieldOfStudy: string | undefined;
  // Whichever part names a school is the institution, wherever it sits —
  // "University of X | B.Sc." and "B.Sc., University of X" both occur.
  const schoolAt = parts.findIndex((p) => SCHOOL_RE.test(p));
  if (parts.length >= 2 && schoolAt > 0) {
    institution = parts[schoolAt];
    const others = parts.filter((_, i) => i !== schoolAt);
    degree = others[0];
    fieldOfStudy = others[1];
  } else if (parts.length >= 2 && schoolAt === 0) {
    institution = parts[0];
    degree = parts[1];
    fieldOfStudy = parts[2];
  } else if (parts.length >= 2) {
    degree = parts[0];
    institution = parts[1];
    fieldOfStudy = parts[2];
  } else if (parts.length === 1) {
    const at = /^(.*?)\s+(?:at|from)\s+(.*)$/i.exec(parts[0]);
    if (at) {
      degree = at[1];
      institution = at[2];
    } else {
      institution = parts[0];
    }
  }
  const coursework = lines.filter(isBullet).flatMap((l) => splitChips(stripBullet(l), MAX_CHIP_LENGTH));
  // A one-letter or grade-like part ("C", "A+", "B-") is a grade or a stray
  // piece of a list, never a field of study.
  if (fieldOfStudy && (fieldOfStudy.replace(/[^\p{L}]/gu, "").length < 2 || /^[A-F][+-]?$/i.test(fieldOfStudy.trim()))) {
    fieldOfStudy = undefined;
  }
  institution = clip(institution, 200);
  degree = clip(degree, 200);
  if (!institution && !degree) return null;
  // "2022 – Present" stays open: normalizeEducation reads `current`.
  const entry: Education & { current?: boolean } = {
    ...(range?.current ? { current: true } : {}),
    institution: institution || degree,
    degree: degree || institution,
    fieldOfStudy: fieldOfStudy ? clip(fieldOfStudy, 200) : undefined,
    startDate: dates?.startDate ?? "",
    endDate: dates?.endDate,
    gpa: gpaMatch?.[1],
    coursework: coursework.length ? coursework : undefined,
  };
  return entry;
}

/** A web address as resumes write one: with a scheme or www., or a domain
 * ending in a real top-level domain. Stricter than URL_RE, which also reads
 * tool names like "Next.js" or "Node.js" as addresses. */
const LINK_RE =
  /(?<![@\w.])(?:https?:\/\/[^\s|,;()]+|www\.[^\s|,;()]+|(?:[a-z0-9-]+\.)+(?:com|in|io|dev|app|co|org|net|me|ai|xyz|so|site|tech|page|uk|us|ca|de|online|store|blog|info|live|cloud|vercel\.app|netlify\.app)(?:\/[^\s|,;()]*)?)(?![\w@])/i;
const NOT_LINKS = /^(?:asp|vb|ado)\.net$/i;

function findLink(line: string): string | undefined {
  const m = LINK_RE.exec(line);
  if (!m || NOT_LINKS.test(m[0])) return undefined;
  return m[0].replace(/[.,;:]+$/, "");
}

/** The line without its link and the separator that joined it ("Name |
 * link", "Name — link", "Live: link"). */
function withoutLink(line: string, link: string): string {
  return line
    .replace(link, "")
    .replace(/\s*(?:live|demo|link|url|website|site)\s*:\s*$/i, "")
    .replace(/\s*[|•·–—-]\s*$/, "")
    .replace(/^\s*[|•·–—-]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A line that's only a link (or "Live: link"). */
function isLinkOnly(line: string): boolean {
  const link = findLink(line);
  return Boolean(link && !withoutLink(line, link));
}

const TECH_LINE_RE = /^(?:tech(?:nologies)?(?:\s+stack)?|stack|tools|built with)\b\s*:?\s*/i;

function parseProjectBlock(block: string): Project | null {
  const lines = bodyLines(block);
  if (!lines.length) return null;
  // The project's link can sit on the title line, its own line, or after the
  // points; it's taken out of wherever it is.
  let link: string | undefined;
  const cleaned: string[] = [];
  for (const line of lines) {
    const found = link ? undefined : findLink(isBullet(line) ? stripBullet(line) : line);
    if (!found) {
      cleaned.push(line);
      continue;
    }
    link = found;
    const rest = withoutLink(line, found);
    if (rest && !(isBullet(line) && !stripBullet(rest).trim())) cleaned.push(rest);
  }
  const bullets = cleaned.filter(isBullet).map((l) => stripBullet(l)).filter(Boolean);
  const headers = cleaned.filter((l) => !isBullet(l));
  const name = clip(headers[0] ?? "", 200);
  const techLine = headers.slice(1).find((h) => TECH_LINE_RE.test(h));
  const description = clip(bullets.join(" ") || headers.slice(1).filter((h) => h !== techLine).join(" "), 600);
  if (!name && !description) return null;
  return {
    name: name || "Project",
    description: description || name,
    link,
    technologies: techLine ? splitChips(techLine.replace(TECH_LINE_RE, ""), MAX_CHIP_LENGTH) : undefined,
  };
}

function parseAdditionalBlock(heading: string, body: string): AdditionalItem[] {
  return splitEntries(body).map((entry) => {
    const lines = bodyLines(entry);
    const bullets = lines.filter(isBullet).map((l) => stripBullet(l));
    const headers = lines.filter((l) => !isBullet(l));
    const datedAt = headers.findIndex((h) => extractDateRangeFromLine(h));
    const dates = datedAt >= 0 ? extractDateRangeFromLine(headers[datedAt]) : null;
    const clean = (text: string) => text.replace(/[,;–—-]+$/, "").trim();
    // "Volunteer\nFood Bank, 2018 – 2020": the first line is the title and the
    // dated line (without its dates) the subtitle.
    const title = clip(clean(datedAt > 0 ? headers[0] : dates?.rest || headers[0] || heading), 200);
    const subtitle = datedAt > 0 ? clean(dates?.rest ?? "") : headers[1] && headers[1] !== headers[0] ? headers[1] : "";
    return {
      title,
      subtitle: subtitle ? clip(subtitle, 200) : undefined,
      date: dates?.startDate ?? parseResumeMonth(headers.find((h) => parseResumeMonth(h) || "") ?? ""),
      bullets: bullets.map((b) => clip(b, 400)),
    };
  }).filter((item) => item.title);
}

/** Local, Groq-free parse used as the baseline (and as a fallback). */
export function parseResumeText(text: string): ImportedResume {
  const { header, blocks } = splitIntoSections(withoutPageNumbers(plainText(text)));
  const basicInfo = extractContact(header);
  // A labeled CV keeps email, phone and links under its "Personal
  // Information" (or "Contact") label rather than under the name: take what
  // the header lacks from there.
  for (const block of blocks) {
    if (resolveSectionHeading(block.heading) !== "personalDetails") continue;
    const found = extractContact(`-\n${block.body}`);
    basicInfo.email ||= found.email;
    if (!basicInfo.phone && found.phone) Object.assign(basicInfo, { phone: found.phone, phoneCountryCode: found.phoneCountryCode });
    basicInfo.location ||= found.location;
    basicInfo.links = {
      linkedin: basicInfo.links.linkedin ?? found.links.linkedin,
      github: basicInfo.links.github ?? found.links.github,
      portfolio: basicInfo.links.portfolio ?? found.links.portfolio,
    };
  }
  // An email, LinkedIn or GitHub address can't be mistaken for anything
  // else: when the header has none, take the first anywhere. (A wrapped
  // contact line can land below a column's first heading in a two-column
  // PDF.)
  const whole = joinWrappedLinks(text);
  basicInfo.email ||= whole.match(EMAIL_RE)?.[0] ?? "";
  basicInfo.links = {
    ...basicInfo.links,
    linkedin: basicInfo.links.linkedin ?? whole.match(LINKEDIN_RE)?.[0],
    github: basicInfo.links.github ?? whole.match(GITHUB_RE)?.[0],
  };
  const imported: ImportedResume = { basicInfo, sections: {}, filled: [] };
  const skillGroups: SkillGroup[] = [];

  for (const block of blocks) {
    const resolved = resolveSectionHeading(block.heading);
    if (resolved === "skip") continue;
    if (!resolved || resolved === "basicInfo") {
      const items = parseAdditionalBlock(block.heading.replace(/:$/, ""), block.body);
      if (items.length) {
        const existing = imported.sections.additional;
        imported.sections.additional = {
          heading: existing?.heading || clip(block.heading.replace(/:$/, ""), 200),
          items: [...(existing?.items ?? []), ...items].slice(0, 16),
        };
      }
      continue;
    }
    switch (resolved) {
      case "summary": {
        const summary = clip(block.body.replace(/\n+/g, " "), 800);
        if (summary) imported.sections.summary = summary;
        break;
      }
      case "keyAchievements": {
        const items = joinWrappedBullets(bodyLines(block.body)).map((l) => clip(stripBullet(l), 400)).filter(Boolean);
        if (items.length) imported.sections.keyAchievements = items;
        break;
      }
      case "skills": {
        // Skills can arrive in more than one block (a second "Technical
        // Skills" heading); each adds to the list rather than replacing it.
        const { skills, groups } = parseSkillsBlock(block.body);
        if (skills.length) imported.sections.skills = [...(imported.sections.skills ?? []), ...skills];
        skillGroups.push(...groups);
        break;
      }
      case "personalDetails": {
        const details = normalizePersonalDetails(block.body);
        if (details) imported.sections.personalDetails = details;
        break;
      }
      case "hobbies":
      case "softSkills": {
        const items = splitChips(block.body.replace(/\n/g, ", "), MAX_CHIP_LENGTH);
        if (items.length) imported.sections[resolved] = items;
        break;
      }
      case "experience":
      case "internships":
      case "partTime": {
        const items = splitEntries(block.body, { subHeadings: true })
          .map(parseExperienceBlock)
          .filter((item): item is Experience => Boolean(item));
        if (items.length) imported.sections[resolved] = items;
        break;
      }
      case "education": {
        const items = splitEntries(block.body)
          .map(parseEducationBlock)
          .filter((item): item is Education => Boolean(item));
        if (items.length) imported.sections.education = items;
        break;
      }
      case "projects": {
        const items = splitEntries(block.body, { attach: isLinkOnly })
          .map(parseProjectBlock)
          .filter((item): item is Project => Boolean(item));
        if (items.length) imported.sections.projects = items;
        break;
      }
      case "certifications": {
        const items = splitEntries(block.body).map((entry) => {
          const line = bodyLines(entry).filter((l) => !isBullet(l)).join(" | ");
          const dates = extractDateRangeFromLine(line);
          const rest = (dates?.rest || line).split(/\s*[|,–—]\s*/).map((p) => p.trim()).filter(Boolean);
          const name = clip(rest[0] ?? "", 200);
          const issuer = clip(rest[1] ?? rest[0] ?? "", 200);
          if (!name) return null;
          return { name, issuer: issuer || name, date: dates?.startDate ?? parseResumeMonth(rest[2]) ?? "" };
        }).filter((item): item is NonNullable<typeof item> => Boolean(item));
        if (items.length) imported.sections.certifications = items;
        break;
      }
      case "patents": {
        const items = splitEntries(block.body).map((entry) => {
          const line = bodyLines(entry)[0] ?? "";
          const title = clip(line.split(/[|,–—]/)[0] ?? "", 200);
          if (!title) return null;
          const number = line.match(/\b((?:US|EP|WO)\s*\d[\d,]+)\b/i)?.[1];
          return { title, number };
        }).filter((item): item is NonNullable<typeof item> => Boolean(item));
        if (items.length) imported.sections.patents = items;
        break;
      }
      case "languages": {
        const items = bodyLines(block.body)
          .flatMap((l) => splitChips(stripBullet(l), 80))
          .map(parseLanguageLine)
          .filter((item): item is NonNullable<typeof item> => Boolean(item));
        if (items.length) imported.sections.languages = items;
        break;
      }
      case "additional": {
        const items = parseAdditionalBlock(block.heading.replace(/:$/, ""), block.body);
        if (items.length) {
          imported.sections.additional = {
            heading: clip(block.heading.replace(/:$/, ""), 200),
            items,
          };
        }
        break;
      }
    }
  }

  return normalizeParsedResume({
    basicInfo: imported.basicInfo,
    sections: imported.sections,
    ...(skillGroups.length ? { skillGroups } : {}),
  });
}
