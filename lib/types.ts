export type SectionStatus = "not_started" | "complete" | "skipped";
export type TemplateId = string;

export interface BasicInfo {
  name: string;
  email: string;
  /** Digits only — the dial code lives in phoneCountryCode. */
  phone: string;
  /** E.164 dial code, e.g. "+1". Absent means the default (see
   * lib/countryCodes.ts) rather than "no country picked". */
  phoneCountryCode?: string;
  location: string;
  links: { linkedin?: string; github?: string; portfolio?: string };
}

export interface Education {
  institution: string;
  degree: string;
  fieldOfStudy?: string;
  startDate: string;
  endDate?: string; // absent = present
  /** The grade value as typed or picked. Named `gpa` for saved drafts that
   * predate grading scales; `gradeType` says how to read it. */
  gpa?: string;
  /** Which grading scale `gpa` is on (lib/grades.ts). Absent = "gpa", the
   * plain "GPA 3.8" every entry printed before scales existed. */
  gradeType?: GradeType;
  coursework?: string[];
}

export interface Experience {
  company: string;
  role: string;
  /** Where the job was ("Bengaluru, India"), printed after the company. */
  location?: string;
  startDate: string;
  endDate?: string;
  /** When true, the end date is "Present" on the preview and PDF. Legacy
   * entries with no `current` flag still treat a missing end date as present. */
  current?: boolean;
  bullets: string[];
}

export interface Project {
  name: string;
  description: string;
  link?: string;
  technologies?: string[];
}

export interface Certification {
  name: string;
  issuer: string;
  date: string;
}

export interface Patent {
  title: string;
  number?: string;
  date?: string;
  office?: string;
  link?: string;
}

/** Proficient and Advanced are there because resumes use them: an import
 * keeps the word the file had instead of swapping in a near-synonym. */
export const LANGUAGE_LEVELS = ["Native", "Fluent", "Proficient", "Advanced", "Professional", "Intermediate", "Basic"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

export interface Language {
  name: string;
  level: LanguageLevel;
}

export interface AdditionalItem {
  title: string;
  subtitle?: string;
  date?: string;
  bullets: string[];
}

/** Every grading scale the education form offers (lib/grades.ts). */
export type GradeType =
  | "gpa"
  | "gpa4"
  | "gpa4.3"
  | "gpa4.5"
  | "gpa5"
  | "gpa7"
  | "cgpa10"
  | "percentage"
  | "outOf10"
  | "outOf20"
  | "outOf30"
  | "outOf100"
  | "outOf110"
  | "wam"
  | "germanGrade"
  | "swissGrade"
  | "russianGrade"
  | "letter"
  | "ects"
  | "ukClass"
  | "indiaClass"
  | "latinHonors"
  | "honours"
  | "passFail"
  | "custom";

export const GENDER_OPTIONS = ["Male", "Female", "Non-binary", "Other"] as const;
export const MARITAL_STATUS_OPTIONS = ["Single", "Married", "Divorced", "Widowed", "Separated", "Civil partnership"] as const;

/** Personal details some countries expect on a resume (India, the Gulf, much
 * of Europe) and others leave off. Every field is optional. */
export interface PersonalDetails {
  /** ISO date, `YYYY-MM-DD`. */
  dateOfBirth?: string;
  /** One of GENDER_OPTIONS. */
  gender?: string;
  /** One of MARITAL_STATUS_OPTIONS. */
  maritalStatus?: string;
  nationality?: string;
  /** Free text: "Employment visa, transferable", "UK citizen". Added later:
   * drafts saved before it simply don't have it. */
  visaStatus?: string;
  /** Free text: "30 days", "Immediate". Added with visaStatus. */
  noticePeriod?: string;
}

/** One titled bundle of skills ("Frontend: React, TypeScript"). Used only
 * when the user switches Skills to grouped mode (ResumeData.skillsLayout). */
export interface SkillGroup {
  title: string;
  skills: string[];
}

export type SkillsLayout = "list" | "grouped";

/** One freeform block: a user-named heading plus a list of entries. */
export interface AdditionalSection {
  heading: string;
  items: AdditionalItem[];
}

/** Keys that carry list/text content, i.e. everything skippable. */
export interface ResumeSections {
  summary: string;
  keyAchievements: string[];
  education: Education[];
  experience: Experience[];
  projects: Project[];
  internships: Experience[];
  partTime: Experience[];
  skills: string[];
  certifications: Certification[];
  patents: Patent[];
  languages: Language[];
  hobbies: string[];
  softSkills: string[];
  personalDetails: PersonalDetails;
  additional: AdditionalSection;
}

export type SectionKey = keyof ResumeSections;

export interface ResumeData {
  basicInfo: BasicInfo;
  /** Cropped square headshot as a data URL. Optional — only templates with
   * an avatar slot (theme.showAvatar) render it. */
  photo?: string;
  sections: Partial<ResumeSections>;
  sectionStatus: Record<string, SectionStatus>;
  templateId: TemplateId;
  /** Content sections the user has explicitly chosen to start on a fresh
   * printed page, typically because a page break was otherwise falling
   * mid-section. Includes summary — rare, but the preview and both downloads
   * have to honor it the same way as any other section. */
  pageBreakSections?: SectionKey[];
  /** Individual list entries the user has pushed onto a fresh printed page,
   * as `"<sectionKey>:<index>"` — the third project is `"projects:2"`. The
   * finer-grained counterpart to pageBreakSections: when one entry straddles
   * a page boundary, moving just that entry is nearly always what's wanted,
   * where forcing its whole section down drags every earlier entry with it.
   * Indexed rather than keyed by identity because list entries carry no id;
   * removeListItem re-points these when entries above one are deleted. */
  pageBreakItems?: string[];
  /** Custom order for content sections, set once the user moves anything
   * via the section nav. Absent = use the default order (lib/persona.ts).
   * Summary is intentionally not part of this — see getNavSectionOrder. */
  sectionOrder?: SectionKey[];
  /** How the Skills section is drawn. Absent = "list", the flat chip list
   * every resume used before groups existed. */
  skillsLayout?: SkillsLayout;
  /** The titled groups behind grouped mode. Kept while the user is back on
   * the flat list so switching modes again doesn't lose their titles. In
   * grouped mode sections.skills always holds the same skills, flattened —
   * everything that only asks "are there skills?" keeps reading that. */
  skillGroups?: SkillGroup[];
}

/** The guided body paragraphs every cover letter starts with. Custom
 * paragraphs the user adds get a `custom-…` id instead. */
export const LETTER_PARAGRAPH_KINDS = ["opening", "interest", "skills", "achievements", "fit"] as const;
export type LetterParagraphKind = (typeof LETTER_PARAGRAPH_KINDS)[number];

/** One body paragraph. Its place in `CoverLetterData.paragraphs` is its place
 * in the letter; `label` names a custom paragraph in the builder only — it is
 * never printed. */
export interface LetterParagraph {
  id: LetterParagraphKind | `custom-${string}`;
  label?: string;
  text: string;
  skipped?: boolean;
}

/** A short labelled line printed under the subject, e.g. "Job reference:
 * ENG-2041". */
export interface LetterField {
  label: string;
  value: string;
}

/** A cover letter drawn in one of the resume templates. The sender's name,
 * contact details and photo always come from the resume; everything else is
 * the letter's own and is saved separately on this device. */
export interface CoverLetterData {
  /** Free text, prefilled with today ("10 October 2026"). */
  date: string;
  recipientName: string;
  recipientTitle: string;
  company: string;
  /** One address line per line. */
  companyAddress: string;
  /** The role applied for — printed as the subject line. */
  position: string;
  fields: LetterField[];
  greeting: string;
  paragraphs: LetterParagraph[];
  /** The closing statement paragraph, printed after the body. */
  closing: string;
  signOff: string;
  /** Template the letter is drawn in. null follows the resume's template. */
  templateId: TemplateId | null;
}
