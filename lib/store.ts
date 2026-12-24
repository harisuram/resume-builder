import { useMemo } from "react";
import { create } from "zustand";
import { canonicalTemplateId } from "@/components/templates/shared/theme";
import { type ImportedResume } from "./resumeImport/normalize";
import { placeSectionAt, resolveSectionOrder, SECTION_ORDER } from "./persona";
import { itemBreakKey, parseItemBreakKey } from "./resume";
import { flattenSkillGroups, reconcileSkillGroups, sanitizeSkillGroups } from "./skillGroups";
import { hasPersonalDetails, isBasicInfoValid, isSectionValid } from "./validation";
import type {
  AdditionalItem,
  BasicInfo,
  PersonalDetails,
  ResumeData,
  ResumeSections,
  SectionKey,
  SectionStatus,
  SkillGroup,
  SkillsLayout,
  TemplateId,
} from "./types";

export type ListSectionKey =
  | "education"
  | "experience"
  | "projects"
  | "internships"
  | "partTime"
  | "certifications"
  | "patents"
  | "languages";
type ListItemOf<K extends ListSectionKey> = ResumeSections[K][number];

const EMPTY_BASIC_INFO: BasicInfo = {
  name: "",
  email: "",
  phone: "",
  location: "",
  links: {},
};

/** Required fields present *and* every field — required or optional — passes
 * format validation. An optional field left blank still counts as complete;
 * one that's filled in wrong (a malformed phone or link) does not. */
export function isBasicInfoComplete(basicInfo: BasicInfo): boolean {
  return isBasicInfoValid(basicInfo);
}

/** Any field the user has typed — used to enable the per-section Clear
 * control, which is a no-op (and so disabled) when there's nothing to drop. */
export function hasBasicInfoContent(basicInfo: BasicInfo): boolean {
  return Boolean(
    basicInfo.name ||
      basicInfo.email ||
      basicInfo.phone ||
      basicInfo.location ||
      basicInfo.links.linkedin ||
      basicInfo.links.github ||
      basicInfo.links.portfolio,
  );
}

function deriveStatus(key: SectionKey, sections: Partial<ResumeSections>): SectionStatus {
  return isSectionValid(key, sections) ? "complete" : "not_started";
}

/** Whether Clear would actually drop something. Broader than `complete`: a
 * heading-only Additional block, or a skipped section that still has content
 * underneath, both count. */
export function hasSectionContent(key: SectionKey, sections: Partial<ResumeSections>): boolean {
  const value = sections[key];
  if (key === "additional") {
    const additional = sections.additional;
    return Boolean(additional && (additional.heading.trim() || additional.items.length > 0));
  }
  if (key === "summary") {
    return typeof value === "string" && value.trim().length > 0;
  }
  if (key === "personalDetails") return hasPersonalDetails(sections.personalDetails);
  return Array.isArray(value) && value.length > 0;
}

const CONTENT_KEYS: SectionKey[] = ["summary", ...SECTION_ORDER];

/** True if the user has typed anything in basic info, added a photo, or
 * put a value in any content section — including a skipped section that
 * still has leftover text. Used to tell a first visit from a returning draft. */
export function hasAnyResumeValue(data: {
  basicInfo?: BasicInfo | null;
  photo?: string | null;
  sections?: Partial<ResumeSections>;
} | null | undefined): boolean {
  if (!data) return false;
  if (data.photo) return true;
  if (data.basicInfo && hasBasicInfoContent(data.basicInfo)) return true;
  const sections = data.sections;
  if (!sections) return false;
  return CONTENT_KEYS.some((key) => hasSectionContent(key, sections));
}

/** Keeps forced entry page breaks pointing at the entries the user actually
 * pinned after one is deleted: the removed entry's own break goes with it,
 * and everything below it shifts up a slot to match its new index. */
function shiftItemBreaks(breaks: string[], key: SectionKey, removedIndex: number): string[] {
  const next: string[] = [];
  for (const id of breaks) {
    const parsed = parseItemBreakKey(id);
    if (!parsed || parsed.section !== key) {
      next.push(id);
      continue;
    }
    if (parsed.index === removedIndex) continue;
    next.push(parsed.index > removedIndex ? itemBreakKey(key, parsed.index - 1) : id);
  }
  return next;
}

function nextStatus(
  key: SectionKey,
  sections: Partial<ResumeSections>,
  current: Record<string, SectionStatus>,
): SectionStatus {
  // Editing hidden content of a skipped section shouldn't happen through the
  // UI, but stay defensive: a skip is a deliberate choice, don't silently
  // clear it just because content changed underneath it.
  if (current[key] === "skipped") return "skipped";
  return deriveStatus(key, sections);
}

export interface BuilderState {
  basicInfo: BasicInfo;
  photo: string | null;
  setPhoto: (photo: string | null) => void;
  sections: Partial<ResumeSections>;
  sectionStatus: Record<string, SectionStatus>;
  templateId: TemplateId;
  /** Whether a copy currently lives in localStorage. Not itself persisted;
   * refreshed from localStorage on mount and after every save/clear. */
  hasSavedCopy: boolean;
  setHasSavedCopy: (value: boolean) => void;

  updateBasicInfo: (patch: Partial<Omit<BasicInfo, "links">>) => void;
  updateLinks: (patch: Partial<BasicInfo["links"]>) => void;

  setSummary: (text: string) => void;
  /** Merges into Personal details; a field set to "" is dropped. */
  updatePersonalDetails: (patch: Partial<PersonalDetails>) => void;
  setSkills: (skills: string[]) => void;
  skillsLayout: SkillsLayout;
  skillGroups: SkillGroup[];
  /** Switches Skills between the flat list and titled groups. Going to
   * groups folds the current list into the saved groups (see
   * reconcileSkillGroups); going back keeps the groups for next time. */
  setSkillsLayout: (layout: SkillsLayout) => void;
  /** Replaces the groups and keeps sections.skills equal to their flattened
   * skills, so status, the cover letter and everything else that reads the
   * flat list stays right. */
  setSkillGroups: (groups: SkillGroup[]) => void;
  setHobbies: (items: string[]) => void;
  setSoftSkills: (items: string[]) => void;
  setKeyAchievements: (items: string[]) => void;

  addListItem: <K extends ListSectionKey>(key: K, item: ListItemOf<K>) => void;
  updateListItem: <K extends ListSectionKey>(key: K, index: number, patch: Partial<ListItemOf<K>>) => void;
  removeListItem: (key: ListSectionKey, index: number) => void;

  setAdditionalHeading: (heading: string) => void;
  addAdditionalItem: (item: AdditionalItem) => void;
  updateAdditionalItem: (index: number, patch: Partial<AdditionalItem>) => void;
  removeAdditionalItem: (index: number) => void;

  toggleSkipSection: (key: SectionKey | "photo") => void;
  /** Wipes one content section's entries, skip flag, and any page-breaks
   * pinned to it. Basic info and the photo have their own setters. */
  clearSection: (key: SectionKey) => void;
  clearBasicInfo: () => void;
  clearPhoto: () => void;
  setTemplateId: (id: TemplateId) => void;

  pageBreakSections: SectionKey[];
  /** Toggles whether a section is forced to start on a fresh printed page —
   * meant to be offered when a page break is otherwise falling mid-section. */
  toggleSectionPageBreak: (key: SectionKey) => void;

  pageBreakItems: string[];
  /** Toggles whether one list entry starts on a fresh printed page — offered
   * when a page break falls through that entry, where pushing its whole
   * section down would needlessly move every entry above it too. */
  toggleItemPageBreak: (key: SectionKey, index: number) => void;

  /** Custom content-section order, or null to use the default
   * (resolveSectionOrder handles the fallback everywhere this is read). */
  sectionOrder: SectionKey[] | null;
  /** Swaps a content section with its neighbor. Materializes the default
   * into a real array on first use, so moving one section doesn't require
   * the caller to already know the full current order. No-op when the
   * section is skipped — skipped rows stay put until they're included. */
  moveSection: (key: SectionKey, direction: "up" | "down") => void;
  /** Places a content section at an index in the current order (clamped).
   * Same skip and unknown-key no-ops as moveSection. */
  reorderSection: (key: SectionKey, toIndex: number) => void;
  /** Replaces the whole content-section order — a suggested order the user
   * chose to apply, or null to undo back to the default. Only the order
   * changes; no section's content is touched. */
  setSectionOrder: (order: SectionKey[] | null) => void;

  loadFromData: (data: ResumeData) => void;
  /** Replaces the draft with a parsed resume, like starting a new one: the
   * old draft's photo goes too (a file never carries one we can read). */
  applyImportedResume: (imported: ImportedResume) => void;
  resetStore: () => void;
  getResumeData: () => ResumeData;
}

const DEFAULT_TEMPLATE: TemplateId = "atlas";

export const useBuilderStore = create<BuilderState>((set, get) => ({
  basicInfo: EMPTY_BASIC_INFO,
  photo: null,
  setPhoto: (photo) =>
    set((state) => ({
      photo,
      sectionStatus: {
        ...state.sectionStatus,
        photo: state.sectionStatus.photo === "skipped" ? "skipped" : photo ? "complete" : "not_started",
      },
    })),
  sections: {},
  sectionStatus: {},
  templateId: DEFAULT_TEMPLATE,
  hasSavedCopy: false,
  setHasSavedCopy: (value) => set({ hasSavedCopy: value }),

  updateBasicInfo: (patch) =>
    set((state) => ({ basicInfo: { ...state.basicInfo, ...patch } })),

  updateLinks: (patch) =>
    set((state) => ({
      basicInfo: { ...state.basicInfo, links: { ...state.basicInfo.links, ...patch } },
    })),

  setSummary: (text) =>
    set((state) => {
      const sections = { ...state.sections, summary: text };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, summary: nextStatus("summary", sections, state.sectionStatus) },
      };
    }),

  updatePersonalDetails: (patch) =>
    set((state) => {
      const merged: PersonalDetails = { ...state.sections.personalDetails, ...patch };
      for (const field of Object.keys(merged) as (keyof PersonalDetails)[]) {
        if (!merged[field]) delete merged[field];
      }
      const sections = { ...state.sections, personalDetails: merged };
      return {
        sections,
        sectionStatus: {
          ...state.sectionStatus,
          personalDetails: nextStatus("personalDetails", sections, state.sectionStatus),
        },
      };
    }),

  setSkills: (skills) =>
    set((state) => {
      const sections = { ...state.sections, skills };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, skills: nextStatus("skills", sections, state.sectionStatus) },
      };
    }),

  skillsLayout: "list",
  skillGroups: [],

  setSkillsLayout: (layout) =>
    set((state) => {
      if (layout === state.skillsLayout) return state;
      if (layout === "list") return { skillsLayout: layout };
      const skillGroups = reconcileSkillGroups(state.sections.skills ?? [], state.skillGroups);
      const sections = { ...state.sections, skills: flattenSkillGroups(skillGroups) };
      return {
        skillsLayout: layout,
        skillGroups,
        sections,
        sectionStatus: { ...state.sectionStatus, skills: nextStatus("skills", sections, state.sectionStatus) },
      };
    }),

  setSkillGroups: (groups) =>
    set((state) => {
      const sections = { ...state.sections, skills: flattenSkillGroups(groups) };
      return {
        skillGroups: groups,
        sections,
        sectionStatus: { ...state.sectionStatus, skills: nextStatus("skills", sections, state.sectionStatus) },
      };
    }),

  setHobbies: (items) =>
    set((state) => {
      const sections = { ...state.sections, hobbies: items };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, hobbies: nextStatus("hobbies", sections, state.sectionStatus) },
      };
    }),

  setSoftSkills: (items) =>
    set((state) => {
      const sections = { ...state.sections, softSkills: items };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, softSkills: nextStatus("softSkills", sections, state.sectionStatus) },
      };
    }),

  setKeyAchievements: (items) =>
    set((state) => {
      const sections = { ...state.sections, keyAchievements: items };
      return {
        sections,
        sectionStatus: {
          ...state.sectionStatus,
          keyAchievements: nextStatus("keyAchievements", sections, state.sectionStatus),
        },
      };
    }),

  addListItem: (key, item) =>
    set((state) => {
      const list = [...(state.sections[key] ?? []), item] as ResumeSections[typeof key];
      const sections = { ...state.sections, [key]: list };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, [key]: nextStatus(key, sections, state.sectionStatus) },
      };
    }),

  updateListItem: (key, index, patch) =>
    set((state) => {
      const list = [...(state.sections[key] ?? [])] as Array<ListItemOf<typeof key>>;
      if (!list[index]) return state;
      list[index] = { ...list[index], ...patch };
      const sections = { ...state.sections, [key]: list };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, [key]: nextStatus(key, sections, state.sectionStatus) },
      };
    }),

  removeListItem: (key, index) =>
    set((state) => {
      const list = [...(state.sections[key] ?? [])];
      list.splice(index, 1);
      const sections = { ...state.sections, [key]: list };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, [key]: nextStatus(key, sections, state.sectionStatus) },
        pageBreakItems: shiftItemBreaks(state.pageBreakItems, key, index),
      };
    }),

  setAdditionalHeading: (heading) =>
    set((state) => {
      const additional = { heading, items: state.sections.additional?.items ?? [] };
      const sections = { ...state.sections, additional };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, additional: nextStatus("additional", sections, state.sectionStatus) },
      };
    }),

  addAdditionalItem: (item) =>
    set((state) => {
      const additional = {
        heading: state.sections.additional?.heading ?? "",
        items: [...(state.sections.additional?.items ?? []), item],
      };
      const sections = { ...state.sections, additional };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, additional: nextStatus("additional", sections, state.sectionStatus) },
      };
    }),

  updateAdditionalItem: (index, patch) =>
    set((state) => {
      const current = state.sections.additional;
      if (!current?.items[index]) return state;
      const items = [...current.items];
      items[index] = { ...items[index], ...patch };
      const sections = { ...state.sections, additional: { ...current, items } };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, additional: nextStatus("additional", sections, state.sectionStatus) },
      };
    }),

  removeAdditionalItem: (index) =>
    set((state) => {
      const current = state.sections.additional;
      if (!current) return state;
      const items = [...current.items];
      items.splice(index, 1);
      const sections = { ...state.sections, additional: { ...current, items } };
      return {
        sections,
        sectionStatus: { ...state.sectionStatus, additional: nextStatus("additional", sections, state.sectionStatus) },
        pageBreakItems: shiftItemBreaks(state.pageBreakItems, "additional", index),
      };
    }),

  toggleSkipSection: (key) =>
    set((state) => {
      const isSkipped = state.sectionStatus[key] === "skipped";
      const status = isSkipped
        ? key === "photo"
          ? state.photo
            ? "complete"
            : "not_started"
          : deriveStatus(key, state.sections)
        : "skipped";
      return { sectionStatus: { ...state.sectionStatus, [key]: status } };
    }),

  clearSection: (key) =>
    set((state) => {
      const sections = { ...state.sections };
      delete sections[key];
      return {
        sections,
        ...(key === "skills" ? { skillGroups: [] } : {}),
        sectionStatus: { ...state.sectionStatus, [key]: "not_started" },
        pageBreakSections: state.pageBreakSections.filter((k) => k !== key),
        pageBreakItems: state.pageBreakItems.filter((id) => parseItemBreakKey(id)?.section !== key),
      };
    }),

  clearBasicInfo: () => set({ basicInfo: EMPTY_BASIC_INFO }),
  clearPhoto: () =>
    set((state) => ({
      photo: null,
      sectionStatus: { ...state.sectionStatus, photo: "not_started" },
    })),

  setTemplateId: (id) => set({ templateId: id }),

  pageBreakSections: [],
  toggleSectionPageBreak: (key) =>
    set((state) => ({
      pageBreakSections: state.pageBreakSections.includes(key)
        ? state.pageBreakSections.filter((k) => k !== key)
        : [...state.pageBreakSections, key],
    })),

  pageBreakItems: [],
  toggleItemPageBreak: (key, index) =>
    set((state) => {
      // First list entry must move with its section title — never leave the
      // heading stranded on the previous page.
      if (index === 0) {
        const itemId = itemBreakKey(key, 0);
        const pageBreakItems = state.pageBreakItems.filter((id) => id !== itemId);
        const on = state.pageBreakSections.includes(key);
        return {
          pageBreakItems,
          pageBreakSections: on
            ? state.pageBreakSections.filter((k) => k !== key)
            : [...state.pageBreakSections, key],
        };
      }
      const id = itemBreakKey(key, index);
      return {
        pageBreakItems: state.pageBreakItems.includes(id)
          ? state.pageBreakItems.filter((k) => k !== id)
          : [...state.pageBreakItems, id],
      };
    }),

  sectionOrder: null,
  moveSection: (key, direction) =>
    set((state) => {
      if (state.sectionStatus[key] === "skipped") return state;
      const current = resolveSectionOrder(state.sectionOrder);
      const index = current.indexOf(key);
      const toIndex = direction === "up" ? index - 1 : index + 1;
      const next = placeSectionAt(current, key, toIndex);
      return next === current ? state : { sectionOrder: next };
    }),
  reorderSection: (key, toIndex) =>
    set((state) => {
      if (state.sectionStatus[key] === "skipped") return state;
      const current = resolveSectionOrder(state.sectionOrder);
      const next = placeSectionAt(current, key, toIndex);
      return next === current ? state : { sectionOrder: next };
    }),
  setSectionOrder: (order) => set({ sectionOrder: order ? [...order] : null }),

  loadFromData: (data) =>
    set({
      basicInfo: data.basicInfo,
      photo: data.photo ?? null,
      ...loadedSkills(data),
      sectionStatus: data.sectionStatus,
      // Drafts saved before a template was renamed carry its old id.
      templateId: canonicalTemplateId(data.templateId),
      // Forced Move/Undo partitions removed — ignore any saved break lists.
      pageBreakSections: [],
      pageBreakItems: [],
      sectionOrder: data.sectionOrder ?? null,
    }),

  applyImportedResume: (imported) =>
    set(() => {
      // Every section stays on: one the file didn't have is left empty and
      // ready to fill in rather than switched off (the switch is still one
      // tap away for anything that doesn't belong).
      // The previous draft's photo belongs to that draft: "Replace and
      // import" must not carry it onto someone else's resume.
      const sectionStatus: Record<string, SectionStatus> = { photo: "not_started" };
      for (const key of CONTENT_KEYS) {
        sectionStatus[key] = hasSectionContent(key, imported.sections)
          ? deriveStatus(key, imported.sections)
          : "not_started";
      }
      const skillGroups = sanitizeSkillGroups(imported.skillGroups);
      return {
        basicInfo: imported.basicInfo,
        photo: null,
        sections: imported.sections,
        skillsLayout: skillGroups.length > 0 ? "grouped" : "list",
        skillGroups,
        sectionStatus,
        pageBreakSections: [],
        pageBreakItems: [],
      };
    }),

  resetStore: () =>
    set({
      basicInfo: EMPTY_BASIC_INFO,
      photo: null,
      sections: {},
      sectionStatus: {},
      skillsLayout: "list",
      skillGroups: [],
      templateId: DEFAULT_TEMPLATE,
      hasSavedCopy: false,
      pageBreakSections: [],
      pageBreakItems: [],
      sectionOrder: null,
    }),

  getResumeData: (): ResumeData => {
    const state = get();
    return {
      basicInfo: state.basicInfo,
      photo: state.photo ?? undefined,
      sections: state.sections,
      sectionStatus: state.sectionStatus,
      templateId: state.templateId,
      pageBreakSections: state.pageBreakSections,
      pageBreakItems: state.pageBreakItems,
      sectionOrder: state.sectionOrder ?? undefined,
      ...skillsFields(state.skillsLayout, state.skillGroups),
    };
  },
}));

/** The skills-mode fields of ResumeData, left off entirely for a resume that
 * never used groups so its saved JSON is exactly what it was before. */
function skillsFields(skillsLayout: SkillsLayout, skillGroups: SkillGroup[]): Pick<ResumeData, "skillsLayout" | "skillGroups"> {
  return {
    ...(skillsLayout === "grouped" ? { skillsLayout } : {}),
    ...(skillGroups.length > 0 ? { skillGroups } : {}),
  };
}

/** Skills state from a saved resume. Saved JSON is untrusted (older
 * versions, hand edits), so the groups are sanitized, and in grouped mode
 * the flat list is re-derived from them — or, if the groups came back
 * empty, the groups are rebuilt from the flat list — so the two can't
 * disagree about what the resume contains. */
function loadedSkills(data: ResumeData): Pick<BuilderState, "sections" | "skillsLayout" | "skillGroups"> {
  const skillsLayout: SkillsLayout = data.skillsLayout === "grouped" ? "grouped" : "list";
  let skillGroups = sanitizeSkillGroups(data.skillGroups);
  let sections = data.sections;
  if (skillsLayout === "grouped") {
    if (flattenSkillGroups(skillGroups).length === 0) {
      skillGroups = reconcileSkillGroups(data.sections.skills ?? [], skillGroups);
    }
    sections = { ...data.sections, skills: flattenSkillGroups(skillGroups) };
  }
  return { sections, skillsLayout, skillGroups };
}

/**
 * Reactive equivalent of `getResumeData()` for use during render (the
 * preview). Selecting each field separately keeps every input referentially
 * stable between unrelated updates; assembling a fresh object straight from
 * a selector (`useBuilderStore(s => s.getResumeData())`) would hand
 * useSyncExternalStore a new reference on every call and spin forever.
 */
export function useResumeData(): ResumeData {
  const basicInfo = useBuilderStore((s) => s.basicInfo);
  const photo = useBuilderStore((s) => s.photo);
  const sections = useBuilderStore((s) => s.sections);
  const sectionStatus = useBuilderStore((s) => s.sectionStatus);
  const templateId = useBuilderStore((s) => s.templateId);
  const pageBreakSections = useBuilderStore((s) => s.pageBreakSections);
  const pageBreakItems = useBuilderStore((s) => s.pageBreakItems);
  const sectionOrder = useBuilderStore((s) => s.sectionOrder);
  const skillsLayout = useBuilderStore((s) => s.skillsLayout);
  const skillGroups = useBuilderStore((s) => s.skillGroups);

  return useMemo(
    () => ({
      basicInfo,
      photo: photo ?? undefined,
      sections,
      sectionStatus,
      templateId,
      pageBreakSections,
      pageBreakItems,
      sectionOrder: sectionOrder ?? undefined,
      ...skillsFields(skillsLayout, skillGroups),
    }),
    [
      basicInfo,
      photo,
      sections,
      sectionStatus,
      templateId,
      pageBreakSections,
      pageBreakItems,
      sectionOrder,
      skillsLayout,
      skillGroups,
    ],
  );
}
