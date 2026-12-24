import { validateGrade } from "./grades";
import { GENDER_OPTIONS, MARITAL_STATUS_OPTIONS } from "./types";
import type {
  AdditionalItem,
  AdditionalSection,
  BasicInfo,
  Certification,
  Education,
  Experience,
  Language,
  Patent,
  PersonalDetails,
  Project,
  ResumeSections,
  SectionKey,
} from "./types";

/** Shared cap for names, titles, locations, and similar single-line fields. */
export const MAX_FIELD_LENGTH = 200;

/** Skills, hobbies, coursework, and other chips — short on purpose. */
export const MAX_CHIP_LENGTH = 80;

/** One experience / additional-section bullet. */
export const MAX_BULLET_LENGTH = 400;

/** Project write-up. */
export const MAX_DESCRIPTION_LENGTH = 600;

/** Professional summary. */
export const MAX_SUMMARY_LENGTH = 800;

/** E.164 allows up to 15 digits total (country code + subscriber number);
 * since the dial code is stored separately, the subscriber number alone is
 * capped well under that, with 7 as a floor beneath which no real phone
 * number falls. */
const PHONE_MIN_DIGITS = 7;
const PHONE_MAX_DIGITS = 15;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Domain(.tld) optionally followed by a path — covers bare domains
 * ("yourname.example.com") and full URLs ("https://linkedin.com/in/jordan") alike. */
const URL_PATTERN = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i;

const GPA_PATTERN = /^\d+(\.\d+)?(\s*\/\s*\d+(\.\d+)?)?$/;

export interface FieldValidation {
  valid: boolean;
  message?: string;
}

const ok: FieldValidation = { valid: true };

function tooLong(value: string, max = MAX_FIELD_LENGTH): FieldValidation | null {
  return value.length > max ? { valid: false, message: `Keep it under ${max} characters.` } : null;
}

function required(value: string, message: string, max = MAX_FIELD_LENGTH): FieldValidation {
  if (!value.trim()) return { valid: false, message };
  return tooLong(value, max) ?? ok;
}

function optionalText(value: string, max = MAX_FIELD_LENGTH): FieldValidation {
  if (!value.trim()) return ok;
  return tooLong(value, max) ?? ok;
}

function hasAnyError(errors: object): boolean {
  return Object.values(errors).some((value) => {
    if (Array.isArray(value)) return value.some(Boolean);
    return Boolean(value);
  });
}

export function validateName(value: string): FieldValidation {
  return required(value, "Enter your full name.");
}

export function validateEmail(value: string): FieldValidation {
  if (!value.trim()) return { valid: false, message: "Enter your email address." };
  const long = tooLong(value);
  if (long) return long;
  if (!EMAIL_PATTERN.test(value.trim())) return { valid: false, message: "Enter a valid email address." };
  return ok;
}

export function validateLocation(value: string): FieldValidation {
  return required(value, "Enter your city and state (or country).");
}

/** Strips everything but digits, and caps length as the user types — the
 * phone field only ever holds digits, with the dial code kept separately. */
export function sanitizePhoneDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, PHONE_MAX_DIGITS);
}

/** Phone is optional, but a partially-entered one still has to be a real
 * number: digits only, and long enough to be plausible. */
export function validatePhone(value: string): FieldValidation {
  if (!value) return ok;
  if (!/^\d+$/.test(value)) return { valid: false, message: "Numbers only — no spaces, dashes, or symbols." };
  if (value.length < PHONE_MIN_DIGITS) return { valid: false, message: `Enter at least ${PHONE_MIN_DIGITS} digits.` };
  if (value.length > PHONE_MAX_DIGITS) return { valid: false, message: `Enter at most ${PHONE_MAX_DIGITS} digits.` };
  return ok;
}

/** Every basic-info link is optional, but one that's filled in has to look
 * like an actual link. */
export function validateLink(value: string, label: string): FieldValidation {
  if (!value.trim()) return ok;
  const long = tooLong(value);
  if (long) return long;
  if (!URL_PATTERN.test(value.trim())) {
    return { valid: false, message: `Enter a valid ${label} link, like ${label.toLowerCase()}.com/you.` };
  }
  return ok;
}

export interface BasicInfoErrors {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  links: { linkedin?: string; github?: string; portfolio?: string };
}

export function getBasicInfoErrors(basicInfo: BasicInfo): BasicInfoErrors {
  return {
    name: validateName(basicInfo.name).message,
    email: validateEmail(basicInfo.email).message,
    phone: validatePhone(basicInfo.phone).message,
    location: validateLocation(basicInfo.location).message,
    links: {
      linkedin: validateLink(basicInfo.links.linkedin ?? "", "LinkedIn").message,
      github: validateLink(basicInfo.links.github ?? "", "GitHub").message,
      portfolio: validateLink(basicInfo.links.portfolio ?? "", "Portfolio").message,
    },
  };
}

/** True once every required field is filled in correctly and every optional
 * field is either empty or correct — the gate the wizard's Next button (and
 * the section nav's Complete badge) uses for basic info. */
export function isBasicInfoValid(basicInfo: BasicInfo): boolean {
  const errors = getBasicInfoErrors(basicInfo);
  return (
    !errors.name &&
    !errors.email &&
    !errors.phone &&
    !errors.location &&
    !errors.links.linkedin &&
    !errors.links.github &&
    !errors.links.portfolio
  );
}

const DATE_PARTS = /^(\d{4})(?:-(\d{2}))?/;

/** Whether `end` is earlier than `start`. Dates are "YYYY-MM" or a bare
 * "YYYY": the years decide first, and the months only when both dates have
 * one — so "2018" ends no earlier than "2018-05". Anything unparseable is
 * never called backwards. */
export function isDateBefore(end: string, start: string): boolean {
  const a = DATE_PARTS.exec(end.trim());
  const b = DATE_PARTS.exec(start.trim());
  if (!a || !b) return false;
  if (a[1] !== b[1]) return Number(a[1]) < Number(b[1]);
  return Boolean(a[2] && b[2]) && Number(a[2]) < Number(b[2]);
}

/** A warning, not an error, for a start date after the current month: it's
 * usually a typo for last year, but an offer accepted or a course starting
 * soon is real, so it never blocks. Year-only dates count from January. */
export function futureStartWarning(startDate: string, today: Date = new Date()): string | undefined {
  const m = DATE_PARTS.exec(startDate.trim());
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 1;
  const nowYear = today.getFullYear();
  const nowMonth = today.getMonth() + 1;
  if (year < nowYear || (year === nowYear && month <= nowMonth)) return undefined;
  return "This start date is in the future. Check the year, or keep it if you start then.";
}

export function validateEndDate(startDate: string, endDate: string): FieldValidation {
  if (!endDate) return ok;
  if (startDate && isDateBefore(endDate, startDate)) {
    return { valid: false, message: "End date cannot be before the start date." };
  }
  return ok;
}

export function validateGpa(value: string): FieldValidation {
  if (!value.trim()) return ok;
  const long = tooLong(value, 20);
  if (long) return long;
  if (!GPA_PATTERN.test(value.trim())) {
    return { valid: false, message: "Enter a GPA like 3.8 or 3.8 / 4.0." };
  }
  return ok;
}

export function validateChip(value: string, label = "item"): FieldValidation {
  if (!value.trim()) return { valid: false, message: `Enter a ${label}.` };
  return tooLong(value, MAX_CHIP_LENGTH) ?? ok;
}

export function validateSummary(value: string): FieldValidation {
  if (!value.trim()) return ok;
  return tooLong(value, MAX_SUMMARY_LENGTH) ?? ok;
}

export function validateBullet(value: string): FieldValidation {
  if (!value.trim()) return ok;
  return tooLong(value, MAX_BULLET_LENGTH) ?? ok;
}

export function validateAchievement(value: string): FieldValidation {
  return required(value, "Enter an achievement, or remove this line.", MAX_BULLET_LENGTH);
}

export function validateDescription(value: string, emptyMessage: string): FieldValidation {
  return required(value, emptyMessage, MAX_DESCRIPTION_LENGTH);
}

export interface ExperienceErrors {
  company?: string;
  role?: string;
  startDate?: string;
  endDate?: string;
  bullets: Array<string | undefined>;
}

export function getExperienceErrors(item: Experience): ExperienceErrors {
  return {
    company: required(item.company, "Enter the company or organization.").message,
    role: required(item.role, "Enter your role or title.").message,
    endDate: item.current ? undefined : validateEndDate(item.startDate, item.endDate ?? "").message,
    bullets: item.bullets.map((bullet) => validateBullet(bullet).message),
  };
}

export function isExperienceItemValid(item: Experience): boolean {
  return !hasAnyError(getExperienceErrors(item));
}

export interface EducationErrors {
  institution?: string;
  degree?: string;
  fieldOfStudy?: string;
  endDate?: string;
  gpa?: string;
}

export function getEducationErrors(item: Education): EducationErrors {
  return {
    institution: required(item.institution, "Enter the school or institution.").message,
    degree: required(item.degree, "Enter the degree.").message,
    fieldOfStudy: optionalText(item.fieldOfStudy ?? "").message,
    endDate: validateEndDate(item.startDate, item.endDate ?? "").message,
    gpa: validateGrade(item.gradeType, item.gpa ?? "").message,
  };
}

export function isEducationItemValid(item: Education): boolean {
  return !hasAnyError(getEducationErrors(item));
}

export interface ProjectErrors {
  name?: string;
  description?: string;
  link?: string;
}

export function getProjectErrors(item: Project): ProjectErrors {
  return {
    name: required(item.name, "Enter the project name.").message,
    description: validateDescription(item.description, "Describe the project.").message,
    link: validateLink(item.link ?? "", "project").message,
  };
}

export function isProjectItemValid(item: Project): boolean {
  return !hasAnyError(getProjectErrors(item));
}

export interface CertificationErrors {
  name?: string;
  issuer?: string;
}

export function getCertificationErrors(item: Certification): CertificationErrors {
  return {
    name: required(item.name, "Enter the certification name.").message,
    issuer: required(item.issuer, "Enter the issuing organization.").message,
  };
}

export function isCertificationItemValid(item: Certification): boolean {
  return !hasAnyError(getCertificationErrors(item));
}

export interface PatentErrors {
  title?: string;
  number?: string;
  office?: string;
  link?: string;
}

export function getPatentErrors(item: Patent): PatentErrors {
  return {
    title: required(item.title, "Enter the patent title.").message,
    number: optionalText(item.number ?? "").message,
    office: optionalText(item.office ?? "").message,
    link: validateLink(item.link ?? "", "patent").message,
  };
}

export function isPatentItemValid(item: Patent): boolean {
  return !hasAnyError(getPatentErrors(item));
}

export interface LanguageErrors {
  name?: string;
}

/** Case- and space-insensitive: "English", " english " and "ENGLISH" are one language. */
export function languageKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

/** Same language listed earlier in the section, if any. */
export function findDuplicateLanguage(item: Language, earlier: readonly Language[]): Language | undefined {
  const key = languageKey(item.name);
  return key ? earlier.find((other) => languageKey(other.name) === key) : undefined;
}

export function duplicateLanguageMessage(name: string): string {
  return `${name.trim()} is already in your list. Pick another language or remove this one.`;
}

/** `earlier` is the entries above this one: only a repeat is flagged, so the
 * first mention of a language stays valid. */
export function getLanguageErrors(item: Language, earlier: readonly Language[] = []): LanguageErrors {
  const missing = required(item.name, "Enter the language.").message;
  if (missing) return { name: missing };
  return findDuplicateLanguage(item, earlier) ? { name: duplicateLanguageMessage(item.name) } : {};
}

/** Shaped for `Array.prototype.every`, which passes the index and list. */
export function isLanguageItemValid(item: Language, index = 0, list: readonly Language[] = []): boolean {
  return !hasAnyError(getLanguageErrors(item, list.slice(0, index)));
}

export interface AdditionalItemErrors {
  title?: string;
  subtitle?: string;
  date?: string;
  bullets: Array<string | undefined>;
}

export function getAdditionalItemErrors(item: AdditionalItem): AdditionalItemErrors {
  return {
    title: required(item.title, "Enter a title for this entry.").message,
    subtitle: optionalText(item.subtitle ?? "").message,
    date: optionalText(item.date ?? "").message,
    bullets: item.bullets.map((bullet) => validateBullet(bullet).message),
  };
}

export function getAdditionalHeadingError(heading: string): string | undefined {
  return optionalText(heading).message;
}

export function isAdditionalItemValid(item: AdditionalItem): boolean {
  return !hasAnyError(getAdditionalItemErrors(item));
}

function isFilledList<T>(value: unknown, isItemValid: (item: T) => boolean): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isItemValid);
}

export function isAdditionalSectionValid(section: AdditionalSection | undefined): boolean {
  if (!section || section.items.length === 0) return false;
  if (getAdditionalHeadingError(section.heading)) return false;
  return section.items.every(isAdditionalItemValid);
}

export interface PersonalDetailsErrors {
  dateOfBirth?: string;
  gender?: string;
  maritalStatus?: string;
  nationality?: string;
  visaStatus?: string;
  noticePeriod?: string;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date, not in the future, and an age a working adult could
 * have (14 to 100). Empty is fine — every personal detail is optional. */
export function validateDateOfBirth(value: string, today: Date = new Date()): FieldValidation {
  if (!value.trim()) return ok;
  const match = ISO_DATE.exec(value.trim());
  if (!match) return { valid: false, message: "Enter a date of birth." };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return { valid: false, message: "Enter a real date." };
  }
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (date.getTime() > todayUtc) return { valid: false, message: "Date of birth can't be in the future." };
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  if (age < 14 || age > 100) return { valid: false, message: "Check the year — that age looks off." };
  return ok;
}

export const MAX_NATIONALITY_LENGTH = 60;

/** Letters in any script, plus the joiners demonyms use: "Indian",
 * "New Zealander", "Indian / British", "Côte d’Ivoire". No digits. */
const NATIONALITY_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} .,'’\-/&()]*$/u;

/** Saved drafts and imports can hold anything; only strings are details. */
function detail(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function fromList(value: string, options: readonly string[], message: string): FieldValidation {
  if (!value.trim()) return ok;
  return options.includes(value.trim()) ? ok : { valid: false, message };
}

export function validateNationality(value: string): FieldValidation {
  const trimmed = value.trim();
  if (!trimmed) return ok;
  const long = tooLong(trimmed, MAX_NATIONALITY_LENGTH);
  if (long) return long;
  if (!NATIONALITY_PATTERN.test(trimmed)) return { valid: false, message: "Use letters only, like “Indian”." };
  return ok;
}

export const MAX_VISA_STATUS_LENGTH = 80;
export const MAX_NOTICE_PERIOD_LENGTH = 40;

/** Visa status and notice period are free text ("Employment visa,
 * transferable", "30 days"); only their length is checked. */
function validateFreeDetail(value: string, max: number): FieldValidation {
  const trimmed = value.trim();
  if (!trimmed) return ok;
  return tooLong(trimmed, max) ?? ok;
}

export function getPersonalDetailsErrors(details: PersonalDetails): PersonalDetailsErrors {
  return {
    dateOfBirth: validateDateOfBirth(detail(details.dateOfBirth)).message,
    gender: fromList(detail(details.gender), GENDER_OPTIONS, "Choose a gender from the list, or leave it off.").message,
    maritalStatus: fromList(
      detail(details.maritalStatus),
      MARITAL_STATUS_OPTIONS,
      "Choose a marital status from the list, or leave it off.",
    ).message,
    nationality: validateNationality(detail(details.nationality)).message,
    visaStatus: validateFreeDetail(detail(details.visaStatus), MAX_VISA_STATUS_LENGTH).message,
    noticePeriod: validateFreeDetail(detail(details.noticePeriod), MAX_NOTICE_PERIOD_LENGTH).message,
  };
}

export function hasPersonalDetails(details: PersonalDetails | undefined): boolean {
  if (!details || typeof details !== "object") return false;
  return [
    details.dateOfBirth,
    details.gender,
    details.maritalStatus,
    details.nationality,
    details.visaStatus,
    details.noticePeriod,
  ].some((value) => detail(value).trim());
}

/** At least one detail filled in, and none of them malformed. */
export function isPersonalDetailsValid(details: PersonalDetails | undefined): boolean {
  return hasPersonalDetails(details) && !hasAnyError(getPersonalDetailsErrors(details!));
}

/** Whether a content section has at least one valid, complete entry — the
 * same gate the wizard's Next button and the nav's complete-dot use. Empty
 * is not valid (Skip is how you pass an unused section); a half-filled
 * entry is not valid either. */
export function isSectionValid(key: SectionKey, sections: Partial<ResumeSections>): boolean {
  const value = sections[key];
  switch (key) {
    case "summary":
      return typeof value === "string" && value.trim().length > 0 && validateSummary(value).valid;
    case "keyAchievements":
      return isFilledList(value, (item: string) => validateAchievement(item).valid);
    case "skills":
    case "hobbies":
    case "softSkills":
      return isFilledList(value, (item: string) => validateChip(item).valid);
    case "education":
      return isFilledList(value, isEducationItemValid);
    case "experience":
    case "internships":
    case "partTime":
      return isFilledList(value, isExperienceItemValid);
    case "projects":
      return isFilledList(value, isProjectItemValid);
    case "certifications":
      return isFilledList(value, isCertificationItemValid);
    case "patents":
      return isFilledList(value, isPatentItemValid);
    case "languages":
      return isFilledList(value, isLanguageItemValid);
    case "personalDetails":
      return isPersonalDetailsValid(value && typeof value === "object" && !Array.isArray(value) ? (value as PersonalDetails) : undefined);
    case "additional":
      return isAdditionalSectionValid(value && typeof value === "object" && "items" in value ? value : undefined);
  }
}
